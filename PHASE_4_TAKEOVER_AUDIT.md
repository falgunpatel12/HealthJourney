# HealthJourney 2.0 — Phase 4 Takeover Audit (M5–M9)

**Date:** 2026-12-31  
**Repository:** `https://github.com/falgunpatel12/HealthJourney`  
**Branch:** `main`  
**Verified HEAD:** `cfb0694db8f1ad575a45c50681ec70085e5d1a6a` (`main...origin/main`, clean working tree)  
**Project Notice:** HealthJourney is an independent educational/portfolio project, **not** an official Traya product.

---

## 1. Existing Completed Functionality (Verified from Repository & Git History)

### M1 — Architecture and System Audit (`88d47f7`)
- `PHASE_4_ARCHITECTURE.md` documents the Care Plan architecture, reusable services (`CareContextBuilder`, `LLM_PROVIDER`, `KnowledgeRetrievalService`, Phase 3 safety gates), Prisma extensions, and API design.

### M2 — Care Plan Database Foundation (`8ea0e20`)
- Additive migration `apps/api/prisma/migrations/20261231054334_add_care_plan_activities_and_recommendations/migration.sql` applied cleanly (10 migrations total in `apps/api/prisma/migrations`).
- Prisma schema (`apps/api/prisma/schema.prisma`) includes:
  - Extended `CarePlan` (`brandId` nullable, `goal`, `isAiGenerated`, `metadata`).
  - `CarePlanActivity` (`id`, `carePlanId`, `title`, `description`, `category`, `scheduledDate`, `estimatedDuration`, `status`, `completedAt`, `feedback`, `createdAt`, `updatedAt`, unique `[carePlanId, scheduledDate, title]`).
  - `CarePlanRecommendation` (`id`, `userId`, `assessmentId`, `carePlanId`, `category`, `title`, `summary`, `rationale`, `citations`, `safetyNotice`, `contentHash`, `createdAt`).
  - Enums: `CarePlanActivityCategory` (`FITNESS`, `HABITS`, `NUTRITION`, `SLEEP`, `STRESS`, `CONSISTENCY`), `CarePlanActivityStatus` (`PENDING`, `COMPLETED`, `SKIPPED`).
- `CarePlansService` (`apps/api/src/care-plans/care-plans.service.ts`) supports plan creation, retrieval, updates, deletion, activity creation (`POST /care-plans/:id/activities`), and idempotent status transition enforcement.

### M3 — AI Personalized Care Plan Generation (`679ce56`)
- `AiCarePlanGeneratorService` (`apps/api/src/care-plans/ai-care-plan-generator.service.ts`) reuses `CareContextBuilder`, `KnowledgeRetrievalService`, `LLM_PROVIDER`, `detectRedFlag`, `validateAssistantOutput`, and `verifyAndSanitizeCitations`.
- Endpoints: `POST /care-plans/generate`, `POST /care-plans/:id/regenerate`.
- Includes structured JSON parsing, `20_000 ms` provider deadline, deterministic safe fallback, `clientRequestId` idempotency, and `409 Conflict` consent guard before replacing an active plan.

### M4 — Assessment-Based Recommendations (`a4f7f86`)
- `CarePlanRecommendationsService` (`apps/api/src/care-plans/care-plan-recommendations.service.ts`) generates educational recommendations with SHA-256 `contentHash` deduplication, pre/post-LLM safety checks, and verified citations.
- Endpoints: `POST /care-plans/recommendations`, `GET /care-plans/recommendations`.

### Partial M5 — Daily Care Plan Scheduling Backend (`cfb0694`)
- `CarePlanScheduleService` (`apps/api/src/care-plans/care-plan-schedule.service.ts`) implements:
  - `GET /care-plans/:id/activities` (filterable by `date` / `status`, `Asia/Kolkata` date-key handling)
  - `GET /care-plans/:id/activities/today`
  - `GET /care-plans/:id/schedule` (chronological date grouping)
  - `PATCH /care-plans/activities/:activityId/complete` (idempotent, supports optional `feedback`)
  - `PATCH /care-plans/activities/:activityId/skip` (idempotent, supports optional `feedback`)

---

## 2. Existing Incomplete or Missing Functionality (M5–M9)

