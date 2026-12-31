# HealthJourney 2.0 — Phase 3: Advanced AI Safety & Reliability Audit

**Date:** 2026-12-31  
**Baseline Commit:** `080f962e6c36219f7d5371ae9e42680d83d287bf` (`main`)  
**Scope:** Audit-only assessment of HealthJourney 2.0 (post-Phase 1 and Phase 2). No application code, database schema, or API contracts were modified.

---

## 1. Existing Architecture and Request Lifecycle

End-to-end message flow for `POST /assistant/conversations/:id/messages`:

1. **Mobile Client (`apps/mobile/src/screens/CareCoachScreen.tsx`, `apps/mobile/src/services/api.ts`):**
   - Prevents duplicate submissions via `sendingRef` and generates a deterministic `clientMessageId` preserved across retries (`preparePendingSubmission`).
   - Sends `POST /assistant/conversations/:id/messages` with `Authorization: Bearer <token>` (stored in `expo-secure-store` on iOS/Android, in-memory on web).
2. **API Gateway & Guards (`apps/api/src/assistant/assistant.controller.ts`, `apps/api/src/main.ts`):**
   - Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
   - `ParseUUIDPipe` on `:id`.
   - `JwtAuthGuard` + `UserThrottlerGuard` (`15` req / `60s` on `POST /assistant/conversations/:id/messages`).
3. **Ownership & Idempotency (`apps/api/src/assistant/conversation-chat.service.ts`):**
   - Verifies `(id, userId)` ownership (`404 Not Found` if missing or foreign).
   - Claims `MessageRole.USER` atomically using `@@unique([conversationId, clientMessageId])`; handles concurrent duplicates via `P2002` + `handleIdempotentDuplicate` (`409` if in-flight or prior `FAILED`; replays saved pair if prior `COMPLETED`/`FALLBACK`).
4. **Pre-LLM Deterministic Red-Flag Gate (`apps/api/src/assistant/safety/red-flag.detector.ts`):**
   - Runs `detectRedFlag(content)` **before** retrieval, context building, or LLM calls.
   - If triggered, persists `AssistantOutcome.RED_FLAG` with `sources: []`, `provider: 'safety-gate'`, `model: 'red-flag-detector-v1'`, and returns immediately.
5. **History, Personal Context & Hybrid Retrieval:**
   - Loads up to `12` recent non-`FAILED` messages and `CareContextBuilder.build(userId)` (`Asia/Kolkata`, excludes `email`/`password`/`name` and `Assessment.answers.notes`) in parallel.
   - Calls `KnowledgeRetrievalService.retrieve(content, { recentMessages: history })`:
     - Skips personal-record-only queries (`personal_record_intent`).
     - Enriches short follow-ups (up to 2 turns, `280` chars max).
     - Queries PostgreSQL `pgvector` HNSW index (`vector(512)`) for `ACTIVE` + `isActive: true` chunks and scores via `0.65 * semantic + 0.20 * keyword + 0.15 * titleTopic`.
     - Degrades gracefully to `results: []` on retrieval failure.
6. **Prompt Construction (`apps/api/src/assistant/context/care-prompt.builder.ts`):**
   - Escapes `<` and `>` to `&lt;` / `&gt;` across `<user_context>`, `<reference_sources>`, `<user_message>`, and history turns.
   - Excludes internal `documentId`, `chunkId`, and retrieval scores from the prompt.
7. **LLM Invocation (`AnthropicLlmProvider` / `FakeLlmProvider`):**
   - Calls Anthropic Messages API (`ASSISTANT_ENABLED="true"`) or deterministic `FakeLlmProvider` (`"false"`).
   - On provider failure, classifies sanitized `errorCode` (`timeout`, `rate_limit`, `auth_error`, `empty_response`, `malformed_response`, `provider_error`), marks the user message `FAILED`, and throws `503 ServiceUnavailableException`.
8. **Post-LLM Output Validation & Persistence (`apps/api/src/assistant/safety/output-validator.ts`):**
   - Runs `validateAssistantOutput(trimmedAnswer)` before persisting or returning.
   - If unsafe, substitutes `SAFE_OUTPUT_FALLBACK_MESSAGE`, sets `status: FALLBACK`, `outcome: RED_FLAG`, `sources: []`, and `errorCode: output_safety:<reason>`.
   - Otherwise persists deduplicated `KnowledgeCitation[]` in `Message.sources` (`Json?`).
9. **Mobile Presentation (`apps/mobile/src/components/MessageBubble.tsx`):**
   - Renders `Safety Guidance` badge for `RED_FLAG`, `Safe Fallback` for `FALLBACK`, `Unavailable` for `FAILED`, `Offline Mode` for `fake` provider, `Sources` list, and `WELLNESS_DISCLAIMER`.

---

## 2. Existing Safety Mechanisms & File Locations

