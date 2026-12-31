# HealthJourney 2.0 — Phase 4 Security Report

**Date:** 2026-12-31  
**Scope:** Phase 4 Intelligent Care Plans (Backend APIs, Prisma/PostgreSQL, Mobile, Admin)

---

## 1. Authentication, Authorization & Ownership Isolation
- **JWT Enforcement:** All `/care-plans/*` endpoints are protected by `JwtAuthGuard`. Unauthenticated requests are rejected with `401 Unauthorized`.
- **Admin RBAC:** Admin-only endpoints (`POST /care-plans`, `PATCH /care-plans/:id`, `DELETE /care-plans/:id`, `GET /care-plans/admin/analytics`) are guarded by `RolesGuard` + `@Roles('ADMIN')`. Customer tokens receive `403 Forbidden`.
- **User Ownership Scoping:** Every customer-scoped read/write operation (`findOne`, `regenerate`, `listActivities`, `getTodayActivities`, `getSchedule`, `completeActivity`, `skipActivity`, `rescheduleActivity`, `getPlanProgress`, `submitActivityFeedback`, `analyzeAdjustments`, `listAdjustments`, `acceptAdjustment`, `rejectAdjustment`) verifies `userId === req.user.userId` and returns `404 Not Found` for missing or foreign-owned resources to prevent IDOR enumeration.
- **UUID Validation:** All `:id`, `:activityId`, and `:adjustmentId` route parameters use `ParseUUIDPipe`.

## 2. Input Validation & Data Integrity
- **DTO Whitelisting:** Request payloads use `class-validator` DTOs (`GenerateCarePlanDto`, `RegenerateCarePlanDto`, `CreateCarePlanActivityDto`, `RescheduleCarePlanActivityDto`, `SubmitActivityFeedbackDto`, `DecideAdjustmentDto`) with strict length limits, regex validation for `scheduledTime`, and enum checks.
- **Database Constraints:** Unique constraint `[carePlanId, scheduledDate, title]` prevents duplicate daily activities; `onDelete: Cascade` cleanly removes child activities and adjustments when a plan is deleted.
- **Transactional Safety:** `acceptAdjustment` executes inside `prisma.$transaction`, updating only `PENDING` activities while preserving completed/skipped history.

## 3. AI Safety & Clinical Boundaries
- **Pre-LLM Red-Flag Detection:** `detectRedFlag` runs on user goals, feedback notes, and adaptive analysis inputs before LLM invocation. Urgent red flags immediately surface emergency guidance and block unsafe plan adjustments.
- **Post-LLM Output Validation:** `validateAssistantOutput` checks generated plans, recommendations, and adaptive rationales against non-diagnostic and non-prescriptive boundaries.
- **Citation Verification:** `verifyAndSanitizeCitations` grounds retrieved knowledge references against the active pgvector knowledge base.
- **Disclaimer:** All AI-generated plans, recommendations, and adaptive suggestions carry `WELLNESS_DISCLAIMER`.

## 4. Known Limitations (Documented Honestly)
- Regex/heuristic safety gates (`detectRedFlag`, `validateAssistantOutput`) provide deterministic baseline guardrails but are not a substitute for qualified clinical review.
- Aggregate admin analytics (`GET /care-plans/admin/analytics`) intentionally omit private customer feedback notes to minimize PII exposure.
