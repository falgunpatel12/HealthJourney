# HealthJourney 2.0 — Phase 4: Personalized Care Plan & Activity Engine Progress

**Last Updated:** 2026-12-31  
**Branch:** `main`  
**Phase 4 Progress:** 5 / 9 milestones complete (**55.6%**)

---

## Completed Milestones (M1–M5)

### M1 — Architecture and System Audit
- Audited existing NestJS modules, Prisma schema, `CareContextBuilder`, `LLM_PROVIDER`, `KnowledgeRetrievalService`, safety gates (`detectRedFlag`, `validateAssistantOutput`, `verifyAndSanitizeCitations`), and date utilities.
- Documented database extensions, API design, AI generation, recommendation, and scheduling workflows in [`PHASE_4_ARCHITECTURE.md`](./PHASE_4_ARCHITECTURE.md).

### M2 — Care Plan Database Foundation
- Extended `CarePlan` (`brandId` nullable, `goal`, `isAiGenerated`, `metadata`) and added `CarePlanActivity`, `CarePlanRecommendation`, `CarePlanActivityCategory`, and `CarePlanActivityStatus` via additive migration `20261231054334_add_care_plan_activities_and_recommendations`.
- Added activity creation (`POST /care-plans/:id/activities`) and idempotent status transition enforcement in `apps/api/src/care-plans/care-plans.service.ts`.

### M3 — AI Personalized Care Plan Generation
- Implemented `AiCarePlanGeneratorService` (`apps/api/src/care-plans/ai-care-plan-generator.service.ts`) reusing `CareContextBuilder`, `KnowledgeRetrievalService`, `LLM_PROVIDER`, `detectRedFlag`, `validateAssistantOutput`, and `verifyAndSanitizeCitations`.
- Added `POST /care-plans/generate` and `POST /care-plans/:id/regenerate` with structured JSON parsing, `20_000 ms` deadline, deterministic safe fallback, `clientRequestId` idempotency, and explicit `409 Conflict` consent before replacing an active plan.

### M4 — Assessment-Based Recommendations
- Implemented `CarePlanRecommendationsService` (`apps/api/src/care-plans/care-plan-recommendations.service.ts`) supporting educational recommendations across `FITNESS`, `HABITS`, `NUTRITION`, `SLEEP`, `STRESS`, and `CONSISTENCY`.
- Added `POST /care-plans/recommendations` and `GET /care-plans/recommendations` with SHA-256 `contentHash` deduplication, pre/post-LLM safety checks, and verified citations.

### M5 — Daily Routines and Activity Scheduling
- Implemented `CarePlanScheduleService` (`apps/api/src/care-plans/care-plan-schedule.service.ts`) with `Asia/Kolkata` date-key filtering, chronological grouping, and idempotent `COMPLETED` / `SKIPPED` transitions.
- Added `GET /care-plans/:id/activities`, `GET /care-plans/:id/activities/today`, `GET /care-plans/:id/schedule`, `PATCH /care-plans/activities/:activityId/complete`, and `PATCH /care-plans/activities/:activityId/skip`.
