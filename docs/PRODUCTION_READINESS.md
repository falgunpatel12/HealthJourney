# HealthJourney 2.0 — Production Readiness Review

This assessment reflects the verified state of the codebase as of Phase 1 (Milestone 9). Statuses are reported honestly as **Verified**, **Needs attention**, or **Not tested**.

---

## Readiness Matrix

| Area | Status | Evidence & Notes |
| --- | --- | --- |
| **Authentication** | **Verified** | Salted `scrypt` + `timingSafeEqual` in `auth.service.ts`; JWT `1d` expiry via `JwtStrategy`; `401` triggers mobile `onLogout()`. |
| **Authorization & Ownership** | **Verified** | `RolesGuard` (`ADMIN` vs `CUSTOMER`) on admin routes; all `/assistant/conversations*` queries scoped by `(id, userId)` returning `404` on foreign access; verified in E2E tests. |
| **JWT Handling** | **Verified** | `JWT_SECRET` enforced >= 32 chars in `env.validation.ts`; mobile stores token in `expo-secure-store` on iOS/Android (in-memory on web). |
| **Password Hashing** | **Verified** | 16-byte random salt + 64-byte `scrypt` derived key; constant-time comparison; password hashes excluded from all Prisma `select` projections. |
| **Input Validation** | **Verified** | Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, `ParseUUIDPipe` on `:id`, bounded string/pagination DTOs, strict `clientMessageId` regex. |
| **Rate Limiting** | **Needs attention** | `@nestjs/throttler` + `UserThrottlerGuard` (15/min messages, 20/min create, 60/min reads, 10/min auth) work in single-instance deployments, **but use in-memory storage** (resets on restart; does not share state across multiple API replicas). |
| **Database Security & Integrity** | **Verified** | Parameterized Prisma queries; additive migrations only; `ON DELETE CASCADE` on `User -> Conversation -> Message`; `@@unique([conversationId, clientMessageId])` enforces idempotency under concurrency. |
| **Prompt Injection Protection** | **Needs attention** | XML delimiter escaping (`<`/`>` -> `&lt;`/`&gt;`), untrusted data isolation outside `systemPrompt`, deterministic `prompt_injection` input rules, and `Assessment.answers.notes` exclusion are verified—**however, regex rules are not exhaustive against novel paraphrases or non-English attacks**. |
| **AI Output Validation** | **Needs attention** | Deterministic `validateAssistantOutput` blocks diagnoses, prescriptions/dosages, stop-medication, dangerous advice, guarantees, and secret/prompt leaks before persistence/return—**regex-based, so subtle phrasing variations remain possible**. |
| **Emergency Handling** | **Verified** | Pre-LLM `detectRedFlag` catches `self_harm` (Tele-MANAS `14416` + `112`), `medical_emergency` (`112`), `severe_allergic_reaction` (`112`), `overdose_or_poisoning` (`112`), and medical red flags, taking priority over `prompt_injection`. |
| **Logging Hygiene** | **Verified** | Zero `console.*` calls in `apps/api/src/assistant/` and `apps/mobile/src/`; structured logs emit only event, outcome, status, error/safety codes, latency, and counts—no PII, health data, prompts, or secrets. |
| **Monitoring & Alerting** | **Needs attention** | `/health` endpoint and structured JSON logs exist, **but no external APM, Prometheus metrics, or alerting hooks (e.g., fallback spike alerts) are configured yet**. |
| **Backups** | **Needs attention** | Managed PostgreSQL backups depend on the Render database plan configuration (free tier plans typically have limited/no automated point-in-time backups). |
| **Dependencies** | **Verified** | Locked via `pnpm-lock.yaml`; zero unnecessary dependencies added in Phase 1; `oxlint`, `nest build`, `tsc`, and `expo export` pass cleanly. |
| **Production Configuration** | **Needs attention** | `render.yaml`, `vercel.json`, and `env.validation.ts` (`https://` CORS check) are configured—**however, `ASSISTANT_LLM_MODEL="claude-haiku-5-5"` in `.env.example` should be verified against your active Anthropic account, and no live production deployment was executed**. |
| **Live Anthropic & Device Testing** | **Not tested** | **No live Anthropic API calls** were executed (no API key configured; tested via mocked `AnthropicLlmProvider` and offline `FakeLlmProvider`). **No physical iOS/Android device testing** was performed in this headless environment (bundles verified via `expo export --platform all`). |

---

## Pre-Production Checklist Before Live Launch

1. Provision a paid/backed-up PostgreSQL instance and verify automated backup retention.
2. Verify `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY` (or `OPENAI_API_KEY`), and `ASSISTANT_LLM_MODEL` with live smoke tests when `ASSISTANT_ENABLED=true`.
3. Configure Redis-backed `@nestjs/throttler` storage if scaling `apps/api` beyond 1 instance.
4. Set `CORS_ORIGIN` to the exact HTTPS Vercel admin URL and test mobile flows on physical iOS/Android devices.
5. Add log aggregation / alerting on `conversation_message_failed` and `conversation_message_output_blocked` events.
