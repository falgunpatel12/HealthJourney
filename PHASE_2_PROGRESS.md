# HealthJourney 2.0 — Phase 2 Progress Tracker

**Phase 2 Goal:** Upgrade the static wellness articles into a persistent, `pgvector`-backed Knowledge Base with chunking/ingestion, hybrid retrieval, Admin Knowledge Management APIs & UI, and richer source citations.

---

## Milestone Checklist

- [x] **Milestone 1 — Architecture Audit** *(Completed)*
- [x] **Milestone 2 — Knowledge Base Database Foundation (pgvector)** *(Completed)*
- [x] **Milestone 3 — Chunking & Ingestion Pipeline** *(Completed)*
- [x] **Milestone 4 — Hybrid Vector Retrieval & Ranking** *(Completed)*
- [x] **Milestone 5 — Admin Knowledge Management APIs** *(Completed)*
- [x] **Milestone 6 — AI Care Coach & Citation Integration** *(Completed)*
- [x] **Milestone 7 — Admin Dashboard Knowledge Management UI** *(Completed)*
- [x] **Milestone 8 — Testing, Security & Performance Verification** *(Completed)*
- [x] **Milestone 9 — Documentation & Release** *(Completed)*

---

## Approved Phase 2 Architecture Decisions

1. **Vector Storage:** **Option B (`pgvector`)** using `pgvector/pgvector:pg16` (`vector(512)` + HNSW cosine index).
2. **Admin Knowledge Management UI:** Included in Phase 2, scheduled in a later milestone after backend CRUD/reindex APIs are ready.

---

## Milestone Log

### Milestone 1 — Architecture Audit (COMPLETED)
- Audited existing static `WELLNESS_ARTICLES`, embedding providers (`VoyageEmbeddingProvider`, `OpenAiEmbeddingProvider`, `FakeEmbeddingProvider`), retrieval flow, `ConversationChatService` integration, citation format, and `postgres:16-alpine` `pgvector` availability.
- No files modified during Milestone 1.

### Milestone 2 — Knowledge Base Database Foundation (COMPLETED)
- **PostgreSQL & pgvector setup:**
  - Added `docker-compose.yml` using `pgvector/pgvector:pg16`.
  - Updated `.github/workflows/ci.yml` Postgres service image to `pgvector/pgvector:pg16`.
  - Verified `vector` extension (`1.0.0`) enabled in local Docker PostgreSQL 16 (`healthjourney_dev`).
- **Prisma schema & migration:**
  - Added enums `KnowledgeSourceType` (`MARKDOWN`, `TEXT`, `GUIDE`) and `KnowledgeStatus` (`DRAFT`, `ACTIVE`, `ARCHIVED`).
  - Added `KnowledgeDocument` (`slug` unique, `isActive/status`, `topic`, `updatedAt` indexes, `contentHash`, `metadata`, `createdBy`) and `KnowledgeChunk` (`documentId + chunkIndex` unique, `onDelete: Cascade`, `embedding Unsupported("vector(512)")?`, `embeddingModel`, `embeddingDim`).
  - Created and applied additive migration `20261230183214_add_pgvector_knowledge_base` (`CREATE EXTENSION IF NOT EXISTS vector`, tables, constraints, and `KnowledgeChunk_embedding_hnsw_idx` HNSW cosine index).
- **Environment validation:**
  - Updated `apps/api/src/common/config/env.validation.ts` to enforce `ASSISTANT_EMBEDDING_DIM === 512` unconditionally (both online and offline) to match `KnowledgeChunk.embedding vector(512)`.
- **Idempotent wellness article sync:**
  - Created `apps/api/src/assistant/knowledge/wellness-knowledge-sync.ts` (`computeContentHash`, `syncCuratedWellnessArticles`) and wired it into `apps/api/prisma/seed.ts`.
  - Syncs all 8 `WELLNESS_ARTICLES` using stable slugs and SHA-256 hashes without generating embeddings or touching unrelated documents.
- **Admin UI & APIs:** Intentionally deferred to later Phase 2 milestones.
- **Render compatibility note:** `render.yaml` uses Render Managed PostgreSQL (`healthjourney-db`). Before deploying Phase 2 to Render, verify that your Render PostgreSQL instance/plan supports `CREATE EXTENSION IF NOT EXISTS vector` (not yet verified on a live Render database).

### Milestone 3 — Chunking & Ingestion Pipeline (COMPLETED)
- **Deterministic chunking (`ChunkingService`):**
  - Created `apps/api/src/assistant/knowledge/chunking.service.ts` with `CHUNKING_CONFIG` (`MIN_CHARS=500`, `MAX_CHARS=800`, `OVERLAP_CHARS=100`, `CHARS_PER_TOKEN_ESTIMATE=4`).
  - Splits by Markdown headings (`#`–`######`), paragraphs, and sentences with word-safe overlap, preserving `heading`, removing empty chunks, and computing SHA-256 `contentHash` and character-heuristic `tokenEstimate`.
