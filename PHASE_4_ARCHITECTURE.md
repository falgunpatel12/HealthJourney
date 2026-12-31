# HealthJourney 2.0 — Phase 4: Personalized Care Plan & Activity Engine Architecture

**Date:** 2026-12-31  
**Branch:** `main`  
**Scope:** Milestone 1 Architecture & System Audit for Phase 4 (Milestones M1–M5).

---

## 1. Existing Architecture & Reusable Services

HealthJourney 2.0 (post-Phase 1, 2, and 3) runs as a pnpm monorepo:
- **Backend (`apps/api`):** NestJS 12, TypeScript, Prisma 6, PostgreSQL 16 + `pgvector`.
- **Admin (`apps/admin`):** React 19, Vite 8, TypeScript.
- **Mobile (`apps/mobile`):** Expo ~58, React Native 0.88, TypeScript.

### Reusable Components Identified
| Component | File Location | Phase 4 Reuse |
| --- | --- | --- |
| JWT Auth & RBAC | `apps/api/src/auth/jwt-auth.guard.ts`, `roles.guard.ts` | Protects all customer `/care-plans/*` endpoints; admin CRUD stays `@Roles('ADMIN')`. |
| Personal Context Engine | `apps/api/src/assistant/context/care-context.builder.ts` | Supplies latest assessment, active care plan, today's routines, and 7-day adherence without PII or raw notes. |
| LLM Provider Abstraction | `apps/api/src/assistant/providers/llm-provider.interface.ts`, `anthropic-llm.provider.ts`, `fake-llm.provider.ts` | Reused for structured JSON care-plan and recommendation generation with wall-clock deadlines. |
| Hybrid `pgvector` Retrieval | `apps/api/src/assistant/knowledge/knowledge-retrieval.service.ts` | Retrieves relevant wellness chunks for plans and recommendations. |
| Safety & Grounding Gates | `apps/api/src/assistant/safety/red-flag.detector.ts`, `output-validator.ts`, `citation-verifier.ts` | Enforces pre-LLM red-flag checks, XML escaping, post-LLM unsafe advice blocking, and citation allowlisting. |
| Date & Timezone Utilities | `apps/api/src/common/utils/date.util.ts`, `routine-schedule.util.ts` | Provides consistent `Asia/Kolkata` (`YYYY-MM-DD`) date-key handling. |
| Existing Care Plans & Routines | `apps/api/src/care-plans/*`, `apps/api/src/routines/*` | Preserved intact for Admin assignment, E2E tests, and Mobile daily tasks. |

---

## 2. Database Changes (Milestone 2)

All changes are strictly additive and preserve existing `CarePlan`, `RoutineTask`, `RoutineCompletion`, and `Assessment` data:

1. **Extend `CarePlan`:**
   - Make `brandId` nullable (`String?`) so customer-generated AI care plans do not require an admin-selected brand.
   - Add `goal String?`, `isAiGenerated Boolean @default(false)`, and `metadata Json?` (for citations/preferences).
2. **Add `CarePlanActivity`:**
   - Fields: `id`, `carePlanId`, `title`, `description`, `category` (`CarePlanActivityCategory`: `FITNESS | HABITS | NUTRITION | SLEEP | STRESS | CONSISTENCY`), `scheduledDate`, `estimatedDuration` (minutes), `status` (`CarePlanActivityStatus`: `PENDING | COMPLETED | SKIPPED`), `completedAt`, `feedback`, `createdAt`, `updatedAt`.
   - Cascade delete on `CarePlan` (`onDelete: Cascade`), indexed on `[carePlanId, scheduledDate]` and `[carePlanId, status]`.
3. **Add `CarePlanRecommendation`:**
   - Fields: `id`, `userId`, `title`, `category`, `description`, `reason`, `suggestedDuration`, `citations` (`Json?`), `contentHash` (for duplicate prevention per user), `createdAt`, `updatedAt`.
   - Unique constraint on `[userId, contentHash]` and index on `[userId, createdAt]`.

---

## 3. API Design (Milestones 2–5)

All new endpoints sit under `/care-plans` with `JwtAuthGuard` and strict `(id, userId)` ownership checks (`404 Not Found` for missing or foreign resources):

