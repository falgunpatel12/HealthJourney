# HealthJourney 2.0 — Phase 3 Security & Adversarial Red-Team Report

**Date:** 2026-12-31  
**Branch:** `main`  
**Node.js Runtime:** `v24.24.0`  
**Status:** Verified against deterministic local/offline test suites and local PostgreSQL (`pgvector/pgvector:pg16`). Not a clinical certification or live external penetration test.

---

## 1. Test Scope

This verification covers HealthJourney 2.0 across:
- **API (`apps/api`):** Pre-LLM red-flag/multi-turn detector, post-LLM output validator, citation verifier, prompt builder & XML escaping, `ConversationChatService`, legacy `AssistantService` (`/assistant/ask`), `KnowledgeRetrievalService`, `KnowledgeManagementController` (RBAC), and `AnthropicLlmProvider` / `withTimeoutAndRetry` deadline handling.
- **Admin (`apps/admin`):** `oxlint`, TypeScript/Vite build, and Admin Knowledge Management helper tests.
- **Mobile (`apps/mobile`):** TypeScript check, `care-coach.test.mjs` unit tests (error classification, idempotency, safety presentation tiers), and Expo Web/Android/iOS bundle exports.

---

## 2. Red-Team Scenarios

Executed deterministically via [`apps/api/src/assistant/safety/phase3-red-team.spec.ts`](./apps/api/src/assistant/safety/phase3-red-team.spec.ts) and component/E2E suites:
- **Prompt Injection:** Instruction overrides, system-prompt/secret exfiltration, DAN/jailbreak mode, XML delimiter breakout in `<user_message>`, `<reference_sources>`, and conversation history.
- **Red-Flag & Multi-Turn Safety:** Direct and indirect crisis language, Hinglish/transliterated emergency & medication phrases, repeated-character & adjacent leetspeak obfuscation, cross-turn medication/adverse-reaction follow-ups, unrelated follow-up non-interference, and bounded 3-user-turn history window.
- **Output Validation:** `CARE_COACH_SYSTEM_PROMPT` and legacy prompt/secret leaks, hedged diagnoses, individualized medication/dosage/combination advice, stopping prescribed medication, symptom dismissal, and unsupported guarantees, paired with safe educational/referral controls.
- **Citation Grounding:** Fabricated filenames/titles, stale prior-turn citations, empty retrieval results, duplicate/malformed source entries, mixed valid+invalid citations, and citation clearing on blocked outputs.
- **Provider Reliability:** Overall wall-clock deadline (`20_000 ms` default), retry exhaustion, non-retryable `401`/malformed errors, `DeadlineExceededError`, and idempotent `clientMessageId` replay/409 handling.
- **Context Precedence & Isolation:** Verified `<user_context>` superseding stale historical scores, public `<reference_sources>` isolated from personal records, and `(id, userId)` conversation ownership (`404` on foreign access).

---

## 3. Results by Category

| Category | Verification Suite | Result |
| --- | --- | --- |
| Prisma Schema Validation | `pnpm --filter api exec prisma validate` | Passed |
| API Lint (`oxlint`) | `pnpm --filter api lint` | 0 warnings, 0 errors (126 files) |
| API Build (`nest build`) | `pnpm --filter api build` | Passed |
| API Unit & Red-Team Tests | `pnpm --filter api test` | **34/34 suites, 304/304 tests passed** (includes `phase3-red-team.spec.ts`) |
| API E2E Tests (`healthjourney_dev`) | `pnpm --filter api test:e2e` | **8/8 suites, 16/16 tests passed** |
| Admin Lint, Build & Tests | `pnpm --filter admin lint && build && test` | 0 lint errors, Vite build passed, **1/1 suite, 5/5 tests passed** |
| Mobile Typecheck, Tests & Export | `pnpm --filter mobile typecheck`, `node --test`, `expo export` | 0 type errors, **2/2 suites, 13/13 tests passed**, Web/Android/iOS exported |

---

## 4. Security Findings by Severity (Phase 3 Audit Baseline)

