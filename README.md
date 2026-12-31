# HealthJourney 2.0 — AI-Powered Personalized Care Platform

HealthJourney 2.0 is a full-stack healthcare and wellness care-management platform that pairs structured lifestyle assessments, admin-assigned care plans, and daily routine tracking with a **persistent, `pgvector`-grounded, safety-hardened AI Care Coach**.

Built as a production-conscious pnpm monorepo (**NestJS + PostgreSQL/pgvector + Prisma + React/Vite + Expo React Native**), it demonstrates end-to-end full-stack architecture, strict user data isolation, hybrid semantic + keyword retrieval, idempotent multi-turn AI orchestration, and deterministic healthcare safety guardrails.

> **Disclaimer:** HealthJourney is an independent educational/portfolio project—**not** an official Traya product. It provides general wellness guidance only and is not a substitute for medical diagnosis, prescriptions, or professional clinical care.

---

## Problem Statement

Wellness and hair-health programs often fail when users receive static plans without ongoing guidance. Users struggle to connect their lifestyle assessment scores, daily tasks, and weekly adherence—while generic AI chatbots lack personal context, forget conversation history, hallucinate citations, or risk giving unsafe medical advice.

**HealthJourney 2.0 solves this** across four phases:
- **Phase 1 (AI Care Coach 2.0):** Persistent PostgreSQL conversations, bounded multi-turn memory, `CareContextBuilder`, and pre/post-LLM healthcare safety gates.
- **Phase 2 (Knowledge Base & Intelligent Retrieval):** `pgvector`-backed curated wellness knowledge base, heading-aware chunking & idempotent ingestion, hybrid vector + keyword ranking, traceable source citations, and an Admin Knowledge Management Dashboard.
- **Phase 3 (Advanced AI Safety & Reliability):** Normalized & multi-turn pre-LLM red-flag detection (including Hinglish), prompt-leak & hedged-advice output validation, inline citation grounding verification, bounded LLM wall-clock deadlines, legacy `/assistant/ask` alignment, mobile urgent-warning vs. technical-failure UX, and adversarial red-team testing.
- **Phase 4 (Personalized Care Plans & Scheduling — M1–M5):** Additive `CarePlanActivity` & `CarePlanRecommendation` models, AI personalized care plan generation (`POST /care-plans/generate`, `/regenerate`), assessment-based educational recommendations (`/care-plans/recommendations`), and `Asia/Kolkata` daily activity scheduling (`/activities`, `/activities/today`, `/schedule`, `/complete`, `/skip`).

---

## Key Features

### Authentication & Role-Based Access
- Customer registration and login with salted `scrypt` password hashing (`timingSafeEqual`).
- Stateless JWT authentication (`1d` expiry) and `RolesGuard` (`ADMIN` vs `CUSTOMER`).
- Strict ownership checks across assessments, care plans, routines, and AI conversations (`404 Not Found` isolation).

### Health Assessment, Care Plans & Routine Tracking
- Structured lifestyle intake with deterministic `0–100` scoring, severity tier (`LOW` / `MODERATE` / `HIGH`), root causes, and recommended plan template.
- Transactional admin care-plan creation with routine tasks (`ONCE`, `DAILY`, `WEEKLY`) and `MORNING` / `AFTERNOON` / `EVENING` slots.
- Idempotent daily task completions and 7-day adherence analytics (`Asia/Kolkata` timezone).

