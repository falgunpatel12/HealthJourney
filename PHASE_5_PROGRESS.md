# HealthJourney 2.0 — Phase 5: Notifications & Reminders Implementation Plan (M1–M9)

**Date:** 2026-12-31  
**Branch:** `main`  
**Status:** M1–M6 Complete (6 / 9 milestones) — M7–M9 Planned

---

## M1: Architecture Audit and Notification Design ✅
- **Objective:** Inspect existing backend, database, mobile, admin, and deployment infrastructure; design a Redis-free, privacy-first notification & reminder architecture.
- **Backend Requirements:** Audit `app.module.ts`, `CarePlanActivity`, `date.util.ts`, `env.validation.ts`, and `render.yaml`.
- **Mobile Requirements:** Audit `apps/mobile/package.json`, `app.json`, and `App.tsx` navigation state.
- **Admin Requirements:** Audit `apps/admin/src/App.tsx` and existing analytics patterns.
- **Database Changes:** None (audit only).
- **API Endpoints:** None (audit only).
- **Test Cases:** N/A (audit only).
- **Acceptance Criteria:** `PHASE_5_ARCHITECTURE.md` and `PHASE_5_PROGRESS.md` created without modifying application code.
- **Dependencies:** Phase 1–4 complete.

---

## M2: Notification Database Foundation ✅
- **Objective:** Add persistent models for device tokens, user preferences, and notifications/deliveries.
- **Backend Requirements:** Created `NotificationsModule` (`apps/api/src/notifications/notifications.module.ts`), `NotificationsController`, `NotificationsService`, `NotificationPreferencesService`, `DeviceTokenService`, and DTOs (`RegisterDeviceTokenDto`, `UpdateNotificationPreferencesDto`, `ListNotificationsQueryDto`), registered in `AppModule`.
- **Mobile Requirements:** None.
- **Admin Requirements:** None.
- **Database Changes:** Additive Prisma migration `20261231113702_add_notifications_and_reminders_foundation` adding `NotificationType`, `NotificationChannel`, `NotificationStatus`, `DevicePlatform`, `DeviceToken`, `NotificationPreference`, and `Notification` with indexes and `@unique` `idempotencyKey`.
- **API Endpoints:** `POST /notifications/devices`, `DELETE /notifications/devices/:id`, `GET /notifications/preferences`, `PATCH /notifications/preferences`, `GET /notifications`.
- **Verification Results:**
  - `prisma validate` & `prisma migrate status`: passed (13 migrations in sync).
  - `pnpm --filter api lint` & `pnpm --filter api build`: passed (0 errors).
  - `pnpm --filter api test`: **40/40 suites, 339/339 tests passed**.
  - `pnpm --filter api test:e2e --runInBand test/notifications-phase5.e2e-spec.ts test/care-plans-phase4.e2e-spec.ts`: **2/2 suites, 4/4 tests passed**.
- **Dependencies:** M1.

---

## M3: Push Notification Infrastructure ✅
- **Objective:** Implement device token registration, Expo Push API transport, delivery tracking, receipt verification, and retry/backoff worker.
- **Backend Requirements:**
  - Installed `@nestjs/schedule` (`12.0.5`) and registered `ScheduleModule.forRoot()` in `AppModule`.
  - Implemented `PushTransport` (`ExpoPushTransport` using Node 24 native `fetch` + `FakePushTransport` for offline/tests).
  - Implemented `PushNotificationService` (`apps/api/src/notifications/push-notification.service.ts`) with `NotificationDeliveryAttempt` logging, `DeviceNotRegistered` auto-deactivation, exponential backoff, and idempotent `processPendingReceipts`.
  - Implemented `NotificationDispatcherService` (`FOR UPDATE SKIP LOCKED` atomic claiming) and `NotificationSchedulerService` (`@Cron` every 1 min dispatch / every 5 min receipts).
  - Validated `NOTIFICATIONS_ENABLED`, `EXPO_PUSH_ACCESS_TOKEN`, and `NOTIFICATIONS_BATCH_SIZE` in `env.validation.ts` and `.env.example`.
- **Database Changes:** Additive migration `20261231114227_add_notification_delivery_attempts_and_receipts` (`expoReceiptStatus`, `receiptCheckedAt`, `NotificationDeliveryAttempt`).
- **Verification Results:**
  - `prisma validate` & `prisma migrate status`: passed (14 migrations in sync).
  - `pnpm --filter api lint` & `pnpm --filter api build`: passed (0 errors).
  - `pnpm --filter api test`: **42/42 suites, 348/348 tests passed**.
  - `pnpm --filter api test:e2e --runInBand test/notifications-phase5.e2e-spec.ts test/care-plans-phase4.e2e-spec.ts`: **2/2 suites, 5/5 tests passed**.