### Milestone 5 Gaps (Daily Care Plan Scheduling)
1. **Activity Rescheduling:** No `PATCH /care-plans/activities/:activityId/reschedule` endpoint or service method to reschedule an activity's `scheduledDate` (and optional `scheduledTime`), with plan date-bounds validation, `Asia/Kolkata` normalization, and `[carePlanId, scheduledDate, title]` duplicate protection.
2. **Time-of-Day / Scheduled Time Organization:** `CarePlanActivity` currently has `scheduledDate` and `estimatedDuration` but no `scheduledTime` (e.g. `"08:00"` / `"MORNING"` / `"EVENING"`), which is needed to organize daily activities by both date and time.
3. **Extended Wellness Categories:** `CarePlanActivityCategory` currently has `FITNESS`, `HABITS`, `NUTRITION`, `SLEEP`, `STRESS`, `CONSISTENCY`. Adding `HYDRATION`, `MINDFULNESS`, and `GENERAL_WELLNESS` (additive enum values) provides full alignment with daily wellness scheduling.
4. **Mobile Daily Care Plan UI:** `apps/mobile/App.tsx` currently has 4 tabs (`today`, `assessment`, `coach`, `progress`) backed only by legacy `RoutineTask` endpoints. There is no Care Plan daily schedule screen or Care Plan activity complete/skip/reschedule UI in `apps/mobile/src/screens/`.
5. **Admin Scheduled Activity Visibility:** `apps/admin/src/App.tsx` has `dashboard`, `customers`, `brands`, and `knowledge`, with no visibility into Phase 4 Care Plans / scheduled activities.

### Milestone 6 Gaps (Care Plan Progress Tracking & Analytics)
- No Care Plan progress calculation service or endpoints:
  - Daily, weekly, and monthly completion percentages.
  - Total completed / skipped / pending counts.
  - Current and best adherence streaks (timezone-aware `Asia/Kolkata`, distinct from legacy `RoutineCompletion`).
  - Per-plan and per-category progress breakdown.
- No Mobile Care Plan Progress Dashboard UI.
- No Admin aggregate Care Plan progress & adherence analytics endpoint or UI.

### Milestone 7 Gaps (Adaptive & Personalized Care Plans)
- No `CarePlanAdjustment` / feedback-driven adaptive plan model or migration.
- No structured feedback collection (`TOO_EASY`, `TOO_DIFFICULT`, `NOT_RELEVANT`, `HELPFUL`, `NOT_HELPFUL`) linked to care plan activities/plans.
- No adaptive pattern analysis (e.g., repeated skips, repeated difficulty feedback, low category adherence) generating explainable, user-confirmable adjustment recommendations.
- No accept / reject adjustment workflow (`POST /care-plans/:id/adjustments/analyze`, `GET /care-plans/:id/adjustments`, `PATCH /care-plans/adjustments/:adjustmentId/accept`, `PATCH /care-plans/adjustments/:adjustmentId/reject`) that preserves the existing active plan unless the user explicitly accepts.
- No Mobile UI for feedback submission and reviewing/accepting/rejecting adaptive adjustments.

### Milestone 8 Gaps (Full Mobile & Admin Integration)
- Complete end-to-end Care Plan hub in Mobile (`apps/mobile/src/screens/CarePlanScreen.tsx` + supporting views/modals + `api.ts` & `types/api.ts`) integrating:
  - Active plan overview + AI plan generation / regeneration with consent
  - Assessment-based recommendations
  - Daily schedule + complete / skip / reschedule + feedback
  - Progress & streaks dashboard
  - Adaptive adjustment review (accept / reject)
  - Loading, empty, offline/retry, 401 logout, and accessibility labels
- Complete Care Plan monitoring & aggregate analytics in Admin (`apps/admin/src/components/CarePlansOverview.tsx` + `CustomerDetails.tsx` enhancements) with strict Admin RBAC.

### Milestone 9 Gaps (Final Testing, Security & Documentation)
- Full cross-monorepo verification after M5–M8 changes.
- Missing Phase 4 handover reports:
  - `PHASE_4_TEST_REPORT.md`
  - `PHASE_4_SECURITY_REPORT.md`
  - `PHASE_4_DEPLOYMENT_GUIDE.md`
  - `PHASE_4_FINAL_HANDOVER.md`
  - Updated `PHASE_4_PROGRESS.md` and `README.md`.

---

