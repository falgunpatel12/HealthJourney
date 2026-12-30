# HealthJourney 2.0 — API Documentation

Base URL (local): `http://localhost:3000`  
Interactive Swagger UI: `http://localhost:3000/docs`

All request bodies are validated globally with `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`. Unknown fields (such as a client-supplied `userId` on user-owned endpoints) return `400 Bad Request`.

Protected routes require `Authorization: Bearer <accessToken>` (JWT expires in `1d`). Missing or invalid tokens return `401 Unauthorized`.

---

## 1. Health & Root (`AppController`)

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Returns `"Hello World!"` (`200`). |
| `GET` | `/health` | Public | Returns `{ status: 'ok', timestamp }` (`200`). Used by Render health checks. |

---

## 2. Authentication (`AuthController`)

Controller-level rate limit: **10 requests / 60s** (`ThrottlerGuard`).

### `POST /auth/register`
Register a `CUSTOMER` account.
- **Body (`RegisterDto`):**
  - `name` (`string`, trimmed, 1–100 chars)
  - `email` (`string`, trimmed, lowercased, valid email, max 255)
  - `password` (`string`, 8–128 chars)
- **Responses:**
  - `201`: `{ message: "Registration successful", user: { id, name, email, role } }`
  - `400`: Validation error
  - `409`: `"Email is already registered"`
  - `429`: Rate limit exceeded

### `POST /auth/login`
Authenticate and receive a JWT access token.
- **Body (`LoginDto`):** `{ email, password }`
- **Responses:**
  - `201`: `{ message: "Login successful", accessToken }`
  - `401`: `"Invalid email or password"`
  - `429`: Rate limit exceeded

---

## 3. Users (`UsersController`) — Admin Only

Requires `JwtAuthGuard` + `RolesGuard` (`ADMIN`). Non-admin users receive `403 Forbidden`.

### `GET /users`
Paginated customer list (`role = CUSTOMER` only).
- **Query (`ListCustomersQueryDto`):** `page` (int >= 1, default 1), `limit` (int 1–100, default 20), `search` (optional string, max 100, case-insensitive name/email).
- **Response (`200`):** `{ data: [{ id, name, email, role, createdAt }], meta: { total, page, limit, totalPages } }`

### `GET /users/:id`
Retrieve customer profile with assessments, care plans, routine tasks, and completions.
- **Params:** `id` (UUID via `ParseUUIDPipe`)
- **Responses:** `200` Customer object | `400` Invalid UUID | `404` Customer not found

---

## 4. Brands (`BrandsController`)

### `POST /brands` *(Admin Only)*
Create a healthcare brand.
- **Body (`CreateBrandDto`):** `name` (1–100), `slug` (lowercase `[a-z0-9-]+`, 1–100), `description?` (max 500)
- **Responses:** `201` Created brand | `403` Forbidden | `409` Duplicate slug

### `GET /brands` *(Public)*
List all active brands (`isActive = true`).

---

## 5. Assessments (`AssessmentsController`)

Requires `JwtAuthGuard`.

### `POST /assessments`
Submit a lifestyle & hair-fall assessment for the signed-in user. Computes deterministic `0–100` score, severity, root causes, recommended plan template, and cached AI/template explanation.
- **Body (`CreateAssessmentDto`):**
  - `brandId` (UUID)
  - `answers`:
    - `sleepHours` (number `0..24`)
    - `stressLevel` (`'low' | 'moderate' | 'high'`)
    - `hairFallStage` (`'mild' | 'moderate' | 'severe'`)
    - `dietQuality` (`'balanced' | 'irregular' | 'poor'`)
    - `scalpCondition?` (`'normal' | 'dry' | 'oily' | 'dandruff'`)
    - `notes?` (string, max 500)
- **Responses:** `201` Assessment record | `400` Validation error | `404` Active brand not found

### `GET /assessments`
List assessments owned by `req.user.userId` (descending by `createdAt`).

### `GET /assessments/:id`
Get a specific assessment (`ParseUUIDPipe`). Returns `403` if owned by another user, `404` if missing.

---

## 6. Care Plans (`CarePlansController`)

Requires `JwtAuthGuard`.