- **Idempotent ingestion & pgvector persistence (`KnowledgeIngestionService`):**
  - Created `apps/api/src/assistant/knowledge/knowledge-ingestion.service.ts` (`ingestDocument`, `ingestActiveDocuments`).
  - Checks `isActive && status === ACTIVE`, compares document and per-chunk SHA-256 hashes + `embeddingModel` + `embeddingDim === 512`, and skips unchanged documents or reuses unchanged chunks.
  - Batches embeddings (`16–32` chunks, default `24`) via `EMBEDDING_PROVIDER`, validating length (`512`) and finite numbers (`!NaN`, `!Infinity`) before persistence.
  - Persists chunks and `vector(512)` embeddings atomically in `prisma.$transaction` via parameterized `$executeRaw` upserts (`ON CONFLICT ("documentId", "chunkIndex") DO UPDATE`) and cleans up obsolete trailing chunks; preserves prior valid indexes on provider failure and coalesces concurrent in-flight requests per document.
- **Seed integration:**
  - Updated `apps/api/prisma/seed.ts` to run `KnowledgeIngestionService.ingestActiveDocuments()` after `syncCuratedWellnessArticles(prisma)` (using `FakeEmbeddingProvider(512)` when `ASSISTANT_ENABLED=false`).
- **Verification (Node `v24.24.0`):**
  - API lint (`0 warnings, 0 errors`), API build, API unit tests (`30/30` suites, `208/208` tests), API E2E tests (`5/5` suites, `10/10` tests), double `db:seed` idempotency, Admin lint & build, Mobile typecheck & tests (`2/2` suites, `11/11` tests), and Expo exports (Web/iOS/Android) all passed.

### Milestone 4 — Hybrid Vector Retrieval & Ranking (COMPLETED)
- **Hybrid retrieval service (`KnowledgeRetrievalService`):**
  - Created `apps/api/src/assistant/knowledge/knowledge-retrieval.service.ts` and exported it from `AssistantModule`.
  - Queries PostgreSQL `KnowledgeChunk` via parameterized `$queryRaw` cosine distance (`<=>`) against the HNSW index (`CANDIDATE_POOL_LIMIT = 24`), filtering strictly to `d."isActive" = true AND d."status" = 'ACTIVE' AND c."embedding" IS NOT NULL`.
  - Validates query embeddings (`512` finite numbers) before querying and fails safely with `ServiceUnavailableException` without exposing internal errors or returning stale/unrelated fallback articles.
- **Hybrid scoring, diversity & deduplication:**
  - `finalScore = 0.65 * semanticScore + 0.20 * keywordScore + 0.15 * titleTopicScore` (normalized to `[0, 1]`), filtered by `DEFAULT_RELEVANCE_THRESHOLD = 0.22` with deterministic tie-breaking (`finalScore DESC, semanticScore DESC, slug ASC, chunkIndex ASC`).
  - Caps at `MAX_CHUNKS_PER_DOCUMENT = 2`, `DEFAULT_RESULT_LIMIT = 4`, and removes exact-hash and near-duplicate chunks (`Jaccard >= 0.85`).
- **Intent & follow-up enrichment:**
  - Skips personal-record-only queries (e.g., `"Show my progress."`, `"What is my care plan?"`) without blocking general wellness questions containing `"my"` or `"I"`.
  - Enriches short follow-ups with up to 2 bounded recent turns (`MAX_FOLLOWUP_CONTEXT_CHARS = 280`), excluding personal-record turns.
- **Verification (Node `v24.24.0`):**
  - `prisma validate`, API lint (`0 warnings, 0 errors`), API build, API unit tests (`31/31` suites, `217/217` tests), API E2E tests (`6/6` suites, `13/13` tests), Admin lint & build, Mobile typecheck & tests (`2/2` suites, `11/11` tests), and Expo exports (Web/iOS/Android) all passed.

### Milestone 5 — Admin Knowledge Management APIs (COMPLETED)
- **Module & endpoints (`KnowledgeManagementModule`):**
  - Created `apps/api/src/knowledge-management/knowledge-management.module.ts`, `knowledge-management.controller.ts`, `knowledge-management.service.ts`, and validated DTOs (`CreateKnowledgeDocumentDto`, `UpdateKnowledgeDocumentDto`, `UpdateKnowledgeStatusDto`, `ListKnowledgeQueryDto`, `IngestKnowledgeDto`); registered in `AppModule`.
  - Implemented `/admin/knowledge` endpoints: `POST /admin/knowledge`, `GET /admin/knowledge`, `GET /admin/knowledge/:id`, `PATCH /admin/knowledge/:id`, `PATCH /admin/knowledge/:id/status`, `DELETE /admin/knowledge/:id`, `POST /admin/knowledge/:id/ingest`, and `POST /admin/knowledge/:id/reindex`.