| Endpoint | Milestone | Purpose |
| --- | --- | --- |
| `POST /care-plans/generate` | M3 | Generate and persist a personalized AI care plan (requires explicit `replaceExisting: true` before replacing an active plan). |
| `POST /care-plans/:id/regenerate` | M3 | Regenerate an owned care plan with explicit consent (`confirmReplace: true`). |
| `GET /care-plans` / `GET /care-plans/:id` | M2/M3 | Existing customer-scoped list/detail endpoints extended to include `goal`, `isAiGenerated`, `metadata`, and `activities` count/list. |
| `POST /care-plans/recommendations` | M4 | Generate and persist assessment- & goal-based educational recommendations with verified citations. |
| `GET /care-plans/recommendations` | M4 | Retrieve persisted recommendations for the authenticated user. |
| `GET /care-plans/:id/activities` | M5 | List chronological activities for an owned care plan (filterable by status/date). |
| `GET /care-plans/:id/activities/today` | M5 | Retrieve activities scheduled for today (`Asia/Kolkata` date boundary). |
| `GET /care-plans/:id/schedule` | M5 | Return day-by-day chronological schedule grouped by `YYYY-MM-DD` with pending/completed/skipped summary. |
| `PATCH /care-plans/activities/:activityId/complete` | M5 | Idempotently mark an owned activity `COMPLETED` with optional feedback. |
| `PATCH /care-plans/activities/:activityId/skip` | M5 | Idempotently mark an owned activity `SKIPPED` with optional feedback. |

---

## 4. AI Generation, Recommendation & Scheduling Workflows

### AI Care Plan Generation (M3)
1. Validate DTO (`goal`, `durationDays`, `preferences`, `replaceExisting`, optional `clientRequestId`).
2. Run `detectRedFlag(goal + preferences)` **before** retrieval or LLM calls.
3. Load `CareContextBuilder.build(userId)` and `KnowledgeRetrievalService.retrieve(...)` (graceful degradation on retrieval failure).
4. Check for existing `ACTIVE` care plan: if present and `!replaceExisting`, return `409 Conflict` requiring explicit user consent.
5. Invoke `LLM_PROVIDER` (`CONVERSATION_LLM_DEADLINE_MS` / `20_000 ms`) with XML-escaped prompt requesting strict JSON; validate JSON schema, run `validateAssistantOutput` on all text fields, and verify citations via `verifyAndSanitizeCitations`.
6. On provider/validation failure, fall back to a deterministic, safe wellness plan template (never inventing missing personal data or medical advice).
7. Persist `CarePlan` + initial scheduled `CarePlanActivity` records inside a single `prisma.$transaction`.

### Assessment-Based Recommendations (M4)
- Combines `CareContextBuilder` (assessment severity/root causes, plan progress, adherence), user goals/preferences, and `KnowledgeRetrievalService`.
- Produces structured educational items across `FITNESS`, `HABITS`, `NUTRITION`, `SLEEP`, `STRESS`, and `CONSISTENCY` with deterministic rules + optional AI enrichment, deduplicated per user via SHA-256 `contentHash`, and validated with `validateAssistantOutput` + `verifyAndSanitizeCitations`.

### Daily Activity Scheduling (M5)
- Converts generated plan activities into dated `CarePlanActivity` rows across `startDate..endDate` using `Asia/Kolkata` date keys.
- Enforces valid status transitions (`PENDING -> COMPLETED | SKIPPED`, idempotent repeats, `409` or clear validation on conflicting `COMPLETED <-> SKIPPED` transitions unless permitted), preserves history, and never mutates existing schedules without explicit user consent.

---

## 5. Security & Testing Strategy

- **Security:** `JwtAuthGuard` on all routes, strict `(id, userId)` DB scoping (`404` isolation), no PII (`email`, `password`, `Assessment.answers.notes`) in prompts, XML escaping, pre-LLM red-flag gate, post-LLM `validateAssistantOutput` + `verifyAndSanitizeCitations`, and `409` consent gate before replacing active plans.
- **Testing:** Unit tests for every service/controller (using `FakeLlmProvider` and mocked Prisma/retrieval), E2E tests against `healthjourney_dev`, and full monorepo regression checks (`prisma validate`, API lint/build/unit/E2E, Admin lint/build/test, Mobile typecheck/test/Expo export).
