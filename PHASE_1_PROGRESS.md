# HealthJourney 2.0 — Phase 1 Progress Tracker

**Phase 1 Goal:** Upgrade HealthJourney 1.0's single-turn assistant into a persistent, context-aware, safe **AI Care Coach 2.0**.

---

## Milestone Checklist

- [x] **Milestone 1 — Existing System Audit** *(Completed)*
- [x] **Milestone 2 — Database Foundation** *(Completed)*
- [x] **Milestone 3 — Conversation Backend APIs** *(Completed)*
- [x] **Milestone 4 — Secure Personal Health Context Builder** *(Completed)*
- [x] **Milestone 5 — AI Conversation Engine** *(Completed)*
- [x] **Milestone 6 — AI Safety and Reliability** *(Completed)*
- [x] **Milestone 7 — Mobile Chat UI** *(Completed)*
- [x] **Milestone 8 — Complete Testing & Hardening** *(Completed)*
- [x] **Milestone 9 — Documentation and Release** *(Completed)*

---

## Approved Architecture Decisions

1. **API Route Prefix:** `/assistant/conversations` (preserving existing `POST /assistant/ask`).
2. **Ownership / Enumeration Defense:** Return `404 Not Found` when a conversation does not exist or does not belong to the authenticated user (never accept `userId` from request bodies).
3. **Conversation Deletion:** Hard delete with database `ON DELETE CASCADE` for dependent messages.
4. **Offline Mode (`ASSISTANT_ENABLED=false`):** Implement deterministic local Care Coach responses grounded in real, authenticated HealthJourney context.
5. **Mobile Testing:** Use Node 24's built-in `node:test` runner for dependency-free mobile helper and API client unit tests (no Expo SDK conflict).

---

## Milestone Log

### Milestone 1 — Existing System Audit (COMPLETED)
- Full audit of repo, schema, migrations, assistant, domain modules, CI/CD, and mobile app.

### Milestone 2 — Database Foundation (COMPLETED)
- Added `Conversation`, `Message`, `User.conversations`, and enums via migration `20261230132911_add_assistant_conversations`. Verified constraints & cascades on PostgreSQL 16 (`healthjourney_dev`), `20/20` unit (`84/84`), `1/1` E2E (`2/2`).

### Milestone 3 — Conversation Backend APIs (COMPLETED)
- Implemented `POST/GET/GET:id/PATCH:id/DELETE:id` under `/assistant/conversations` with JWT, throttling, `ParseUUIDPipe`, and `404` ownership isolation. Verified `22/22` unit (`95/95`), `2/2` E2E (`4/4`).

### Milestone 4 — Secure Personal Health Context Builder (COMPLETED)
- Implemented `CareContextBuilder` reusing `RoutinesService`, `AnalyticsService`, and `date.util.ts` (`Asia/Kolkata`), omitting PII and `Assessment.answers`. Verified `23/23` unit (`103/103`), `2/2` E2E (`4/4`).

### Milestone 5 — AI Conversation Engine (COMPLETED)
- Extended `LlmProvider`, `AnthropicLlmProvider`, and contextual `FakeLlmProvider`; created `care-prompt.builder.ts`, `SendMessageDto`, and `ConversationChatService` with DB-enforced idempotency (`reply:<clientMessageId>`). Verified `25/25` unit (`115/115`), `3/3` E2E (`5/5`).

### Milestone 6 — AI Safety and Reliability (COMPLETED)
- Expanded `red-flag.detector.ts` (emergencies/112, allergic reactions, overdose, diagnosis, stop-medication, prompt injection); created `output-validator.ts`; hardened system prompt and `AnthropicLlmProvider` (`LlmProviderException`, bounded retries, malformed guard). Verified `26/26` unit (`172/172`), `3/3` E2E (`5/5`).

### Milestone 7 — Mobile Chat UI (COMPLETED)
- Implemented `MessageBubble`, `ConversationHistoryView`, upgraded `CareCoachScreen` with persistent multi-turn chat, pagination, idempotent retries, `401` logout wiring in `App.tsx`, and added `node:test` mobile tests. Verified `typecheck`, `9/9` mobile tests, Web/Android/iOS `expo export`, and API regression suite.

