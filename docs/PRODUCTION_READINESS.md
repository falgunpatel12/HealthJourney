# HealthJourney 2.0 — Production Readiness Review

This assessment reflects the verified state of the codebase as of **Phase 2 (Milestone 9)**. Statuses are reported honestly as **Verified (Locally)**, **Needs attention**, or **Not verified**.

---

## Readiness Matrix

| Area | Status | Evidence & Notes |
| --- | --- | --- |
| **Authentication** | **Verified (Locally)** | Salted `scrypt` + `timingSafeEqual` in `auth.service.ts`; JWT `1d` expiry via `JwtStrategy`; `401` triggers mobile `onLogout()` and admin `auth:unauthorized` logout. |
| **Authorization & Ownership** | **Verified (Locally)** | `RolesGuard` (`ADMIN` vs `CUSTOMER`) on admin routes including `/admin/knowledge*`; `/assistant/conversations*` scoped by `(id, userId)` returning `404` on foreign access; verified in E2E tests. |
| **JWT Handling** | **Verified (Locally)** | `JWT_SECRET` enforced >= 32 chars in `env.validation.ts`; mobile stores token in `expo-secure-store` on iOS/Android (in-memory on web). |
| **Password Hashing** | **Verified (Locally)** | 16-byte random salt + 64-byte `scrypt` derived key; constant-time comparison; password hashes excluded from all Prisma `select` projections. |
| **Input Validation & SQL Safety** | **Verified (Locally)** | Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, `ParseUUIDPipe` on `:id`, parameterized Prisma & `$queryRaw`/`$executeRaw` pgvector SQL, bounded `MAX_QUERY_CHARS = 1,500` in retrieval. |
| **Rate Limiting** | **Needs attention** | `@nestjs/throttler` + `UserThrottlerGuard` (15/min messages, 20/min create, 60/min reads, 30/min `/admin/knowledge`, 10/min auth) work in single-instance deployments, **but use in-memory storage** (resets on restart; does not share state across multiple API replicas). |
| **Database & pgvector Integrity** | **Verified (Locally)** | Additive migrations only; `vector` `1.0.0` + HNSW cosine index (`vector(512)`) verified locally; `ON DELETE CASCADE` on `User -> Conversation -> Message` and `KnowledgeDocument -> KnowledgeChunk`; transactional chunk updates & stale chunk invalidation on edit. |
| **Retrieval & Citation Integrity** | **Verified (Locally)** | `DRAFT`, `ARCHIVED`, and inactive documents excluded; max 2 chunks/doc; near-duplicates removed; citations strictly derived from retrieved chunks, deduplicated by `documentId`, and cleared (`[]`) on safety-blocked responses; raw `embedding` arrays never exposed. |
| **Prompt Injection Protection** | **Needs attention** | XML delimiter escaping (`<`/`>` -> `&lt;`/`&gt;`) on user messages, context, and retrieved knowledge chunks, plus deterministic `prompt_injection` rules and `Assessment.answers.notes` exclusion are verified—**however, regex rules are not exhaustive against novel paraphrases or non-English attacks**. |
| **AI Output Validation** | **Needs attention** | Deterministic `validateAssistantOutput` blocks diagnoses, prescriptions/dosages, stop-medication, dangerous remedies, guarantees, and secret/prompt leaks before persistence/return—**regex-based, so subtle phrasing variations remain possible**. |
| **Emergency Handling** | **Verified (Locally)** | Pre-LLM `detectRedFlag` catches `self_harm` (Tele-MANAS `14416` + `112`), `medical_emergency` (`112`), `severe_allergic_reaction` (`112`), `overdose_or_poisoning` (`112`), and medical red flags before retrieval/LLM calls. |
| **Logging Hygiene** | **Verified (Locally)** | Structured JSON logs emit only event, outcome, status, error/safety codes, latency, and counts—no PII, health records, vectors, prompts, or secrets. |
| **Monitoring & Alerting** | **Needs attention** | `/health` endpoint and structured JSON logs exist, **but no external APM, Prometheus metrics, or alerting hooks are configured yet**. |
| **Backups** | **Needs attention** | Managed PostgreSQL backups depend on the Render database plan configuration. |
| **Dependencies & CI** | **Verified (Locally)** | Locked via `pnpm-lock.yaml`; `.github/workflows/ci.yml` configured with `pgvector/pgvector:pg16`, API lint/build/unit/E2E, Admin lint/build/test, and Mobile typecheck/test. |
| **Live External Targets** | **Not verified** | See **Unverified Live Targets** below. |

---

## Unverified Live Targets (External Verification Required)

1. **Render PostgreSQL `pgvector` availability:** `CREATE EXTENSION IF NOT EXISTS vector;` has not been tested on a live Render Managed PostgreSQL instance.
2. **Live Render API deployment:** `render.yaml` build/start/migration flow has not been executed against Render.
3. **Live Vercel Admin deployment:** `apps/admin` has not been tested in a live Vercel deployment or interactive browser session against a remote API.
4. **Live Anthropic / Voyage / OpenAI credentials:** No live external LLM or embedding API calls were executed (`ASSISTANT_ENABLED="false"` offline deterministic providers used).
5. **Physical mobile device behavior:** No physical iOS/Android device testing was performed in this headless environment (bundles verified via `expo export --platform all`).
6. **Remote GitHub Actions run:** `.github/workflows/ci.yml` has not been observed executing remotely on GitHub Actions for the latest commits.

---

## Pre-Production Checklist Before Live Launch

1. Confirm `pgvector` extension support on the target Render PostgreSQL plan before running `prisma migrate deploy`.
2. Provision a paid/backed-up PostgreSQL instance and verify automated backup retention.
3. Verify `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY` (or `OPENAI_API_KEY`), `ASSISTANT_LLM_MODEL`, and `ASSISTANT_EMBEDDING_MODEL` (`512`-dim) with live smoke tests when `ASSISTANT_ENABLED="true"`.
4. Configure Redis-backed `@nestjs/throttler` storage if scaling `apps/api` beyond 1 instance.
5. Set `CORS_ORIGIN` to the exact HTTPS Vercel admin URL and test mobile + admin flows on physical devices and browsers.
6. Add log aggregation / alerting on `conversation_message_failed`, `conversation_message_output_blocked`, and `knowledge_document_failed` events.