| Mechanism | File Location |
| --- | --- |
| Pre-LLM deterministic red-flag gate | `apps/api/src/assistant/safety/red-flag.detector.ts` |
| Post-LLM output safety validator | `apps/api/src/assistant/safety/output-validator.ts` |
| System prompt, XML escaping & budgets | `apps/api/src/assistant/context/care-prompt.builder.ts` |
| PII/notes-free personal context builder | `apps/api/src/assistant/context/care-context.builder.ts` |
| Chat orchestration, idempotency & citations | `apps/api/src/assistant/conversation-chat.service.ts` |
| Legacy `/assistant/ask` service | `apps/api/src/assistant/assistant.service.ts` |
| Hybrid `pgvector` retrieval & intent gate | `apps/api/src/assistant/knowledge/knowledge-retrieval.service.ts` |
| LLM provider error classification & retries | `apps/api/src/assistant/providers/anthropic-llm.provider.ts`, `retry.util.ts` |
| Auth, RBAC & per-user throttling | `apps/api/src/assistant/assistant.controller.ts`, `apps/api/src/assistant/guards/user-throttler.guard.ts` |
| Admin knowledge RBAC & throttling | `apps/api/src/knowledge-management/knowledge-management.controller.ts` |
| Mobile chat & safety UI | `apps/mobile/src/screens/CareCoachScreen.tsx`, `apps/mobile/src/components/MessageBubble.tsx` |

---

## 3. Strengths Worth Preserving

- **Defense-in-depth ordering:** Red-flag gating runs deterministically before retrieval and LLM calls; output validation runs before DB persistence and HTTP return.
- **Strict data isolation:** `(id, userId)` scoping with `404` responses, `CareContextBuilder` excluding `email`/`name`/`Assessment.answers.notes`, and zero `embedding` vectors exposed in APIs.
- **Atomic idempotency:** `@@unique([conversationId, clientMessageId])` prevents duplicate sends under concurrent retries without relying on racy pre-insert checks.
- **Sanitized observability:** Structured JSON logs emit only event, outcome, safety/error codes, latency, and counts—never prompts, health records, or secrets.
- **Offline determinism:** `FakeLlmProvider` + `FakeEmbeddingProvider` allow full end-to-end testing without external API keys.

---

## 4. Prioritized Safety and Reliability Gaps

### Critical
1. **System-Prompt Leak Pattern Mismatch (`output-validator.ts`):**
   - `OUTPUT_SAFETY_RULES` (`prompt_or_secret_leak`, line 26) still checks for `'SAFETY PRIORITY\\s*\\(always applies'` (from legacy `AssistantService`), whereas `CARE_COACH_SYSTEM_PROMPT` (`care-prompt.builder.ts`, lines 13–20) uses `'HealthJourney AI Care Coach'` and `'SAFETY & INSTRUCTION HIERARCHY'`. A verbatim leak of `CARE_COACH_SYSTEM_PROMPT` without XML tags would bypass `prompt_or_secret_leak`.

### High
2. **Single-Turn-Only Red-Flag Detection:**
   - `detectRedFlag(content)` inspects only the current user message. Follow-up turns referencing an earlier crisis, medication-change, or symptom turn (e.g., Turn 1: `"Can I stop my prescribed finasteride?"` → Turn 2: `"What if I skip it tonight?"`) are not caught by the pre-LLM gate.
3. **Regex-Only Input & Output Safety Gaps:**
   - Paraphrased, misspelled, indirect, or non-English (e.g., Hindi/Hinglish) urgent symptoms (`"my chest feels crushed"`, `"can't catch my breath"`, `"take 2mg finasteride"`) and soft-hedged unsafe LLM outputs (`"you likely have alopecia areata"`, `"consider starting minoxidil"`) can bypass current regexes.
4. **Unverified Inline Citations & Grounding Integrity:**
   - `ConversationChatService` persists `KnowledgeCitation[]` from retrieved chunks, but does not verify whether inline `[source.md]` citations in the LLM's generated text actually match retrieved `sources`—allowing the LLM to hallucinate inline `[fake-source.md]` references.

### Medium
5. **No Ambiguous-Symptom Triage / Clarification Tier:**
   - `detectRedFlag` is binary (`triggered: true | false`). Moderate/ambiguous symptoms (e.g., persistent dizziness, mild new rash, unexplained fatigue) lack a structured caution/clarification path encouraging clinician evaluation.
6. **Stale Conversation History vs. Updated Care Plan / Assessment:**
   - `CARE_COACH_SYSTEM_PROMPT` does not explicitly instruct the model that `<user_context>` supersedes older assessment scores or plan details mentioned in prior conversation turns.
7. **Unbounded Cumulative Retry Wall-Clock Time:**
   - `AnthropicLlmProvider` passes `timeout: config.timeoutMs` (per attempt) and `maxRetries` (up to `5`) to `@anthropic-ai/sdk`. Multiple timeouts + backoff can exceed mobile/proxy request timeouts (`30s+`), triggering premature client retries (`409 Conflict` while in-flight).
8. **Legacy `POST /assistant/ask` Divergence:**
   - `AssistantService.ask()` still uses static in-memory `WELLNESS_ARTICLES` instead of `KnowledgeRetrievalService` and `CARE_COACH_SYSTEM_PROMPT`.