### Milestone 8 — Complete Testing & Hardening (COMPLETED)
- **Bugs discovered and fixed (initial pass + post-`e4d9b01` hardening pass):**
  1. `CareCoachScreen.tsx`: Replaced impure `setConversations(...)` inside `setMessages` state updater and stale `conversations` closure with ref-backed pure state updates (`messagesRef`, `conversationsRef`).
  2. `CareCoachScreen.tsx`: Added `activeRequestIdRef` / `activeConvIdRef` guards across `openConversation`, `loadEarlierMessages`, `startNewConversation`, and `handleDeleteConversation` to prevent stale out-of-order responses when switching conversations rapidly.
  3. `CareCoachScreen.tsx`: Guarded `sendMessage` with `activeConvIdRef.current === conv.id` so switching conversations mid-send updates only the history preview instead of overwriting the newly opened chat.
  4. `CareCoachScreen.tsx`: Recalculated `messagesMeta.totalPages` (`Math.max(1, Math.ceil(total / limit))`) when sending messages across a 50-message page boundary.
  5. `ConversationHistoryView.tsx`: Added `savingRename` guard and disabled Cancel/Save buttons with spinner to prevent duplicate rename submissions.
  6. `conversation-chat.service.ts`: Replaced raw auto-titling on `RED_FLAG` inputs with neutral safe titles (`"Support resources"`, `"Urgent safety guidance"`, `"Care Coach conversation"`, `"Safety guidance"`) so crisis or injection text is never stored in conversation list titles.
  7. `conversation-chat.service.ts`: Handled Prisma `P2025`/`P2003` errors across red-flag, success, and failure persistence transactions so deleting a conversation mid-flight returns `404 Not Found` instead of an unhandled `500`.
- **Security & privacy audit:** Confirmed zero `console.*` calls in `apps/api/src/assistant/` and `apps/mobile/src/`; verified every `logger.*` call emits only sanitized event metadata with no tokens, API keys, passwords, emails, message text, or health context. Confirmed ownership enforcement (`404`) and strict Prisma `select` projections across all conversation endpoints. Verified XML delimiter escaping and system-prompt isolation. Verified explicit priority ordering where `self_harm`, `medical_emergency`, `severe_allergic_reaction`, `overdose_or_poisoning`, and `pregnancy_or_medication` always supersede `prompt_injection`.
- **Performance & reliability findings:** Message history queries are bounded to `MAX_HISTORY_MESSAGES = 12` using the `(conversationId, createdAt)` index; conversation list queries use `(userId, updatedAt)` pagination; `CareContextBuilder` runs all 4 section fetches in parallel with bounded sizes; mobile fetches jump directly to the latest page on multi-page conversations (2 requests only when `totalPages > 1`) and use `AbortController` 20s timeouts. No unnecessary DB rewrites needed.
- **Tests added:**
  - `apps/api/src/assistant/providers/providers.spec.ts`: Direct `AnthropicLlmProvider` tests (multi-turn messages + real usage tokens, malformed/empty responses, timeout, rate limit, auth error, secret-free `503` message).
  - `apps/api/src/assistant/guards/user-throttler.guard.spec.ts`: Per-user rate-limit tracking key tests (`userId` → `ip` → `'anonymous'`).
  - `apps/api/src/assistant/conversation-chat.service.spec.ts`: Neutral `RED_FLAG` auto-title tests, idempotent replay of `FALLBACK` safety-blocked reply, and mid-flight delete `P2025` → `404` test.
  - `apps/api/src/assistant/safety/red-flag.detector.spec.ts`: Explicit priority assertions proving crisis/emergency/allergy/overdose/medication supersede `prompt_injection`.
  - `apps/api/test/conversations.e2e-spec.ts`: Pagination beyond last page (`page=99`) boundary check.
  - `apps/api/test/conversation-chat.e2e-spec.ts`: Empty/missing health context E2E test confirming non-fabricated responses and zero cross-user leakage from User A.
  - `apps/mobile/tests/care-coach.test.mjs`: Blank-title `createConversation`, `401/404/409/429/503` status propagation, long `FALLBACK`/`RED_FLAG` preview truncation, and earlier-page chronological merge tests.
- **Actual verification results (Node `v24.24.0`, fresh run):**
  - `prisma validate`: **Passed**.
  - `pnpm --filter api lint`: **0 warnings, 0 errors**.
  - `pnpm --filter api build`: **Passed**.
  - `pnpm --filter api test`: **27/27 suites, 190/190 tests passed**.
  - `pnpm --filter api test:e2e`: **3/3 suites, 6/6 tests passed**.
  - `pnpm --filter mobile typecheck`: **Passed**.
  - `node --test apps/mobile/tests/care-coach.test.mjs`: **2/2 suites, 11/11 tests passed**.
  - `pnpm --filter mobile exec expo export --platform all`: **Passed** — Web (`526KB`, 235 modules), iOS (`1.6MB`, 611 modules), Android (`1.6MB`, 609 modules).
  - `git diff --check`: **Passed**.
