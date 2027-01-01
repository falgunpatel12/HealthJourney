# HealthJourney 2.0 — Phase 5: Notifications & Reminders Architecture

**Date:** 2026-12-31  
**Repository:** `https://github.com/falgunpatel12/HealthJourney`  
**Branch:** `main` (`775be94`)  
**Status:** M1 Architecture Audit & Design (No implementation started)

> **Project Notice:** HealthJourney is an independent educational/portfolio project, **not** an official Traya product.

---

## 1. Existing System Audit (Verified Against Repository)

### 1.1 Backend (`apps/api`)
- **Framework:** NestJS 12 + TypeScript + Prisma 6.19.3 + PostgreSQL 16 (`pgvector/pgvector:pg16`).
- **Existing Modules (`apps/api/src/app.module.ts`):** `PrismaModule`, `UsersModule`, `AuthModule`, `BrandsModule`, `AssessmentsModule`, `CarePlansModule`, `RoutinesModule`, `AnalyticsModule`, `AssistantModule`, `KnowledgeManagementModule`.
- **Auth & RBAC:** `JwtAuthGuard` + `RolesGuard` (`@Roles('ADMIN')`), `@nestjs/throttler` (in-memory, 10 req/60s default).
- **Scheduling / Queues:** **None.** `@nestjs/schedule`, `bull`, `bullmq`, and Redis are **not** installed (`apps/api/package.json`). `render.yaml` provisions only a single Node web service (`healthjourney-api`) and PostgreSQL (`healthjourney-db`).
- **Care Plans & Activities (`apps/api/prisma/schema.prisma`):**
  - `CarePlan` (`id`, `userId`, `title`, `goal`, `status`, `startDate`, `endDate`, `durationDays`).
  - `CarePlanActivity` (`id`, `carePlanId`, `title`, `category`, `scheduledDate`, `scheduledTime`, `estimatedDuration`, `status`, `feedbackType`).
  - `CarePlanAdjustment` (`id`, `carePlanId`, `userId`, `triggerPattern`, `status`).
  - `RoutineTask` / `RoutineCompletion` (legacy daily routines).
- **Timezone Utilities (`apps/api/src/common/utils/date.util.ts`):** Deterministic `Asia/Kolkata` date-key helpers (`getIndiaDateKey`, `addDaysToDateKey`, `dateKeyToUtcDate`).

### 1.2 Mobile (`apps/mobile`)
- **Framework:** Expo `~58.1.5`, React Native `0.88.2`, React `19.3.0`, TypeScript `~6.0.3`.
- **Installed Dependencies:** `expo-secure-store`, `expo-status-bar`, `react`, `react-dom`, `react-native`, `react-native-web`.
- **Push Notification Infrastructure:** **Not implemented.** `expo-notifications`, `expo-device`, and `expo-constants` are not installed; `apps/mobile/app.json` has no `notification` plugin or deep-link `scheme` configured.
- **Navigation (`apps/mobile/App.tsx`):** State-driven 5-tab layout (`today`, `careplan`, `assessment`, `coach`, `progress`) with `token` persisted in `expo-secure-store`.

### 1.3 Admin Dashboard (`apps/admin`)
- **Framework:** React + Vite + TypeScript.
- **Existing Pages (`apps/admin/src/App.tsx`):** `dashboard`, `customers`, `careplans`, `brands`, `knowledge`.
- **Notification Monitoring:** **Not implemented.**

---

## 2. Recommended Notification Architecture (No Redis Required)