- **Dependencies:** M2.

---

## M4: Care-Plan Activity Reminders ✅
- **Objective:** Integrate `CarePlan` / `CarePlanActivity` scheduling and progress streaks with the PostgreSQL-backed notification pipeline.
- **Backend Requirements:**
  - Added IANA timezone & quiet-hours helpers (`getZonedDateTimeParts`, `isWithinQuietHours`, `resolveScheduledMinutes`) to `apps/api/src/common/utils/date.util.ts`.
  - Exported `CarePlanProgressService` from `CarePlansModule` and imported `CarePlansModule` into `NotificationsModule`.
  - Implemented `CarePlanReminderService` (`apps/api/src/notifications/care-plan-reminder.service.ts`) for upcoming category-aware activity reminders (`REMINDER_LEAD_MINUTES=15`), missed-activity nudges (`MISSED_ACTIVITY_GRACE_MINUTES=60`), 3/7/14/30-day streak milestone notifications, and `cancelPendingRemindersForActivity`.
  - Integrated `handleReminderPlanningCron` (`@Cron(EVERY_5_MINUTES)`) into `NotificationSchedulerService`.
- **Database Changes:** None (uses `Notification.idempotencyKey` prefixes `activity-reminder:`, `missed-activity:`, `streak-milestone:`).
- **Verification Results:**
  - `prisma validate` & `prisma migrate status`: passed (14 migrations in sync).
  - `pnpm --filter api lint` & `pnpm --filter api build`: passed (0 errors).
  - `pnpm --filter api test`: **43/43 suites, 355/355 tests passed**.
  - `pnpm --filter api test:e2e --runInBand --forceExit test/notifications-phase5.e2e-spec.ts test/care-plans-phase4.e2e-spec.ts`: **2/2 suites, 6/6 tests passed**.
- **Dependencies:** M3.

---

## M5: Smart Reminders and Scheduling ✅
- **Objective:** Build custom recurring reminder schedules, deterministic smart time suggestions, and mobile reminder management integrated with the PostgreSQL scheduler.
- **Backend Requirements:**
  - Implemented `ReminderScheduleService` (`apps/api/src/notifications/reminder-schedule.service.ts`) with CRUD, pause/resume, per-user cap (20), automatic cancellation of obsolete `PENDING` notifications on edit/pause/delete, and deterministic `getSuggestedTimes` (avoiding quiet hours and `+/-30 min` conflicts, `isConfirmedSchedule: false`).
  - Integrated `planCustomReminderNotifications` into `NotificationSchedulerService.handleReminderPlanningCron` with IANA timezone & DST-safe `Intl.DateTimeFormat` conversion and `custom-reminder:<id>:<dateKey>` idempotency.
- **Mobile Requirements:** Built `RemindersScreen` (`apps/mobile/src/screens/RemindersScreen.tsx`) and wired the `Remind` tab in `DailyCarePlanScreen.tsx` with suggested times, create/edit/pause/resume/delete, and loading/empty/error/success states.
- **Database Changes:** Additive migration `20261231120436_add_custom_reminder_schedules` (`ReminderFrequency` enum + `ReminderSchedule` model).
- **API Endpoints:** `GET /notifications/reminders/suggestions`, `POST /notifications/reminders`, `GET /notifications/reminders`, `PATCH /notifications/reminders/:id`, `PATCH /notifications/reminders/:id/pause`, `PATCH /notifications/reminders/:id/resume`, `DELETE /notifications/reminders/:id`.
- **Verification Results:**
  - `prisma validate` & `prisma migrate status`: passed (15 migrations in sync).
  - `pnpm --filter api lint` & `pnpm --filter api build`: passed (0 errors).
  - `pnpm --filter api test`: **44/44 suites, 359/359 tests passed**.
  - `pnpm --filter api test:e2e --runInBand --forceExit test/notifications-phase5.e2e-spec.ts test/care-plans-phase4.e2e-spec.ts`: **2/2 suites, 7/7 tests passed**.
  - `pnpm --filter mobile exec tsc --noEmit` & `pnpm --filter mobile test`: passed (0 errors).
- **Dependencies:** M4.

---

