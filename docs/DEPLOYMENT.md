# HealthJourney 2.0 — Deployment Guide

This document describes the deployment configurations checked into the repository (`render.yaml`, `apps/admin/vercel.json`, `apps/mobile/app.json`, and `.github/workflows/ci.yml`).

> **Note:** No live cloud deployment was executed as part of Phase 2 Milestone 9 verification. Commands and settings below reflect the verified repository configuration.

---

## 1. Environment Variables

### Backend API (`apps/api/.env`)
Validated at startup by `apps/api/src/common/config/env.validation.ts`.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string (with `?schema=public`). |
| `JWT_SECRET` | Yes | — | Minimum 32 characters. |
| `PORT` | No | `3000` | HTTP server port. |
| `NODE_ENV` | No | — | Set to `production` in deployed environments. |
| `CORS_ORIGIN` | Yes in prod | `http://localhost:5173` | Comma-separated origins. **Must be valid `https://` URLs when `NODE_ENV=production`.** |
| `ASSISTANT_ENABLED` | No | `false` | Set `"true"` to enable Anthropic LLM + Voyage/OpenAI embeddings; `"false"` uses offline deterministic providers. |
| `ANTHROPIC_API_KEY` | When `ASSISTANT_ENABLED=true` | — | Anthropic API key. |
| `ASSISTANT_LLM_MODEL` | When `ASSISTANT_ENABLED=true` | — | Anthropic model ID (verify against active Anthropic account before enabling). |
| `ASSISTANT_EMBEDDING_PROVIDER` | When `ASSISTANT_ENABLED=true` | `voyage` | `voyage` or `openai`. |
| `ASSISTANT_EMBEDDING_MODEL` | When `ASSISTANT_ENABLED=true` | — | e.g., `voyage-3-lite` or `text-embedding-3-small`. |
| `ASSISTANT_EMBEDDING_DIM` | No | `512` | Must remain `512` (enforced unconditionally to match `KnowledgeChunk.embedding vector(512)`). |
| `VOYAGE_API_KEY` | When provider=`voyage` | — | Voyage AI API key. |
| `OPENAI_API_KEY` | When provider=`openai` | — | OpenAI API key. |
| `ASSISTANT_TIMEOUT_MS` | No | `10000` | Positive integer timeout (ms) for embedding/LLM calls. |
| `ASSISTANT_MAX_RETRIES` | No | `2` | Integer `0..5`. |

### Seed Script (Local / Non-Production Only)
`apps/api/prisma/seed.ts` refuses to run when `NODE_ENV=production` and requires:
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (min 12 chars)
- `SEED_CUSTOMER_EMAIL`, `SEED_CUSTOMER_PASSWORD` (min 12 chars, distinct email)

### Admin Dashboard (`apps/admin/.env`)
- `VITE_API_URL`: Base URL of the deployed NestJS API (e.g., `https://api.example.com`).

### Mobile App (`apps/mobile/.env`)
- `EXPO_PUBLIC_API_URL`: Base URL of the NestJS API (e.g., `https://api.example.com` in production, or LAN IP / `http://10.0.2.2:3000` for Android emulator).

---

## 2. Backend Deployment (Render)

Configured in `render.yaml`:
- **Runtime:** Node `24` (`NODE_VERSION=24`), `NODE_ENV=production`, `PORT=3000`
- **Auto-Deploy:** `autoDeployTrigger: checksPass` (waits for GitHub Actions CI)
- **Health Check Path:** `/health`
- **Build Command:**
  ```bash
  pnpm install --frozen-lockfile --prod=false && pnpm --filter api exec prisma generate && pnpm --filter api build
  ```
- **Start Command:**
  ```bash
  pnpm --filter api exec prisma migrate deploy && pnpm --filter api start:prod
  ```
