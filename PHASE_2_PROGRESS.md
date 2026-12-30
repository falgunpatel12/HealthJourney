# HealthJourney 2.0 — Phase 2 Progress Tracker

**Phase 2 Goal:** Upgrade the static wellness articles into a persistent, `pgvector`-backed Knowledge Base with chunking/ingestion, hybrid retrieval, Admin Knowledge Management APIs & UI, and richer source citations.

---

## Milestone Checklist

- [x] **Milestone 1 — Architecture Audit** *(Completed)*
- [x] **Milestone 2 — Knowledge Base Database Foundation (pgvector)** *(Completed)*
- [x] **Milestone 3 — Chunking & Ingestion Pipeline** *(Completed)*
- [ ] **Milestone 4 — Hybrid Vector Retrieval & Ranking** *(Pending)*
- [ ] **Milestone 5 — Admin Knowledge Management APIs** *(Pending)*
- [ ] **Milestone 6 — AI Care Coach & Citation Integration** *(Pending)*
- [ ] **Milestone 7 — Admin Dashboard Knowledge Management UI** *(Pending — scheduled after backend APIs)*
- [ ] **Milestone 8 — Testing, Security & Performance Verification** *(Pending)*
- [ ] **Milestone 9 — Documentation & Release** *(Pending)*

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
