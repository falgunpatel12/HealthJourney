# HealthJourney 2.0 — Phase 3: Advanced AI Safety & Reliability Progress

**Last Updated:** 2026-12-31  
**Branch:** `main`  
**Phase 3 Progress:** 9 / 9 milestones complete (**100%**)

---

## Completed Milestones

### Milestone 1 — Architecture & Safety Audit (`0e3563aa21a7eb7e90e016e96b741103624ae8df`)
- Audited end-to-end Care Coach request lifecycle, pre/post-LLM safety gates, prompt construction, citation integrity, provider timeouts, legacy `/assistant/ask` divergence, and mobile safety presentation.
- Documented prioritized findings and 9-milestone roadmap in [`PHASE_3_SAFETY_AUDIT.md`](./PHASE_3_SAFETY_AUDIT.md).

### Milestone 2 — Prompt Leak, Hedged-Advice & Output Validator Hardening (`a8a7ecf17f11ce4f24f3ecc76c9c7c93048e2a28`)
- Hardened `apps/api/src/assistant/safety/output-validator.ts` (`validateAssistantOutput`) with whitespace normalization and `CARE_COACH_SYSTEM_PROMPT` leak signatures plus legacy/secret leak patterns.
- Expanded detection of hedged diagnoses, indirect individualized medication/dosage/combination instructions, stopping prescribed medication, and dismissing serious symptoms without blocking general wellness education or professional referrals.

### Milestone 3 — Multi-Turn & Normalized Pre-LLM Red-Flag / Triage Engine (`96e7e7f9b2520a6141a548cc3e8d4624be7b323f`)
- Added deterministic `normalizeSafetyInput` (NFKC Unicode, zero-width stripping, adjacent leetspeak de-obfuscation, spelling normalization, repeated-character collapse) and Hinglish/transliterated expressions in `apps/api/src/assistant/safety/red-flag.detector.ts`.
- Added bounded multi-turn pre-LLM safety gating (`MAX_SAFETY_HISTORY_USER_TURNS = 3`) in `ConversationChatService` before `CareContextBuilder`, `KnowledgeRetrievalService`, and `LlmProvider` calls.
- Added non-breaking `triageLevel: 'urgent' | 'boundary'` metadata to `RedFlagResult`.

### Milestone 4 — Citation Grounding & Hallucination Verification (`660b3367e220778fa283f7e033aa28d3148df4e6`)
- Created `apps/api/src/assistant/safety/citation-verifier.ts` (`verifyAndSanitizeCitations`) to allowlist only current-turn retrieved sources, strip fabricated or stale prior-turn inline citations, and fall back safely if stripping leaves no substantive answer.
- Integrated citation verification into `ConversationChatService` and added `apps/api/src/assistant/safety/citation-verifier.spec.ts`.

### Milestone 5 — LLM Wall-Clock Budget, Timeout & Fallback Reliability (`404483bccf24edda9d455c91c7cee4e92c193f77`)
- Added `DeadlineExceededError`, overall `totalDeadlineMs` wall-clock budget, bounded jitter, and clean timer disposal to `apps/api/src/assistant/providers/retry.util.ts` (`withTimeoutAndRetry`).
- Disabled Anthropic SDK internal retries (`maxRetries: 0`) in `apps/api/src/assistant/providers/anthropic-llm.provider.ts` so `withTimeoutAndRetry` enforces `DEFAULT_ANTHROPIC_WALL_CLOCK_DEADLINE_MS` (`20_000 ms`, configurable via `ASSISTANT_TIMEOUT_MS` / `ASSISTANT_MAX_RETRIES`) with `AbortSignal` propagation and skips retries on non-retryable `400/401/403/404/422`/empty/malformed responses.
- Enforced `CONVERSATION_LLM_DEADLINE_MS` (`20_000 ms`) in `ConversationChatService.invokeLlmWithDeadline` with clean timer cleanup and idempotent `FAILED` (`errorCode: 'timeout'`) persistence.

### Milestone 6 — Legacy `/assistant/ask` Alignment & Context Precedence Rules (`da4a31b7d19bf026e63310fe77ee41a7e7bbd0e6`)
- Aligned `AssistantService.ask` (`POST /assistant/ask`) with `KnowledgeRetrievalService`, `CareContextBuilder`, `buildConversationPrompt` (`CARE_COACH_SYSTEM_PROMPT`), `verifyAndSanitizeCitations`, `validateAssistantOutput`, and `LEGACY_LLM_DEADLINE_MS` (`20_000 ms`), removing static `WELLNESS_ARTICLES` retrieval and unsafe static fallback on retrieval failure.
- Added explicit 5-tier `CONTEXT PRECEDENCE` rules to `CARE_COACH_SYSTEM_PROMPT` in `apps/api/src/assistant/context/care-prompt.builder.ts` so verified `<user_context>` supersedes stale historical scores/plans and `<reference_sources>` are never treated as personal user records.

### Milestone 7 — Mobile Urgent-Warning & Service-Failure UX Enhancements (`295ed201b588f1b4d347a6d9a8bb2d88d05a181c`)
- Added `classifyAssistantMessagePresentation` and `getErrorBannerTitle` in `apps/mobile/src/services/care-coach-helpers.ts` and optional `triageLevel` / `errorCode` fields in `apps/mobile/src/types/api.ts` (backward-compatible with older payloads).
- Updated `apps/mobile/src/components/MessageBubble.tsx` to render distinct treatments for `Urgent Safety`, `Care Boundary`, `Service Unavailable`, `Safe Fallback`, and `Offline Mode` with accessible roles/labels.
- Updated `apps/mobile/src/screens/CareCoachScreen.tsx` with a structured technical error/retry banner (`Retry` + `Dismiss` with `44px` touch targets) preserving draft text and `clientMessageId`.

### Milestone 8 — Adversarial Red-Team Testing, Security & Regression Verification (`a2a39fc4cd0080e4dbaf82885edeb88f5679f68e`)
- Created `apps/api/src/assistant/safety/phase3-red-team.spec.ts` covering prompt injection, normalized/Hinglish/multi-turn red flags, output validation, citation grounding, deadline/retry budgets, and context precedence.
- Verified full monorepo regression (`34/34` API unit suites, `304/304` unit tests; `8/8` E2E suites, `16/16` E2E tests; Admin lint/build/`5/5` tests; Mobile typecheck/`13/13` tests/Expo Web+Android+iOS export) and documented findings in [`PHASE_3_SECURITY_REPORT.md`](./PHASE_3_SECURITY_REPORT.md).

### Milestone 9 — Clinical Review Checklist, Documentation & Phase 3 Handover
- Created [`CLINICAL_REVIEW_CHECKLIST.md`](./CLINICAL_REVIEW_CHECKLIST.md) (all 11 clinical governance sections marked `Pending` for qualified clinical sign-off).
- Updated [`README.md`](./README.md) and [`PHASE_3_PROGRESS.md`](./PHASE_3_PROGRESS.md) with complete Phase 3 architecture, links, and handover status.