## M6: Notification Preferences ✅
- **Objective:** Deliver a complete, reliable notification preferences experience with dispatch-time suppression and Mobile settings UI.
- **Backend Requirements:**
  - Hardened `UpdateNotificationPreferencesDto` and `NotificationPreferencesService` to enforce paired `quietHoursStart` / `quietHoursEnd` (`HH:MM` or both `null`).
  - Updated `PushNotificationService.deliverNotification` and `NotificationDispatcherService` to enforce category opt-outs, `pushEnabled=false` (downgrading `BOTH` to `IN_APP` without deleting history), and quiet-hour deferral at dispatch time.
- **Mobile Requirements:** Built `NotificationPreferencesScreen` (`apps/mobile/src/screens/NotificationPreferencesScreen.tsx`) and wired the `Prefs` tab in `DailyCarePlanScreen.tsx` with master push, in-app, category toggles, quiet-hours toggle + inputs, IANA timezone presets/input, and loading/error/success states.
- **Database Changes:** None (reused M2 `NotificationPreference` model).
- **API Endpoints:** `GET /notifications/preferences`, `PATCH /notifications/preferences`.
- **Verification Results:**
  - `prisma validate` & `prisma migrate status`: passed (15 migrations in sync).
  - `pnpm --filter api lint` & `pnpm --filter api build`: passed (0 errors).
  - `pnpm --filter api test`: **44/44 suites, 361/361 tests passed**.
  - `pnpm --filter api test:e2e --runInBand --forceExit test/notifications-phase5.e2e-spec.ts test/care-plans-phase4.e2e-spec.ts`: **2/2 suites, 8/8 tests passed**.
  - `pnpm --filter mobile exec tsc --noEmit`, `pnpm --filter mobile test`, & `node --test apps/mobile/tests/notifications-preferences.test.mjs`: passed (3/3 preference helper tests).
- **Dependencies:** M3, M5.

---

## M7: In-App Notification Centre
- **Objective:** Provide a persistent in-app notification inbox with unread badge counts and read/read-all actions.
- **Backend Requirements:** Implement `NotificationsInboxService` with paginated listing, `unreadCount`, idempotent `markAsRead`, and `markAllAsRead`.
- **Mobile Requirements:** Add Notification Centre bell icon + unread badge in header, `NotificationsScreen.tsx` with pull-to-refresh, mark-read, mark-all-read, and deep-link navigation on tap.
- **Admin Requirements:** None.
- **Database Changes:** None.
- **API Endpoints:** `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`.
- **Test Cases:** Pagination, `unreadOnly` filter, cross-user 404 on `markAsRead`, idempotent `read-all`, mobile inbox tests.
- **Acceptance Criteria:** Users can view, read, and deep-link from notifications even if push permissions are declined.
- **Dependencies:** M3, M6.

---

## M8: Admin Monitoring and Management
- **Objective:** Enable administrators to monitor notification health, delivery rates, and retry failed deliveries without exposing private user health data.
- **Backend Requirements:** Implement admin metrics, sanitized failure diagnostics, and retry endpoints guarded by `RolesGuard` (`ADMIN`).
- **Mobile Requirements:** None.
- **Admin Requirements:** Add `NotificationsMonitoring.tsx` component and `Notifications` sidebar tab in `apps/admin/src/App.tsx`.
- **Database Changes:** None.
- **API Endpoints:** `GET /notifications/admin/metrics`, `GET /notifications/admin/failures`, `POST /notifications/admin/retry-failed`.
- **Test Cases:** RBAC `403` for customer tokens, `200` for admin, sanitized failure output (no device tokens/PII), admin build/lint/tests.
- **Acceptance Criteria:** Admin console displays real-time delivery stats and supports safe retry of failed jobs.
- **Dependencies:** M3, M7.

---

## M9: Testing, Security, Documentation and Handover
- **Objective:** Complete end-to-end regression, security, and reliability verification across API, Mobile, and Admin, and publish Phase 5 handover documentation.
- **Backend Requirements:** Full Jest unit + `--runInBand` E2E suite covering all notification flows and security isolation.
- **Mobile Requirements:** `tsc --noEmit`, unit tests, Expo export verification.
- **Admin Requirements:** `oxlint`, `vite build`, unit tests.
- **Database Changes:** Verify all migrations and indexes.
- **API Endpoints:** All Phase 1–5 endpoints verified.
- **Test Cases:** Ownership isolation, token deactivation, quiet hours, DST/timezone boundaries, retry backoff, non-blocking dispatch.
- **Acceptance Criteria:** All test suites pass; `PHASE_5_TEST_REPORT.md`, `PHASE_5_SECURITY_REPORT.md`, `PHASE_5_DEPLOYMENT_GUIDE.md`, `PHASE_5_FINAL_HANDOVER.md`, and `README.md` updated and pushed to `origin/main`.
- **Dependencies:** M2–M8.