Because the deployment topology (`render.yaml` + `docker-compose.yml`) uses a single NestJS API + PostgreSQL without Redis, we recommend a **PostgreSQL-backed Outbox & Reminder Scheduler** paired with **Expo Push Notifications** and a persistent **In-App Notification Centre**.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    NestJS NotificationsModule                           │
│                                                                         │
│  ┌──────────────────────┐   ┌───────────────────────┐                  │
│  │ CarePlanSchedule /   │   │ ReminderPlannerCron   │                  │
│  │ Adaptive / Coach     │──▶│ (@nestjs/schedule)    │                  │
│  │ Events               │   │ every 1–5 min         │                  │
│  └──────────────────────┘   └──────────┬────────────┘                  │
│                                        ▼                                │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │ PostgreSQL (Prisma): Notification + NotificationDeliveryAttempt  │   │
│  │ - Unique idempotencyKey prevents duplicate reminders             │   │
│  │ - Quiet hours & User NotificationPreference enforced before send │   │
│  └─────────────────────────────────┬────────────────────────────────┘   │
│                                    ▼                                    │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │ NotificationDispatcherService (async, non-blocking)              │   │
│  │ - Claims due PENDING rows (bounded batch, exponential backoff)   │   │
│  │ - In-App: immediately readable via GET /notifications            │   │
│  │ - Push: Expo Push API (https://exp.push.ticket/api/v2/push/send) │   │
│  │   via Node built-in fetch (no extra push SDK required)           │   │
│  │ - Handles DeviceNotRegistered -> marks DeviceToken inactive      │   │
│  └──────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────┘
                                     │
                 ┌───────────────────┴───────────────────┐
                 ▼                                       ▼
     ┌───────────────────────┐               ┌───────────────────────┐
     │ Expo Mobile App       │               │ Admin Console         │
     │ - expo-notifications  │               │ - Delivery metrics    │
     │ - Device token reg    │               │ - Failed/retry view   │
     │ - Deep-link tab/screen│               │ - Safe system notices │
     │ - In-App Inbox        │               │   (RBAC ADMIN only)   │
     └───────────────────────┘               └───────────────────────┘
```

### Key Architectural Decisions
1. **No Redis / BullMQ Needed:** PostgreSQL (`Notification` table with `scheduledFor`, `status`, `nextRetryAt`, `idempotencyKey`) serves as a durable, ACID-compliant job queue. A lightweight `@nestjs/schedule` cron/interval worker processes due batches asynchronously so normal API requests are never blocked.
2. **Expo Push API via Native `fetch`:** Node 24 has native `fetch`. Calling Expo's Push API (`https://exp.push.ticket/api/v2/push/send` / `https://exp.push.api/v2/push/getReceipts` -> `https://exp.push.api` / `https://exp.push.ticket` — specifically `https://exp.push.api/v2/push/send` or `exp.host/--/api/v2/push/send`) via a clean `PushTransport` interface allows deterministic `FakePushTransport` in tests and zero unnecessary backend SDK bloat.
3. **Privacy-First Notification Payloads:** Push notification titles and bodies **never** include sensitive assessment scores, medical conditions, raw notes, or personal health details (e.g., `"Time for your scheduled wellness activity"` instead of clinical details). Detailed context is fetched only after the authenticated user opens the app.
4. **Timezone & DST Safety:** Store user IANA timezone on `NotificationPreference` (default `'Asia/Kolkata'`), compute local wall-clock schedule times using `Intl.DateTimeFormat`, and convert to UTC timestamps (`scheduledFor`) at planning time.
5. **Deep Linking:** Each notification stores a structured `deepLink` payload (e.g., `{ tab: 'careplan', view: 'today', carePlanId, activityId }` or `{ tab: 'coach', conversationId }`) so tapping a push or in-app notification routes directly to the target screen in `apps/mobile/App.tsx`.

---

## 3. Proposed Database Models (Additive Prisma Schema)

1. **Enums:**
   - `NotificationType`: `ACTIVITY_REMINDER`, `MISSED_ACTIVITY_NUDGE`, `ADAPTIVE_SUGGESTION`, `STREAK_MILESTONE`, `WEEKLY_SUMMARY`, `COACH_FOLLOWUP`, `SYSTEM_ANNOUNCEMENT`
   - `NotificationChannel`: `IN_APP`, `PUSH`, `BOTH`
   - `NotificationStatus`: `PENDING`, `PROCESSING`, `SENT`, `FAILED`, `CANCELLED`
   - `DevicePlatform`: `IOS`, `ANDROID`, `WEB`
2. **`DeviceToken`:**
   - `id` (UUID), `userId` (FK `User` cascade), `token` (`String` unique), `platform` (`DevicePlatform`), `deviceName` (`String?`), `isActive` (`Boolean @default(true)`), `lastSeenAt` (`DateTime`), `createdAt`, `updatedAt`.
3. **`NotificationPreference`:**
   - `id` (UUID), `userId` (`String @unique`, FK `User` cascade), `pushEnabled` (`Boolean @default(true)`), `inAppEnabled` (`Boolean @default(true)`), `activityReminders` (`Boolean @default(true)`), `adaptiveSuggestions` (`Boolean @default(true)`), `streakMilestones` (`Boolean @default(true)`), `weeklySummaries` (`Boolean @default(true)`), `coachFollowups` (`Boolean @default(true)`), `quietHoursStart` (`String?`, e.g. `"22:00"`), `quietHoursEnd` (`String?`, e.g. `"07:00"`), `timezone` (`String @default("Asia/Kolkata")`), `createdAt`, `updatedAt`.
4. **`Notification`:**
   - `id` (UUID), `userId` (FK `User` cascade), `type` (`NotificationType`), `channel` (`NotificationChannel`), `status` (`NotificationStatus @default(PENDING)`), `title` (`String`), `body` (`String`), `deepLink` (`Json?`), `idempotencyKey` (`String @unique`), `scheduledFor` (`DateTime`), `sentAt` (`DateTime?`), `readAt` (`DateTime?`), `dismissedAt` (`DateTime?`), `retryCount` (`Int @default(0)`), `maxRetries` (`Int @default(3)`), `nextRetryAt` (`DateTime?`), `lastError` (`String?`), `expoTicketId` (`String?`), `createdAt`, `updatedAt`.
   - Indexes: `@@index([userId, readAt, createdAt])`, `@@index([userId, dismissedAt, createdAt])`, `@@index([userId, dismissedAt, readAt])`, `@@index([status, scheduledFor, nextRetryAt])`.

---

## 4. Proposed API Endpoints

### Customer Endpoints (`JwtAuthGuard`)
- `POST /notifications/devices` — Register or refresh an Expo push token for the authenticated user.
- `DELETE /notifications/devices/:id` — Deactivate/remove an owned device token (used on logout or opt-out).
- `GET /notifications/preferences` — Retrieve (or auto-initialize default) notification preferences.
- `PATCH /notifications/preferences` — Update opt-in toggles, quiet hours, and timezone.
- `GET /notifications` — Paginated in-app notification centre (`page`, `limit`, `unreadOnly`), excluding dismissed notifications, plus `unreadCount`.
- `GET /notifications/unread-count` — Unread non-dismissed notification count for the authenticated user.
- `PATCH /notifications/:id/read` — Mark an owned non-dismissed notification as read (idempotent).
- `PATCH /notifications/read-all` — Mark all owned unread non-dismissed notifications as read.
- `DELETE /notifications/:id` — Soft-dismiss an owned notification (`dismissedAt`, idempotent).

### Admin Endpoints (`JwtAuthGuard` + `RolesGuard` + `@Roles('ADMIN')`)
- `GET /notifications/admin/metrics` — Aggregate delivery stats (pending, sent, failed, active devices, read rate) without exposing private notification bodies.
- `GET /notifications/admin/failures` — Recent failed delivery diagnostics (sanitized error codes, no tokens/PII) for monitoring.
- `POST /notifications/admin/retry-failed` — Re-queue eligible failed notifications for retry.

---

## 5. Security & Reliability Controls
- **Ownership Isolation:** Every `/notifications/*` customer endpoint scopes queries by `userId = req.user.userId` and returns `404` for foreign IDs.
- **Device Token Hygiene:** Re-registering an existing Expo token transfers/updates ownership only for the authenticated user and resets `isActive = true`; `DeviceNotRegistered` receipts automatically mark the token `isActive = false`.
- **Duplicate Prevention:** Deterministic `idempotencyKey` (e.g., `activity:${activityId}:${dateKey}` or `streak:${userId}:${planId}:${streakDays}`) enforced at the DB level (`@unique`).
- **Quiet Hours & Opt-Out:** If a scheduled reminder falls inside the user's `quietHoursStart..quietHoursEnd` window in their local `timezone`, push delivery is deferred until `quietHoursEnd` (or skipped if the category is disabled).
- **Non-Blocking Dispatch:** Cron/interval worker runs out-of-band with bounded batch size (`NOTIFICATIONS_BATCH_SIZE`, default `50`), `AbortSignal.timeout(10_000)`, `FOR UPDATE SKIP LOCKED` atomic claiming, and exponential backoff (`1m`, `2m`, `4m`).
- **Idempotent Receipt Checking:** `NotificationDeliveryAttempt` records every ticket and receipt check; `Notification.receiptCheckedAt` & `expoReceiptStatus` prevent re-checking already-processed receipts.
- **Environment Configuration:** Controlled by `NOTIFICATIONS_ENABLED` (`"false"` default), `EXPO_PUSH_ACCESS_TOKEN` (optional), and `NOTIFICATIONS_BATCH_SIZE` (`1..500`, default `50`).
- **Care-Plan Reminder Planner (`CarePlanReminderService`):** Scans bounded `PENDING` activities on `ACTIVE` care plans every 5 minutes (`NotificationSchedulerService.handleReminderPlanningCron`), evaluates user local `dateKey` & `minutesOfDay` via `getZonedDateTimeParts` (`Intl.DateTimeFormat`), enforces `isWithinQuietHours` & user opt-outs, generates privacy-safe category reminders (`REMINDER_LEAD_MINUTES`, default 15m), missed-activity nudges (`MISSED_ACTIVITY_GRACE_MINUTES`, default 60m), and 3/7/14/30-day streak milestone notifications via `CarePlanProgressService` with deterministic `idempotencyKey`s.
- **Custom Reminder Schedules (`ReminderSchedule` + `ReminderScheduleService`):** Supports user-defined daily/weekly/custom-day schedules (capped at 20 per user), deterministic conflict-free smart time suggestions (`GET /notifications/reminders/suggestions`, clearly marked `isConfirmedSchedule: false`), pause/resume/edit/delete with automatic cancellation of obsolete `PENDING` notifications, and Mobile `RemindersScreen` integration.
- **Notification Preferences & Dispatch-Time Suppression (`NotificationPreferencesService` + `PushNotificationService`):**
  - `NotificationPreference` defaults: `pushEnabled=true`, `inAppEnabled=true`, `activityReminders=true`, `adaptiveSuggestions=true`, `streakMilestones=true`, `weeklySummaries=true`, `coachFollowups=true`, `quietHoursStart=null`, `quietHoursEnd=null`, `timezone="Asia/Kolkata"`.
  - `activityReminders` governs care-plan activity reminders, missed-activity nudges, and custom reminder schedules.
  - Paired quiet hours: `quietHoursStart` and `quietHoursEnd` must both be valid `HH:MM` or both `null` (to disable).
  - Dispatch-time enforcement in `PushNotificationService.deliverNotification`: cancels `PENDING` notifications whose category is disabled; when `pushEnabled=false`, downgrades `BOTH` to `IN_APP` & `SENT` (preserving in-app history) or cancels `PUSH`-only; defers push notifications during local quiet hours by 15 minutes.
  - Mobile `NotificationPreferencesScreen` (`apps/mobile/src/screens/NotificationPreferencesScreen.tsx`) exposes channel, category, quiet-hours, and timezone controls while keeping OS device permissions separate.