### AI Care Coach 2.0 & Traceable Citations
- **Persistent Conversations & Idempotency:** Multi-turn conversations stored in PostgreSQL (`ON DELETE CASCADE`) with `clientMessageId` uniqueness preventing duplicate sends.
- **Personal Context Engine (`CareContextBuilder`):** Injects latest assessment, active plan progress, today's routines, and 7-day adherence while omitting PII (`email`, `password`, `name`) and raw `Assessment.answers.notes`.
- **Hybrid `pgvector` Retrieval (`KnowledgeRetrievalService`):** Combines `vector(512)` HNSW cosine similarity (`0.65`), keyword overlap (`0.20`), and title/topic alignment (`0.15`), with personal-record intent skipping and bounded follow-up enrichment.
- **Structured Source Citations:** Deduplicated citations (`documentId`, `chunkId`, `title`, `source`, `topic`, `excerpt`) persisted in `Message.sources` and rendered in the mobile chat UI.
- **Healthcare Safety Pipeline:** Pre-LLM `detectRedFlag` (Tele-MANAS `14416` + `112`), XML delimiter escaping, and post-LLM `validateAssistantOutput`.
- **Offline Mode:** Runs deterministically without external AI keys when `ASSISTANT_ENABLED="false"`.

### Admin Dashboard & Knowledge Management (`apps/admin`)
- Platform 7-day adherence metrics, paginated customer search, assessment inspection, and care-plan/routine assignment.
- **Knowledge Base Management UI:** Real-data overview cards, search & multi-filter table, pagination, Draft creation, editing with chunk-invalidation warnings, chunk metadata inspection (without exposing embeddings), lifecycle transitions (`DRAFT` / `ACTIVE` / `ARCHIVED` / `DELETE`), and `Ingest` / `Force Re-index` controls.

### Mobile Application (`apps/mobile`)
- Expo React Native app with `expo-secure-store` token persistence, Daily Tasks, Lifestyle Assessment, Weekly Progress, and persistent AI Care Coach chat with history, starter prompts, retry idempotency, and source citations.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Backend** | NestJS 12, Node.js 24, TypeScript, Swagger (`/docs`), `@nestjs/throttler` |
| **Database & Vector Search** | PostgreSQL 16 (`pgvector/pgvector:pg16`), `pgvector` `vector(512)` + HNSW cosine index, Prisma 6 |
| **AI & Embeddings** | Anthropic SDK (`@anthropic-ai/sdk`), Voyage AI / OpenAI `512`-dim embeddings, deterministic Fake providers |
| **Admin Web** | React 19, Vite 8, TypeScript, Axios |
| **Mobile** | Expo ~58, React Native 0.88, React 19, `expo-secure-store` |
| **Testing & Lint** | Jest 30, Supertest, Node `node:test`, `oxlint` (`--type-aware`), `tsc --noEmit` |
| **CI/CD & Hosting Config** | GitHub Actions (`.github/workflows/ci.yml`), Render (`render.yaml`), Vercel (`apps/admin/vercel.json`) |

---

## Architecture Overview

```mermaid
flowchart LR
  Mobile["Expo Mobile App\n(apps/mobile)"] -->|"Bearer JWT + JSON"| API
  Admin["React + Vite Admin\n(apps/admin)"] -->|"Bearer JWT + JSON"| API

  subgraph API["NestJS API (apps/api)"]
    Auth["JWT + RolesGuard + UserThrottlerGuard"]
    Core["Core Modules\nAssessments, CarePlans, Routines, Analytics"]
    KM["KnowledgeManagementModule\n(/admin/knowledge CRUD + Ingest)"]
    Ingest["ChunkingService +\nKnowledgeIngestionService"]
    Ret["KnowledgeRetrievalService\n(pgvector + Hybrid Ranking)"]
    Coach["ConversationChatService\n(Safety + CareContextBuilder + Citations)"]

    Auth --> Core
    Auth --> KM
    Auth --> Coach
    KM --> Ingest
    Coach --> Ret
  end

  subgraph Data["Persistence & AI Providers"]
    PG["PostgreSQL 16 + pgvector\n(HNSW vector(512) + Conversations/Messages)"]
    LLM["Anthropic API / FakeLlmProvider"]
    Emb["Voyage / OpenAI / FakeEmbeddingProvider"]
  end

  Core --> PG
  Ingest --> Emb
  Ingest --> PG
  Ret --> Emb
  Ret --> PG
  Coach --> LLM
  Coach --> PG
```