### `POST /care-plans` *(Admin Only)*
Assign a care plan (with optional initial routine tasks) atomically in one Prisma transaction.
- **Body (`CreateCarePlanDto`):**
  - `userId` (UUID of a `CUSTOMER` user)
  - `brandId` (UUID of an active brand)
  - `title` (1–150), `description?` (max 1000), `durationDays?` (1–365, default 30)
  - `tasks?` (up to 30 `CreateCarePlanTaskDto`: `title`, `description?`, `dayNumber`, `endDay?`, `recurrence?`, `timeOfDay?`)
- **Responses:** `201` Created care plan with `brand` and `routineTasks` | `400` Invalid day bounds | `403` Non-admin or non-customer target | `404` Customer or brand not found

### `GET /care-plans`
List care plans owned by `req.user.userId` (runs overdue expiry sweep first).

### `GET /care-plans/:id`
Get a specific care plan with `routineTasks`. Returns `403` if owned by another user, `404` if missing.

### `PATCH /care-plans/:id` *(Admin Only)*
Update `title`, `description`, `durationDays`, or `status` (`ACTIVE | COMPLETED | PAUSED`). Validates that shortening `durationDays` does not conflict with active tasks.

### `DELETE /care-plans/:id` *(Admin Only)*
Delete a care plan, its routine tasks, and completions inside a transaction. Returns `{ deleted: true, id }`.

---

## 7. Routines (`RoutinesController`)

Requires `JwtAuthGuard`. All date/recurrence logic uses `Asia/Kolkata` calendar keys.

### `POST /routines` *(Admin Only)*
Add a routine task to an `ACTIVE` care plan (`CreateRoutineDto`).

### `GET /routines`
Get today's scheduled active routine tasks (and today's completion state) for `req.user.userId`.

### `PATCH /routines/:id/complete`
Idempotently mark a task due today as completed for `req.user.userId`.
- **Responses:** `200` `RoutineCompletion` record | `400` Plan inactive/expired or task not due today | `403` Task belongs to another customer | `404` Active task not found

### `PATCH /routines/:id` *(Admin Only)*
Update task fields or `isActive` (`UpdateRoutineDto`).

### `DELETE /routines/:id` *(Admin Only)*
Soft-delete a routine task (`isActive = false`) to preserve historical adherence. Returns `{ deleted: true, id }`.

---

## 8. Analytics (`AnalyticsController`)

Requires `JwtAuthGuard`.

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/analytics/adherence` | Customer JWT | Today's `{ totalTasks, completedTasks, pendingTasks, adherenceRate }`. |
| `GET` | `/analytics/weekly-adherence` | Customer JWT | Last 7 days breakdown (`period: "LAST_7_DAYS"`, `today`, `dailyProgress[]`). |
| `GET` | `/analytics/admin-dashboard` | Admin JWT | Platform counts (`totalCustomers`, `activeCarePlans`, `submittedAssessments`, `activeRoutineTasks`, `routineCompletionRate`). |

---

## 9. AI Care Coach (`AssistantController`)

All routes require `JwtAuthGuard` and per-user rate limiting via `UserThrottlerGuard`.  
All conversation `:id` routes validate UUID format (`ParseUUIDPipe`) and return **`404 Not Found`** if the conversation does not exist or belongs to a different user.

### `POST /assistant/conversations`
Create a new conversation for the authenticated user.
- **Throttle:** 20 requests / 60s
- **Body (`CreateConversationDto`):** `{ title?: string }` (trimmed, 1–120 chars; defaults to `"New conversation"`).
- **Response (`201`):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "title": "New conversation",
  "createdAt": "2026-12-30T10:00:00.000Z",
  "updatedAt": "2026-12-30T10:00:00.000Z"
}
```
- **Errors:** `400` invalid/blank/overlong title or unknown fields | `401` unauthorized | `429` rate limit

### `GET /assistant/conversations`
List conversations owned by the authenticated user, sorted by `updatedAt DESC, id DESC`.
- **Throttle:** 60 requests / 60s
- **Query (`ListConversationsQueryDto`):** `page` (int >= 1, default 1), `limit` (int 1–100, default 20).
- **Response (`200`):**
```json
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "title": "Evening Sleep & Habits",
      "createdAt": "2026-12-30T09:50:00.000Z",
      "updatedAt": "2026-12-30T10:05:00.000Z",
      "messageCount": 4,
      "lastMessage": {
        "id": "...",
        "role": "ASSISTANT",
        "preview": "Consistent sleep of 7 to 8 hours per night supports daily recovery…",
        "status": "COMPLETED",
        "createdAt": "2026-12-30T10:05:00.000Z"
      }
    }
  ],
  "meta": { "total": 1, "page": 1, "limit": 20, "totalPages": 1 }
}
```

