# HealthJourney 2.0 — Phase 3: Advanced AI Safety & Reliability Progress

**Last Updated:** 2026-12-31  
**Branch:** `main`  
**Phase 3 Progress:** 6 / 9 milestones complete (**66.7%**)

---

## Completed Milestones

### Milestone 1 — Architecture & Safety Audit (`0e3563aa21a7eb7e90e016e96b741103624ae8df`)
- Audited end-to-end Care Coach request lifecycle, pre/post-LLM safety gates, prompt construction, citation integrity, provider timeouts, legacy `/assistant/ask` divergence, and mobile safety presentation.
- Documented prioritized findings and 9-milestone roadmap in [`PHASE_3_SAFETY_AUDIT.md`](./PHASE_3_SAFETY_AUDIT.md).

### Milestone 2 — Prompt Leak, Hedged-Advice & Output Validator Hardening (`a8a7ecf17f11ce4f24f3ecc76c9c7c93048e2a28`)
- Hardened `apps/api/src/assistant/safety/output-validator.ts` to normalize whitespace and detect `CARE_COACH_SYSTEM_PROMPT` signatures (`HealthJourney AI Care Coach`, `SAFETY & INSTRUCTION HIERARCHY`, `GROUNDING & CITATIONS`) plus legacy/secret leak patterns.
- Expanded detection of hedged diagnoses, indirect individualized medication/dosage/combination instructions, stopping prescribed medication, and dismissing serious symptoms without blocking general wellness education or professional referrals.

### Milestone 3 — Multi-Turn & Normalized Pre-LLM Red-Flag / Triage Engine (`96e7e7f9b2520a6141a548cc3e8d4624be7b323f`)
- Added deterministic `normalizeSafetyInput` (NFKC Unicode, zero-width stripping, adjacent leetspeak de-obfuscation, spelling normalization, repeated-character collapse) and Hinglish/transliterated expressions in `apps/api/src/assistant/safety/red-flag.detector.ts`.
- Added bounded multi-turn pre-LLM safety gating (`MAX_SAFETY_HISTORY_USER_TURNS = 3`) in `ConversationChatService` before `CareContextBuilder`, `KnowledgeRetrievalService`, and `LlmProvider` calls.
- Added non-breaking `triageLevel: 'urgent' | 'boundary'` metadata to `RedFlagResult`.

### Milestone 4 — Citation Grounding & Hallucination Verification (`660b3367e220778fa283f7e033aa28d3148df4e6`)
- Created `apps/api/src/assistant/safety/citation-verifier.ts` (`verifyAndSanitizeCitations`) to allowlist only current-turn retrieved sources, strip fabricated or stale prior-turn inline citations, and fall back safely if stripping leaves no substantive answer.
- Integrated citation verification into `ConversationChatService` and added `citation-verifier.spec.ts`.

### Milestone 5 — LLM Wall-Clock Budget, Timeout & Fallback Reliability (`404483bccf24edda9d455c91c7cee4e92c193f77`)
- Added `DeadlineExceededError`, overall `totalDeadlineMs` wall-clock budget, bounded jitter, and clean timer disposal to `apps/api/src/assistant/providers/retry.util.ts`.
- Disabled Anthropic SDK internal retries (`maxRetries: 0`) in `AnthropicLlmProvider` so `withTimeoutAndRetry` enforces `DEFAULT_ANTHROPIC_WALL_CLOCK_DEADLINE_MS` (`20_000 ms`) with `AbortSignal` propagation and skips retries on non-retryable `400/401/403/404/422`/empty/malformed responses.
- Enforced `CONVERSATION_LLM_DEADLINE_MS` (`20_000 ms`) in `ConversationChatService.invokeLlmWithDeadline` with clean timer cleanup and idempotent `FAILED` (`errorCode: 'timeout'`) persistence.

### Milestone 6 — Legacy `/assistant/ask` Alignment & Context Precedence Rules
- Aligned `AssistantService.ask` (`POST /assistant/ask`) with `KnowledgeRetrievalService`, `CareContextBuilder`, `buildConversationPrompt` (`CARE_COACH_SYSTEM_PROMPT`), `verifyAndSanitizeCitations`, `validateAssistantOutput`, and `LEGACY_LLM_DEADLINE_MS` (`20_000 ms`), removing static `WELLNESS_ARTICLES` retrieval and unsafe static fallback on retrieval failure.
- Added explicit 5-tier `CONTEXT PRECEDENCE` rules to `CARE_COACH_SYSTEM_PROMPT` in `apps/api/src/assistant/context/care-prompt.builder.ts` so verified `<user_context>` supersedes stale historical scores/plans and `<reference_sources>` are never treated as personal user records.

---

## Remaining Phase 3 Milestones
- **Milestone 7:** Mobile Urgent-Warning & Service-Failure UX Enhancements
- **Milestone 8:** Adversarial Red-Team Testing, Security & Regression Verification
- **Milestone 9:** Clinical Review Checklist, Documentation & Phase 3 Handover