### Detailed Documentation
- **[Architecture & Knowledge Pipeline](docs/ARCHITECTURE.md)** — System diagrams, ERD, chunking/ingestion, hybrid retrieval formula, and citation flow.
- **[API Documentation](docs/API_DOCUMENTATION.md)** — All endpoints, DTO validation rules, payloads, status codes, and rate limits.
- **[Deployment Guide](docs/DEPLOYMENT.md)** — Render, Vercel, Expo exports, `pgvector` migrations, and seed instructions.
- **[Production Readiness Review](docs/PRODUCTION_READINESS.md)** — Security audit matrix, verified controls, and unverified live targets.
- **[Phase 1 Progress Tracker](PHASE_1_PROGRESS.md)**, **[Phase 2 Progress Tracker](PHASE_2_PROGRESS.md)**, **[Phase 3 Progress Tracker](PHASE_3_PROGRESS.md)** & **[Phase 4 Progress Tracker](PHASE_4_PROGRESS.md)** — Complete milestone logs and handover roadmap.
- **[Phase 4 Care Plan Architecture](PHASE_4_ARCHITECTURE.md)** — CarePlanActivity/Recommendation models, AI plan generation, and scheduling design.
- **[Phase 3 Safety Audit](PHASE_3_SAFETY_AUDIT.md)**, **[Phase 3 Security Report](PHASE_3_SECURITY_REPORT.md)** & **[Clinical Review Checklist](CLINICAL_REVIEW_CHECKLIST.md)** — Adversarial red-team verification and pending clinical governance sign-off.

---

## Repository Structure

```text
HealthJourney/
├── .github/workflows/ci.yml        # CI: pgvector/pg16, migrations, seed, lint, build, unit, e2e, admin & mobile checks
├── docker-compose.yml              # Local pgvector/pgvector:pg16 PostgreSQL service
├── docs/                           # Architecture, API, Deployment, Production Readiness docs
├── apps/
│   ├── api/                        # NestJS REST API + Prisma schema & migrations
│   │   ├── prisma/                 # schema.prisma, seed.ts, migrations/
│   │   ├── src/
│   │   │   ├── assistant/          # Conversations, CareContextBuilder, Chunking, Ingestion, Retrieval, Safety, Providers
│   │   │   ├── knowledge-management/ # Admin /admin/knowledge CRUD & ingestion APIs
│   │   │   ├── auth/, users/, brands/, assessments/, care-plans/, routines/, analytics/
│   │   │   └── common/             # Env validation, guards, date/schedule utils
│   │   └── test/                   # E2E suites (app, conversations, chat, citations, knowledge foundation/ingestion/retrieval/admin)
│   ├── admin/                      # React + Vite Admin Dashboard + Knowledge Management UI + node:test suite
│   └── mobile/                     # Expo React Native App + Care Coach Chat UI + node:test suite
├── PHASE_1_PROGRESS.md
├── PHASE_2_PROGRESS.md
├── render.yaml
└── package.json
```

---

## Local Development Guide

### Prerequisites
- **Node.js 24+** (`v24.24.0` used in CI and Jest 30 ESM tests)
- **pnpm 12+** (`pnpm@12.29.0`)
- **Docker** (for `pgvector/pgvector:pg16`)

### 1. Install Dependencies

```bash
git clone https://github.com/falgunpatel12/HealthJourney.git
cd HealthJourney
pnpm install --frozen-lockfile
```

### 2. Start PostgreSQL with `pgvector`

```bash
docker compose up -d postgres
```

### 3. Configure Environment Variables

Copy the example templates (never commit `.env` files):

```bash
cp apps/api/.env.example apps/api/.env
cp apps/admin/.env.example apps/admin/.env
cp apps/mobile/.env.example apps/mobile/.env
```