### `GET /assistant/conversations/:id`
Retrieve conversation metadata and paginated messages in chronological order (`createdAt ASC, id ASC`).
- **Throttle:** 60 requests / 60s
- **Query (`ListMessagesQueryDto`):** `page` (int >= 1, default 1), `limit` (int 1–100, default 50).
- **Response (`200`):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "title": "Evening Sleep & Habits",
  "createdAt": "2026-12-30T09:50:00.000Z",
  "updatedAt": "2026-12-30T10:05:00.000Z",
  "messages": {
    "data": [
      {
        "id": "...",
        "conversationId": "550e8400-e29b-41d4-a716-446655440000",
        "role": "USER",
        "content": "What should I focus on today?",
        "status": "COMPLETED",
        "outcome": null,
        "sources": null,
        "disclaimer": null,
        "createdAt": "2026-12-30T10:04:00.000Z"
      }
    ],
    "meta": { "total": 2, "page": 1, "limit": 50, "totalPages": 1 }
  }
}
```
- **Errors:** `400` invalid UUID/pagination | `401` unauthorized | `404` not found / not owned

### `PATCH /assistant/conversations/:id`
Rename a conversation owned by the authenticated user.
- **Throttle:** 30 requests / 60s
- **Body (`RenameConversationDto`):** `{ title: string }` (required, trimmed, 1–120 chars).
- **Response (`200`):** `{ id, title, createdAt, updatedAt }`
- **Errors:** `400` validation error | `401` unauthorized | `404` not found / not owned

### `DELETE /assistant/conversations/:id`
Hard-delete a conversation owned by the authenticated user (cascades dependent messages in PostgreSQL).
- **Throttle:** 30 requests / 60s
- **Response (`200`):** `{ "deleted": true, "id": "..." }`
- **Errors:** `400` invalid UUID | `401` unauthorized | `404` not found / not owned

### `POST /assistant/conversations/:id/messages`
Send a message, run deterministic safety gates, load recent history + `CareContextBuilder` + optional knowledge articles, generate an AI Care Coach response, validate output, and persist both messages.
- **Throttle:** 15 requests / 60s
- **Body (`SendMessageDto`):**
  - `content` (`string`, trimmed, 1–2000 chars)
  - `clientMessageId?` (`string`, trimmed, 1–100 chars, `/^[a-zA-Z0-9._-]+$/`)
- **Response (`201`):**
```json
{
  "conversation": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "What should I focus on today?",
    "createdAt": "2026-12-30T09:50:00.000Z",
    "updatedAt": "2026-12-30T10:05:00.000Z"
  },
  "userMessage": {
    "id": "...",
    "conversationId": "550e8400-e29b-41d4-a716-446655440000",
    "role": "USER",
    "content": "What should I focus on today?",
    "status": "COMPLETED",
    "clientMessageId": "m-abc-123",
    "createdAt": "2026-12-30T10:05:00.000Z"
  },
  "assistantMessage": {
    "id": "...",
    "conversationId": "550e8400-e29b-41d4-a716-446655440000",
    "role": "ASSISTANT",
    "content": "Today's priority focus...",
    "status": "COMPLETED",
    "outcome": "ANSWERED",
    "sources": [
      {
        "documentId": "50208d72-d97e-4384-9a5e-971191524c3e",
        "chunkId": "a1b2c3d4-...",
        "title": "How Consistent Sleep Supports Daily Recovery",
        "source": "sleep-and-recovery.md",
        "topic": "sleep",
        "excerpt": "Consistent sleep of 7 to 8 hours per night..."
      }
    ],
    "disclaimer": "General wellness information only — not medical advice, diagnosis, or treatment. Consult a qualified healthcare professional for medical concerns.",
    "provider": "fake",
    "model": "fake-llm-v1",
    "inputTokens": null,
    "outputTokens": null,
    "latencyMs": 4,
    "createdAt": "2026-12-30T10:05:00.000Z"
  },
  "replayed": false
}
```
*(Note: `sources` is `[]` for personal-record-only queries, `RED_FLAG` / safety-blocked replies, or when no knowledge chunks meet the relevance threshold.)*
- **Errors:**
  - `400`: Invalid UUID, blank/overlong `content`, or invalid `clientMessageId`
  - `401`: Missing or invalid JWT
  - `404`: Conversation not found, not owned, or deleted mid-flight
  - `409`: Concurrent duplicate `clientMessageId` in flight, or prior attempt with that key `FAILED`
  - `429`: Per-user rate limit exceeded (`15/min`)
  - `503`: External LLM provider unavailable/timeout/empty/malformed (paired `FAILED` messages persisted with sanitized `errorCode`)

### `POST /assistant/ask` *(Legacy Single-Turn Endpoint)*
Preserved for backward compatibility.
- **Throttle:** 15 requests / 60s
- **Body (`AskAssistantDto`):** `{ question: string }` (trimmed, 3–500 chars)
- **Response (`201`):** `{ answer, sources, disclaimer, outcome }`

---

## 7. Admin Knowledge Management (`/admin/knowledge`)

All endpoints require `Authorization: Bearer <token>` (`JwtAuthGuard`) **and** `ADMIN` role (`RolesGuard`). Unauthenticated requests return `401`; non-admin authenticated users receive `403`. Raw `embedding` vectors are never returned in API responses.

### `POST /admin/knowledge`
Create a knowledge document. New documents default to `status: "DRAFT"` and `isActive: false`; `createdBy` is derived from `req.user.userId`.
- **Body (`CreateKnowledgeDocumentDto`):**
  - `title`: string (1–200 chars)
  - `slug`: unique lowercase slug (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, 2–120 chars)
  - `content`: string (1–50,000 chars)
  - `source`: string (1–200 chars)
  - `topic`: string (1–80 chars, normalized lowercase)
  - `sourceType` *(optional)*: `"MARKDOWN" | "TEXT" | "GUIDE"` (default `"MARKDOWN"`)
  - `metadata` *(optional)*: JSON object
- **Responses:** `201` with document summary (`chunkCount: 0`); `400` invalid input; `409` duplicate slug.

### `GET /admin/knowledge`
List knowledge documents ordered by `updatedAt DESC`.
- **Query (`ListKnowledgeQueryDto`):** `page` (min `1`, default `1`), `limit` (`1..50`, default `20`), `search` (title/slug substring), `status`, `sourceType`, `topic`, `isActive` (`true | false`).
- **Response (`200`):** `{ items: [...], pagination: { page, limit, total, totalPages } }`.

### `GET /admin/knowledge/:id`
Retrieve document details and ordered chunk metadata (without `embedding` vectors).
- **Responses:** `200` document + `chunks` + `chunkCount`; `404` if not found.

### `PATCH /admin/knowledge/:id`
Update document fields (`title`, `slug`, `content`, `source`, `topic`, `sourceType`, `metadata`).
- **Chunk invalidation:** If `title` or `content` changes (`contentHash` differs), all existing `KnowledgeChunk` rows for the document are deleted atomically in a transaction (`chunksInvalidated: true`) so stale chunks cannot be retrieved.
- **Responses:** `200` updated summary; `400` empty body/invalid input; `404` not found; `409` duplicate slug.

### `PATCH /admin/knowledge/:id/status`
Update document lifecycle state (`status` and `isActive`).
- **Permitted transitions:** `DRAFT -> DRAFT | ACTIVE | ARCHIVED`, `ACTIVE -> ACTIVE | DRAFT | ARCHIVED`, `ARCHIVED -> ARCHIVED | DRAFT`. Setting `isActive: true` on `DRAFT` or `ARCHIVED` is rejected (`400`).
- **Responses:** `200` updated summary; `400` invalid transition; `404` not found.

### `DELETE /admin/knowledge/:id`
Delete a knowledge document and cascade-delete its `KnowledgeChunk` rows.
- **Responses:** `200` `{ deleted: true, id }`; `404` not found.

### `POST /admin/knowledge/:id/ingest` & `POST /admin/knowledge/:id/reindex`
Trigger `KnowledgeIngestionService` for an `ACTIVE` (`isActive: true`) document. `POST /admin/knowledge/:id/ingest` accepts `{ forceReindex?: boolean }` (default `false`); `POST /admin/knowledge/:id/reindex` forces full re-embedding (`forceReindex: true`).
- **Responses:** `200` ingestion summary (`INDEXED` or `UNCHANGED`); `400` if document is `DRAFT`, `ARCHIVED`, or inactive; `404` not found; `503` if embedding provider fails (existing valid chunks preserved).