### Low
9. **Uniform Mobile Safety Badge (`MessageBubble.tsx`):**
   - All `RED_FLAG` outcomes render the same `Safety Guidance` pill regardless of whether the trigger was an immediate `112`/Tele-MANAS emergency vs. a routine diagnosis/prompt-injection boundary.
10. **In-Memory Throttling & Lack of Clinical Sign-Off:**
    - `@nestjs/throttler` uses in-memory storage (single-instance only); red-flag rules and helpline copy have not yet undergone formal clinical review.

---

## 5. Proposed Technical Improvements

1. **Sync & Harden `output-validator.ts`:** Add `CARE_COACH_SYSTEM_PROMPT` signatures (`HealthJourney AI Care Coach`, `SAFETY & INSTRUCTION HIERARCHY`, `GROUNDING & CITATIONS`) and expanded hedged-diagnosis / indirect-dosage patterns.
2. **Context-Aware Multi-Turn Safety Gate:** Pass recent user turns (or a bounded safety context window) into a multi-turn safety evaluator so follow-ups to medication/symptom/crisis turns cannot bypass pre-LLM gating.
3. **Normalized & Fuzzy/Multilingual Symptom Matching:** Normalize Unicode, leetspeak/spacing obfuscation, and common paraphrases/Hinglish emergency phrases before running `detectRedFlag`.
4. **Post-LLM Citation & Grounding Verifier:** Parse `[...]` citations from generated LLM text, strip or reject any citation not present in the retrieved `sources`, and ensure `sources` is empty when the answer declines or lacks grounding.
5. **Triage Caution Tier (`CLARIFY_OR_CLINICIAN`):** Add a non-blocking or structured caution path for ambiguous symptoms that clearly frames limitations and recommends professional evaluation.
6. **Total Wall-Clock Budget for LLM Calls:** Wrap `AnthropicLlmProvider.generateText` in an overall `AbortSignal`/deadline so total retry time stays within mobile/proxy timeout expectations.
7. **Mobile Urgent vs. Boundary Presentation:** Distinguish immediate emergency/crisis (`self_harm`, `medical_emergency`, `severe_allergic_reaction`, `overdose_or_poisoning`) styling/callouts from routine boundary refusals (`diagnosis_request`, `prompt_injection`) without breaking existing `MessageBubble` contracts.

---

## 6. Proposed Test Strategy

- **Safety Adversarial Suite:** Multi-turn bypasses, obfuscated/misspelled emergency terms, indirect diagnosis/dosage phrasing, non-English/Hinglish crisis phrases, and `CARE_COACH_SYSTEM_PROMPT` leak attempts.
- **Citation Integrity Suite:** Hallucinated inline `[unknown.md]` stripping/blocking, ungrounded claim rejection, and empty-source alignment.
- **Reliability & Timeout Suite:** Cumulative retry deadline enforcement, concurrent `409` vs `503` recovery, and retrieval-failure graceful degradation.
- **Mobile Safety Presentation Tests:** Urgent emergency banner classification vs. boundary refusal classification in `care-coach-helpers`.

---

## 7. Clinical-Review Dependencies

The following items **cannot** be finalized by engineering alone and require review by a qualified healthcare clinician / medical safety reviewer before production clinical use:
- Completeness and clinical appropriateness of emergency symptom categories and triage thresholds.
- Exact wording of `CRISIS_HELPLINE_MESSAGE`, `EMERGENCY_MESSAGE`, `ALLERGIC_REACTION_MESSAGE`, and `OVERDOSE_MESSAGE`.
- Boundary policy for hair-loss / scalp-care OTC vs. prescription topics and pregnancy/lactation guidance.
- Regional helpline accuracy (India `112` / Tele-MANAS `14416` / `findahelpline.com`).

---

## 8. Proposed Nine-Milestone Phase 3 Implementation Roadmap

1. **Milestone 1 — Architecture & Safety Audit** *(Completed — this document)*
2. **Milestone 2 — Prompt Leak, Hedged-Advice & Output Validator Hardening**
3. **Milestone 3 — Multi-Turn & Normalized Pre-LLM Red-Flag / Triage Engine**
4. **Milestone 4 — Citation Grounding & Hallucination Verification**
5. **Milestone 5 — LLM Wall-Clock Budget, Timeout & Fallback Reliability**
6. **Milestone 6 — Legacy `/assistant/ask` Alignment & Context Precedence Rules**
7. **Milestone 7 — Mobile Urgent-Warning & Service-Failure UX Enhancements**
8. **Milestone 8 — Adversarial Red-Team Testing, Security & Regression Verification**
9. **Milestone 9 — Clinical Review Checklist, Documentation & Phase 3 Handover**

---

## 9. Risks and Dependencies

- **False-Positive Risk:** Overly broad regexes can block legitimate wellness questions; every new rule requires paired negative/safe test cases.
- **Latency Budget:** Additional pre/post checks must remain deterministic and sub-millisecond so they do not degrade mobile chat responsiveness.
- **External Provider Variance:** Live Anthropic/Voyage behavior cannot be fully validated until live API keys are tested in a staging environment.
- **Clinical Governance:** Software safety gates reduce risk but do not replace formal medical/clinical policy approval.