Set `DATABASE_URL` and a 32+ character `JWT_SECRET` in `apps/api/.env`. Keep `ASSISTANT_ENABLED="false"` to run offline with deterministic Fake providers, or set `"true"` with valid API keys.

### 4. Run Migrations, Generate Prisma Client, and Seed Knowledge

```bash
pnpm --filter api exec prisma migrate deploy
pnpm --filter api exec prisma generate
```

Optional local demo seed (creates demo admin/customer, brand, plan, and idempotently syncs + indexes the 8 curated wellness articles; blocked when `NODE_ENV=production`):

```bash
SEED_ADMIN_EMAIL="admin@example.com" \
SEED_ADMIN_PASSWORD="replace-with-strong-password" \
SEED_CUSTOMER_EMAIL="customer@example.com" \
SEED_CUSTOMER_PASSWORD="replace-with-strong-password" \
pnpm db:seed
```

### 5. Start Applications

```bash
# Terminal 1: API (http://localhost:3000, Swagger at http://localhost:3000/docs)
pnpm dev:api

# Terminal 2: Admin Dashboard (http://localhost:5173)
pnpm dev:admin

# Terminal 3: Mobile App (Expo)
pnpm --filter mobile start
```

---

## Environment Variables

| Variable | App | Required | Example / Default | Purpose |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | API | Yes | `postgresql://postgres:postgres@localhost:5432/healthjourney?schema=public` | PostgreSQL connection string (`pgvector` required) |
| `JWT_SECRET` | API | Yes | `replace-with-32-plus-char-secret` | JWT signing secret (min 32 chars) |
| `PORT` | API | No | `3000` | HTTP server port |
| `CORS_ORIGIN` | API | Prod | `http://localhost:5173` | Allowed origins (must be `https://` in production) |
| `ASSISTANT_ENABLED` | API | No | `false` | `"true"` enables Anthropic + Voyage/OpenAI; `"false"` uses offline Fake providers |
| `ANTHROPIC_API_KEY` | API | If enabled | — | Anthropic Messages API key |
| `ASSISTANT_LLM_MODEL` | API | If enabled | `claude-haiku-5-5` | Anthropic model ID |
| `ASSISTANT_EMBEDDING_PROVIDER` | API | If enabled | `voyage` | `voyage` or `openai` |
| `ASSISTANT_EMBEDDING_MODEL` | API | If enabled | `voyage-3-lite` | Embedding model ID |
| `ASSISTANT_EMBEDDING_DIM` | API | No | `512` | Must remain `512` to match `KnowledgeChunk.embedding vector(512)` |
| `VOYAGE_API_KEY` | API | If `voyage` | — | Voyage AI API key |
| `OPENAI_API_KEY` | API | If `openai` | — | OpenAI API key |
| `ASSISTANT_TIMEOUT_MS` | API | No | `10000` | External AI provider timeout (ms) |
| `ASSISTANT_MAX_RETRIES` | API | No | `2` | Bounded retry count (`0..5`) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Seed | Local seed | — | Non-production demo admin credentials (min 12 chars) |
| `SEED_CUSTOMER_EMAIL` / `SEED_CUSTOMER_PASSWORD` | Seed | Local seed | — | Non-production demo customer credentials (min 12 chars) |
| `VITE_API_URL` | Admin | Yes | `http://localhost:3000` | NestJS API base URL for Admin Dashboard |
| `EXPO_PUBLIC_API_URL` | Mobile | Yes | `http://localhost:3000` | NestJS API base URL for Expo Mobile app |

---

## Testing & Verification

Latest verified results (Node `v24.24.0`, local `pgvector/pgvector:pg16`, `ASSISTANT_ENABLED="false"`):