## 3. Potential Integration Issues & Risks
1. **NestJS Route Ordering:** In `CarePlansController`, literal routes (`/care-plans/progress`, `/care-plans/adjustments/...`, `/care-plans/activities/...`, `/care-plans/admin/...`) must be registered **before** parameterized `@Get(':id')` and `@Patch(':id')` routes so NestJS does not treat `"progress"` or `"activities"` as a `:id` UUID.
2. **Prisma Additive Migrations Only:** Enum additions (`ALTER TYPE ... ADD VALUE`) and new columns/tables must be additive and backward-compatible with existing data in `healthjourney_dev`.
3. **E2E Test Isolation:** Running `pnpm --filter api test:e2e` without `--runInBand` causes parallel Jest workers to race on shared `KnowledgeDocument` rows. Always run E2E with `--runInBand`.
4. **Safety Pipeline Reuse:** Any AI-assisted adaptive adjustment reasoning (M7) must pass through `detectRedFlag`, `validateAssistantOutput`, and `verifyAndSanitizeCitations` with bounded deterministic fallback.

---

## 4. Test Coverage Gaps
- Rescheduling validation (out-of-bounds dates, duplicate title+date conflict, cross-user 404).
- Care Plan progress & streak edge cases (0 activities, all skipped, multi-day streak breaks, `Asia/Kolkata` midnight boundaries, idempotent completion).
- Adaptive adjustment engine (pattern detection, explainability, non-destructive reject, transactional accept, safety gate blocking unsafe suggestions).
- Mobile API client & helper unit tests for new Care Plan, schedule, progress, and adjustment endpoints.
- Admin component/API helper tests for Care Plan analytics & RBAC.

---

## 5. Exact Implementation Plan (M5–M9)

1. **M5 (`feat(phase-4): implement daily care plan scheduling`):**
   - Additive migration: add `scheduledTime` (`String?`) to `CarePlanActivity`, add `HYDRATION`, `MINDFULNESS`, `GENERAL_WELLNESS` to `CarePlanActivityCategory`.
   - Extend `CarePlanScheduleService` & `CarePlansController` with `PATCH /care-plans/activities/:activityId/reschedule` and time-of-day sorting.
   - Add Mobile `CarePlan` tab / Daily Care Plan screen (today's activities, complete/skip/reschedule, notes/feedback, loading/empty/error states).
   - Add unit + E2E + mobile tests; commit & push.
2. **M6 (`feat(phase-4): implement care plan progress tracking`):**
   - Implement `CarePlanProgressService` (`GET /care-plans/:id/progress`, `GET /care-plans/progress/summary`, `GET /care-plans/admin/analytics`).
   - Add Mobile Progress summary cards/breakdown inside Care Plan & Progress views + Admin aggregate stats.
   - Add unit + E2E + mobile tests; commit & push.
3. **M7 (`feat(phase-4): implement adaptive personalized care plans`):**
   - Additive migration: `CarePlanFeedbackType` (`TOO_EASY`, `TOO_DIFFICULT`, `NOT_RELEVANT`, `HELPFUL`, `NOT_HELPFUL`), `CarePlanAdjustmentStatus` (`PENDING`, `ACCEPTED`, `REJECTED`), `CarePlanAdjustment` model, and optional `feedbackType` on `CarePlanActivity`.
   - Implement `CarePlanAdaptiveService` + endpoints for feedback submission, pattern-based adjustment generation (with Phase 3 safety pipeline), adjustment history, accept, and reject.
   - Add Mobile feedback & adaptive adjustment accept/reject UI + tests; commit & push.
4. **M8 (`feat(phase-4): integrate care plans into mobile and admin`):**
   - Complete Mobile Care Plan hub (plan generation/regeneration, recommendations, daily schedule, progress, adaptive adjustments, accessibility, offline/retry handling).
   - Complete Admin `CarePlansOverview` page & navigation with RBAC and aggregate monitoring.
   - Verify Mobile Expo export (web/android/ios), Admin build/lint/tests, API unit + E2E; commit & push.
5. **M9 (`test(phase-4): complete testing security and documentation`):**
   - Execute full verification suite across API, Admin, and Mobile.
   - Author `PHASE_4_TEST_REPORT.md`, `PHASE_4_SECURITY_REPORT.md`, `PHASE_4_DEPLOYMENT_GUIDE.md`, `PHASE_4_FINAL_HANDOVER.md`, and update `PHASE_4_PROGRESS.md` and `README.md`.
   - Commit & push to `origin/main`.
