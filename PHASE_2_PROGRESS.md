# HealthJourney 2.0 — Phase 2 Progress Tracker

**Phase 2 Goal:** Upgrade the static wellness articles into a persistent, `pgvector`-backed Knowledge Base with chunking/ingestion, hybrid retrieval, Admin Knowledge Management APIs & UI, and richer source citations.

---

## Milestone Checklist

- [x] **Milestone 1 — Architecture Audit** *(Completed)*
- [x] **Milestone 2 — Knowledge Base Database Foundation (pgvector)** *(Completed)*
- [ ] **Milestone 3 — Chunking & Ingestion Pipeline** *(Pending)*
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