| Check | Command | Latest Verified Result |
| --- | --- | --- |
| Prisma Schema | `pnpm --filter api exec prisma validate` | Passed |
| API Lint | `pnpm --filter api lint` | 0 warnings, 0 errors (123 files) |
| API Build | `pnpm --filter api build` | Passed |
| API Unit Tests | `pnpm --filter api test` | 32/32 suites, 226/226 tests passed |
| API E2E Tests | `pnpm --filter api test:e2e` | 8/8 suites, 16/16 tests passed |
| Admin Lint | `pnpm --filter admin lint` | 0 warnings, 0 errors (14 files) |
| Admin Build | `pnpm --filter admin build` | Passed (86 modules) |
| Admin Unit Tests | `pnpm --filter admin test` | 1/1 suite, 5/5 tests passed |
| Mobile Typecheck | `pnpm --filter mobile typecheck` | Passed |
| Mobile Unit Tests | `node --test apps/mobile/tests/care-coach.test.mjs` | 2/2 suites, 11/11 tests passed |
| Mobile Exports | `pnpm --filter mobile exec expo export --platform all` | Passed (Web, iOS, Android) |

---

## Phase 4: Intelligent Care Plans (Complete — M1–M9)

HealthJourney 2.0 Phase 4 adds AI-assisted personalized care plans, assessment-informed recommendations, `Asia/Kolkata` daily scheduling & rescheduling, progress & streak tracking, adaptive feedback-driven adjustments, and full Mobile & Admin integration:

- [`PHASE_4_TAKEOVER_AUDIT.md`](./PHASE_4_TAKEOVER_AUDIT.md) — Takeover audit & M5–M9 plan
- [`PHASE_4_PROGRESS.md`](./PHASE_4_PROGRESS.md) — Complete M1–M9 milestone ledger
- [`PHASE_4_TEST_REPORT.md`](./PHASE_4_TEST_REPORT.md) — Verified test results (39/39 API unit suites / 332 tests, 9/9 API E2E suites / 17 tests, Admin 5/5 tests, Mobile typecheck/tests/web export)
- [`PHASE_4_SECURITY_REPORT.md`](./PHASE_4_SECURITY_REPORT.md) — RBAC, ownership isolation, validation, and Phase 3 safety gates
- [`PHASE_4_DEPLOYMENT_GUIDE.md`](./PHASE_4_DEPLOYMENT_GUIDE.md) — Migrations, API, Admin, and Mobile deployment guide
- [`PHASE_4_FINAL_HANDOVER.md`](./PHASE_4_FINAL_HANDOVER.md) — Final Phase 4 handover summary

---

## Screenshots

No screenshot image files are currently checked into the repository. Recommended future additions under `docs/screenshots/`:
- `admin-knowledge-dashboard.png` — Admin Knowledge Base overview, filters, and document table.
- `admin-knowledge-detail.png` — Document detail modal with chunk metadata and Ingest/Re-index controls.
- `mobile-care-coach-citations.png` — Mobile Care Coach chat bubble displaying grounded response and source citations.

---

## Known Limitations & Future Improvements

- **Known Limitations:**
  - `@nestjs/throttler` uses in-memory storage (single-instance; requires Redis for multi-replica deployments).
  - Safety detection (`detectRedFlag` / `validateAssistantOutput`) and keyword/intent scoring use deterministic regex and token-overlap rules.
  - Live Anthropic/Voyage/OpenAI API calls, live Render PostgreSQL `pgvector` availability, live Vercel Admin, remote GitHub Actions, and physical iOS/Android devices have not been verified in this offline environment.
- **Future Roadmap:**
  - Redis-backed distributed rate limiting and background ingestion job queues.
  - PostgreSQL `tsvector` full-text search alongside `pgvector` cosine similarity.
  - Automated browser E2E tests (Playwright) for Admin Knowledge Management UI.
  - Live provider smoke tests, APM/alerting, and automated database backup verification.

---

## Contributing & License

- **Author:** Falgun Patel
- **Contributions:** Open an issue or pull request against `main` with passing CI checks.
- **License:** No root project `LICENSE` file is currently configured (`apps/mobile/LICENSE` contains Expo's MIT template license).