- **Remaining limitations:**
  - Deterministic regex safety detection cannot catch every novel paraphrase or non-English phrasing; prompt hierarchy and post-LLM output validation provide defense-in-depth.
  - React Native component-level rendering tests (e.g., RNTL) are not installed; pure logic and API client methods are tested via `node:test`.
  - No physical device or interactive simulator testing was performed in this headless environment (bundles verified via `expo export --platform all`).
  - Live Anthropic API calls were not executed (no API key configured; verified via mocked `AnthropicLlmProvider` unit tests and offline `FakeLlmProvider` E2E tests).
  - `CareCoachScreen` opens multi-page conversations by fetching page 1 then the final page (2 sequential GETs); acceptable for MVP, could be optimized in a future phase with a `cursor`/`latest` query param if needed.

### Milestone 9 — Documentation and Release (COMPLETED)
- **Deliverables completed:**
  - `README.md`: Updated to HealthJourney 2.0 (overview, problem statement, 1.0 + 2.0 features, stack, repo layout, setup, env vars, DB/seed, commands, security, screenshot placeholders, limitations, future improvements, license status).
  - `docs/ARCHITECTURE.md`: Added 8 Mermaid diagrams (system, module architecture, database ERD, auth flow, AI Care Coach flow, `CareContextBuilder`, safety pipeline, conversation persistence & idempotency).
  - `docs/API_DOCUMENTATION.md`: Documented every implemented endpoint across App, Auth, Users, Brands, Assessments, Care Plans, Routines, Analytics, and Assistant (`/assistant/conversations/*` + legacy `/assistant/ask`) verified against actual controllers and DTOs.
  - `docs/DEPLOYMENT.md`: Documented Render backend, Vercel admin, Expo mobile setup/exports, Prisma migrations, env vars, and GitHub Actions CI.
  - `docs/PRODUCTION_READINESS.md`: Honest readiness matrix (`Verified` / `Needs attention` / `Not tested`) across 16 areas.
- **Final technical verification (Node `v24.24.0`):**
  - `prisma validate`: **Passed**.
  - `pnpm --filter api lint`: **0 warnings, 0 errors** (101 files).
  - `pnpm --filter api build`: **Passed**.
  - `pnpm --filter api test`: **27/27 suites, 190/190 tests passed**.
  - `pnpm --filter api test:e2e`: **3/3 suites, 6/6 tests passed**.
  - `pnpm --filter admin lint`: **0 warnings, 0 errors** (9 files).
  - `pnpm --filter admin build`: **Passed** (`tsc -b && vite build`, 82 modules).
  - `pnpm --filter mobile typecheck`: **Passed**.
  - `node --test apps/mobile/tests/care-coach.test.mjs`: **2/2 suites, 11/11 tests passed**.
  - `pnpm --filter mobile exec expo export --platform all`: **Passed** — Web (`526KB`, 235 modules), Android (`1.6MB`, 609 modules), iOS (`1.6MB`, 611 modules).
  - `git diff --check`: **Passed**.
- **Final release status:** Phase 1 (AI Care Coach 2.0) code, tests, and documentation are complete and verified offline/CI-ready. Live cloud deployment, live Anthropic API calls, and physical-device testing were intentionally not executed in this environment and are documented in `docs/PRODUCTION_READINESS.md`.

---

## Known Issues / Notes

- `apps/api/.env.example` lists `ASSISTANT_LLM_MODEL="claude-haiku-5-5"` — verify against the active Anthropic account before enabling live LLM calls.
- `apps/api/src/common/config/env.validation.ts` mentions a database `vector(512)` column, though no `pgvector` column currently exists in Prisma (article vectors are cached in memory).
- `@nestjs/throttler` uses in-memory storage (sufficient for single-instance; document Redis store option for multi-instance production).
- Node `v24.9+` is required locally to run Jest unit/E2E tests against `@nestjs/*@12` ESM packages (matches CI's Node 24).
- Running `node --test` on `apps/mobile/src/services/*.ts` prints a harmless `MODULE_TYPELESS_PACKAGE_JSON` warning (`apps/mobile/package.json` intentionally left unchanged for Expo/Metro compatibility).