- **Security, validation & stale-chunk safety:**
  - Protected all endpoints with `JwtAuthGuard` + `RolesGuard` + `@Roles('ADMIN')` (`401` unauthenticated, `403` non-admin); derives `createdBy` from `req.user.userId`; strict Prisma `select` never exposes `embedding` vectors.
  - Defaults new documents to `DRAFT` (`isActive: false`); enforces `409 Conflict` on duplicate slugs; validates status transitions; deletes stale `KnowledgeChunk` rows atomically in `$transaction` when title/content changes; delegates ingestion to `KnowledgeIngestionService`.
- **Verification (Node `v24.24.0`):**
  - `prisma validate`, API lint (`0 warnings, 0 errors`), API build, API unit tests (`32/32` suites, `223/223` tests), API E2E tests (`7/7` suites, `15/15` tests), Admin lint & build, Mobile typecheck & tests (`2/2` suites, `11/11` tests), and Expo exports (Web/iOS/Android) all passed.

### Milestone 6 — AI Care Coach & Citation Integration (COMPLETED)
- **Care Coach retrieval integration (`ConversationChatService`):**
  - Replaced static `retrieveWellnessArticles` calls in `ConversationChatService` with `KnowledgeRetrievalService.retrieve(content, { recentMessages: history })`.
  - Respects personal-record intent skipping, follow-up query enrichment, and degrades gracefully to `sources: []` if the embedding/retrieval service is temporarily unavailable.
- **Structured prompt & safety (`care-prompt.builder.ts`):**
  - Updated `formatReferenceSources` and `CARE_COACH_SYSTEM_PROMPT` to format `RetrievedKnowledgeChunk` items inside XML-escaped `<reference_sources>` blocks without exposing internal database IDs or retrieval scores to the LLM or end user.
- **Citation persistence & mobile compatibility:**
  - Persists deduplicated structured citations (`{ documentId, chunkId, title, source, topic, excerpt }`) in `Message.sources` (`Json?`, no schema migration required) for `COMPLETED` non-blocked replies, and clears `sources: []` on `RED_FLAG` or post-LLM safety blocks.
  - Extended mobile `ConversationSource` type and `MessageBubble` React key (`chunkId ?? documentId ?? fallback`) while preserving existing UI rendering.
- **Verification (Node `v24.24.0`):**
  - `prisma validate`, API lint (`0 warnings, 0 errors`), API build, API unit tests (`32/32` suites, `225/225` tests), API E2E tests (`8/8` suites, `16/16` tests), Admin lint & build, Mobile typecheck & tests (`2/2` suites, `11/11` tests), and Expo exports (Web/iOS/Android) all passed.

### Milestone 7 — Admin Dashboard Knowledge Management UI (COMPLETED)
- **Dashboard & Navigation:**
  - Added `Knowledge Base` navigation item in `apps/admin/src/App.tsx` and `BookKnowledgeIcon` in `apps/admin/src/components/Icons.tsx`.
  - Built `apps/admin/src/components/KnowledgeManagement.tsx` with real-data overview cards (Total, Active, Draft, Archived, Indexed Chunks when <= 50 docs), search by title/slug, status/sourceType/topic/active filters, pagination, and toast notifications.
- **CRUD, Lifecycle & Ingestion Controls:**
  - Built `apps/admin/src/components/KnowledgeModals.tsx` (`DocumentFormModal`, `DocumentDetailModal`, `ConfirmDialog`).
  - Supports client-side validation (`validateKnowledgeForm`), draft creation (`POST /admin/knowledge`), editing with chunk-invalidation warning (`PATCH /admin/knowledge/:id`), document detail & chunk metadata inspection without exposing embeddings (`GET /admin/knowledge/:id`), lifecycle transitions with confirmation for Archive/Delete (`PATCH /admin/knowledge/:id/status`, `DELETE /admin/knowledge/:id`), and `Ingest` / `Force Re-index` actions (`POST /admin/knowledge/:id/ingest`, `POST /admin/knowledge/:id/reindex`).
- **Typed API Client & Tests:**
  - Created `apps/admin/src/services/knowledgeHelpers.ts`, `apps/admin/src/services/knowledgeApi.ts`, and `apps/admin/tests/knowledge-management.test.mjs`.