- **Database:** Render PostgreSQL (`healthjourney-db`) wired to `DATABASE_URL`.
- **pgvector Requirement (Phase 2):** Migration `20261230183214_add_pgvector_knowledge_base` runs `CREATE EXTENSION IF NOT EXISTS vector;` and creates a `vector(512)` column with an HNSW index. Before deploying Phase 2 to Render, verify that your Render PostgreSQL instance/plan supports the `pgvector` extension (not yet verified on a live Render database).
- **Reverse Proxy:** `apps/api/src/main.ts` sets `trust proxy` to `1` so IP-based throttling sees the client IP behind Render's proxy.

> **Important:** In Render dashboard environment settings, set `CORS_ORIGIN` to your deployed HTTPS admin URL (e.g., `https://your-admin.vercel.app`) and optionally configure `ASSISTANT_ENABLED=true` with valid LLM/embedding keys.

---

## 3. Local PostgreSQL (pgvector) & Migrations

1. Start PostgreSQL 16 with `pgvector` locally via `docker-compose.yml`:
   ```bash
   docker compose up -d postgres
   ```
   *(Uses `pgvector/pgvector:pg16`; `ASSISTANT_EMBEDDING_DIM` must remain `512` to match `KnowledgeChunk.embedding vector(512)`.)*
2. Apply migrations non-destructively:
   ```bash
   pnpm --filter api exec prisma migrate deploy
   ```
3. Regenerate Prisma Client after schema changes:
   ```bash
   pnpm --filter api exec prisma generate
   ```
4. Verify migration status:
   ```bash
   pnpm --filter api exec prisma migrate status
   ```
5. Optional local seed (idempotently syncs the 8 curated wellness articles into `KnowledgeDocument`, chunks them, and indexes 512-dim embeddings into `KnowledgeChunk` using `FakeEmbeddingProvider` when `ASSISTANT_ENABLED=false` or the configured Voyage/OpenAI provider when `ASSISTANT_ENABLED=true`):
   ```bash
   SEED_ADMIN_EMAIL="admin@example.com" \
   SEED_ADMIN_PASSWORD="your-strong-local-admin-password" \
   SEED_CUSTOMER_EMAIL="customer@example.com" \
   SEED_CUSTOMER_PASSWORD="your-strong-local-customer-password" \
   pnpm db:seed
   ```
   *(Unchanged documents with existing matching chunk hashes are skipped automatically without extra embedding calls.)*
6. Never run `prisma migrate reset` or `prisma db push --force-reset` against production or shared databases.

---

## 4. Admin Dashboard Deployment (Vercel)

Configured in `apps/admin/vercel.json`:
- **Root Directory:** `apps/admin`
- **Framework:** `vite`
- **Build Command:** `pnpm build` (`tsc -b && vite build`)
- **Output Directory:** `dist`
- **Environment Variable:** `VITE_API_URL` pointing to your deployed API origin. Ensure that exact HTTPS origin is listed in the backend's `CORS_ORIGIN`.

---

## 5. Mobile App Setup & Exports (Expo)

Configured in `apps/mobile/app.json` and `apps/mobile/package.json`:
- **Typecheck:**
  ```bash
  pnpm --filter mobile typecheck
  ```
- **Unit Tests (Node 24):**
  ```bash
  node --test apps/mobile/tests/care-coach.test.mjs
  ```
- **Bundle Export Verification (Web, iOS, Android):**
  ```bash
  pnpm --filter mobile exec expo export --platform all --output-dir /tmp/healthjourney-expo-export
  ```
- **Native Builds (when ready for app stores / internal distribution):** Configure Expo EAS (`eas build`) with `EXPO_PUBLIC_API_URL` pointing to the HTTPS API.

---

## 6. CI Pipeline (GitHub Actions)

`.github/workflows/ci.yml` runs on every push/PR to `main` using Node `24` and `pgvector/pgvector:pg16`:
1. `pnpm install --frozen-lockfile`
2. `prisma generate` + `prisma migrate deploy`
3. `pnpm --filter api db:seed`
4. `pnpm --filter api lint` + `pnpm --filter api build`
5. `pnpm --filter api test` + `pnpm --filter api test:e2e`
6. `pnpm --filter admin lint` + `pnpm --filter admin build`
7. `pnpm --filter mobile typecheck`