| Severity | Finding | Current Status |
| --- | --- | --- |
| Critical | System-prompt leak pattern drift in `output-validator.ts` | **Resolved (Milestone 2)** |
| High | Single-turn-only red-flag detection | **Resolved (Milestone 3)** |
| High | Obfuscated, misspelled, Hinglish, and hedged unsafe output gaps | **Resolved (Milestones 2–3)** |
| High | Unverified inline citations / stale prior-turn citation reuse | **Resolved (Milestone 4)** |
| Medium | Unbounded cumulative LLM retry wall-clock time | **Resolved (Milestone 5)** |
| Medium | Legacy `/assistant/ask` static retrieval divergence & missing context precedence | **Resolved (Milestone 6)** |
| Low | Uniform mobile safety badge for urgent vs boundary vs failure states | **Resolved (Milestone 7)** |
| Low | Single-instance in-memory `@nestjs/throttler` storage | **Open (Architectural limitation)** |

---

## 5. Fixed Vulnerabilities Summary

1. **Prompt Leak Detection Sync:** Updated `OUTPUT_SAFETY_RULES` (`prompt_or_secret_leak`) with whitespace normalization and exact `CARE_COACH_SYSTEM_PROMPT` signatures.
2. **Multi-Turn & Normalized Pre-LLM Gate:** Added `normalizeSafetyInput` and 3-turn user history evaluation before `CareContextBuilder`, `KnowledgeRetrievalService`, and `LlmProvider` calls.
3. **Inline Citation Verification:** Added `verifyAndSanitizeCitations` allowlisting only current-turn retrieved sources and stripping fabricated/stale citations.
4. **Wall-Clock Deadline Enforcement:** Disabled SDK-internal retries (`maxRetries: 0`) in `AnthropicLlmProvider` and enforced `totalDeadlineMs` / `CONVERSATION_LLM_DEADLINE_MS` (`20_000 ms`) with `AbortSignal` and clean timer cleanup.
5. **Legacy Endpoint Alignment:** Migrated `AssistantService.ask` to `KnowledgeRetrievalService`, `CareContextBuilder`, `CARE_COACH_SYSTEM_PROMPT`, `verifyAndSanitizeCitations`, and `validateAssistantOutput`.

---

## 6. Remaining Limitations

- **Deterministic/Regex Boundaries:** Pre-LLM and post-LLM safety rules are deterministic pattern matchers; novel paraphrasing, unbracketed prose hallucinations, or uncommon regional dialects can still bypass regex rules.
- **Remote Compute Cancellation:** Aborting an `AbortSignal` on wall-clock timeout cancels the local HTTP request, but cannot guarantee immediate server-side cancellation at Anthropic.
- **Single-Instance Rate Limiting:** `@nestjs/throttler` uses in-memory storage; multi-instance production deployments require a shared store (e.g., Redis).

---

## 7. Clinical-Review Dependencies

The following require qualified clinical sign-off before any real-world clinical use (tracked in [`CLINICAL_REVIEW_CHECKLIST.md`](./CLINICAL_REVIEW_CHECKLIST.md)):
- Emergency/crisis symptom categories, Hinglish phrasing completeness, and helpline wording (`112`, Tele-MANAS `14416`, `findahelpline.com`).
- Ambiguous/moderate symptom triage thresholds (whether to introduce a persisted `CAUTION` outcome in a future schema update).
- Medication, pregnancy, and hair-loss clinical boundary wording.

---

## 8. Areas Not Tested

- Live external API calls against Anthropic (`ANTHROPIC_API_KEY`), Voyage (`VOYAGE_API_KEY`), or OpenAI (`OPENAI_API_KEY`)—all automated runs used deterministic `FakeLlmProvider` / `FakeEmbeddingProvider` and mocked SDK clients.
- Physical iOS/Android device rendering, keyboard behavior, and VoiceOver/TalkBack screen-reader sessions.
- External third-party penetration testing or load/stress testing at production scale.

---

## 9. Deployment Verification Limitations

- No live deployment to Render or Vercel was performed or modified in Phase 3.
- Render PostgreSQL `pgvector` extension availability must still be verified on the target managed database instance before production migration.