- **Verification (Node `v24.24.0`):**
  - Admin lint (`0 warnings, 0 errors`), Admin build (`tsc -b && vite build`, 86 modules), Admin unit tests (`1/1` suite, `5/5` tests), Mobile typecheck & tests (`2/2` suites, `11/11` tests), and Expo exports (Web/iOS/Android) all passed.

### Milestone 8 — Testing, Security & Performance Verification (COMPLETED)
- **Database & pgvector verification:**
  - Confirmed `vector` `1.0.0` extension and all 9 indexes on `KnowledgeDocument` and `KnowledgeChunk` (including `KnowledgeChunk_embedding_hnsw_idx` HNSW cosine index).
- **Security & reliability fixes:**
  - Added `UserThrottlerGuard` + `@Throttle({ default: { limit: 30, ttl: 60_000 } })` to `KnowledgeManagementController`.
  - Bounded `KnowledgeRetrievalService.retrieve()` queries to `MAX_QUERY_CHARS = 1,500` before embedding.
  - Added `pnpm --filter admin test` and `node --test apps/mobile/tests/care-coach.test.mjs` to `.github/workflows/ci.yml`.
  - Eliminated all 8 `oxlint` `unicorn(no-new-array)` warnings in unit test files and added regression tests for empty/overlong queries, invalid UUIDs, and mass-assignment rejection (`status`/`createdBy`).
- **Local pgvector benchmark (`108` docs / `208` chunks, `FakeEmbeddingProvider(512)`):**
  - Average ingestion: `11.85 ms/doc`; 3x concurrent ingestion coalescing: `33.01 ms` (1 DB write); retrieval latency: `9.16 ms` avg (`13.66 ms` max); heap: `198.7 MB` (synthetic rows cleaned up afterward).
- **Full regression (Node `v24.24.0`):**
  - `prisma validate`, API lint (`0 warnings, 0 errors`), API build, API unit (`32/32` suites, `226/226` tests), API E2E (`8/8` suites, `16/16` tests), Admin lint (`0 warnings, 0 errors`), Admin build (`86` modules), Admin tests (`1/1` suite, `5/5` tests), Mobile typecheck, Mobile tests (`2/2` suites, `11/11` tests), and Expo exports (Web/iOS/Android) all passed.

### Milestone 9 — Documentation & Release Preparation (COMPLETED)
- Updated root `README.md` with Phase 2 architecture diagram, `pgvector` knowledge pipeline, environment variable reference, local setup, verified test results, and independent-project disclaimer.
- Updated `docs/DEPLOYMENT.md` (`ASSISTANT_EMBEDDING_DIM=512` unconditional enforcement) and `docs/PRODUCTION_READINESS.md` (Phase 2 readiness matrix and explicit unverified live targets).
- **Phase 2 Release Status:** All 9 Phase 2 milestones are implemented and locally verified; live external deployment targets remain unverified (see below).

---

## Phase 2 Handover: Limitations, External Verification & Future Roadmap

### Current Limitations
- In-memory `@nestjs/throttler` storage does not share rate-limit state across multiple API instances.
- Keyword scoring and personal-record intent detection use deterministic token-overlap and regex heuristics rather than PostgreSQL `tsvector` or ML classification.
- Admin Dashboard UI is verified via helper unit tests (`node:test`) and production Vite build, without live browser Playwright tests.
- Total Indexed Chunks overview card in Admin UI is exact up to 50 documents (`GET /admin/knowledge?limit=50`).

### External Verification Still Required
- Render Managed PostgreSQL `pgvector` extension availability (`CREATE EXTENSION IF NOT EXISTS vector`).
- Live Render API deployment (`render.yaml`) and live Vercel Admin deployment (`apps/admin/vercel.json`).
- Live Anthropic, Voyage AI, and OpenAI API calls (`ASSISTANT_ENABLED="true"`).
- Physical iOS/Android mobile device verification.
- Remote GitHub Actions workflow execution on `origin/main`.

### Future Roadmap
1. **Shared / Distributed Rate Limiting:** Back `@nestjs/throttler` with Redis for multi-instance API scaling.
2. **Full-Text Retrieval:** Add PostgreSQL `tsvector` / GIN full-text search alongside `pgvector` cosine similarity.
3. **Automated Browser Testing:** Add Playwright E2E coverage for the Admin Knowledge Management Dashboard.
4. **Live Provider & Deployment Verification:** Execute smoke tests against Render (`pgvector`), Vercel, Anthropic, and Voyage/OpenAI.
5. **Monitoring & Observability:** Add structured log aggregation, error-rate alerting, and latency dashboards.
6. **Backup & Recovery Strategy:** Configure automated PostgreSQL point-in-time recovery and restore drills on the managed production database.
