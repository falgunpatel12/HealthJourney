# HealthJourney 2.0 — AI-Powered Personalized Care Platform

HealthJourney 2.0 is a full-stack healthcare and wellness care-management platform that pairs structured lifestyle assessments, admin-assigned care plans, and daily routine tracking with a **persistent, context-aware, safety-hardened AI Care Coach**.

Built as a production-conscious pnpm monorepo (**NestJS + PostgreSQL + Prisma + React/Vite + Expo React Native**), it demonstrates end-to-end full-stack architecture, strict user data isolation, idempotent multi-turn AI orchestration, and deterministic healthcare safety guardrails.

---

## Problem Statement

Wellness and hair-health programs fail when users receive static plans without ongoing guidance. Users struggle to connect their assessment scores, daily tasks, and weekly adherence—while generic AI chatbots lack personal context, forget conversation history, and risk giving unsafe medical diagnoses or medication advice.

**HealthJourney 2.0 solves this** by grounding every AI Care Coach conversation in the authenticated user's real HealthJourney records while enforcing strict pre-LLM and post-LLM healthcare safety boundaries.

---

## Key Features

### Authentication & Role-Based Access
- Customer registration and login with salted `scrypt` password hashing (`timingSafeEqual`).
- Stateless JWT authentication (`1d` expiry) and `RolesGuard` (`ADMIN` vs `CUSTOMER`).
- Strict ownership checks across assessments, care plans, routines, and AI conversations.

### Health Assessment & Deterministic Scoring
- Structured lifestyle intake (`sleepHours`, `stressLevel`, `hairFallStage`, `dietQuality`, `scalpCondition`, optional `notes`).
- Deterministic `0–100` risk score, severity tier (`LOW` / `MODERATE` / `HIGH`), root causes, recommended care-plan template, and cached plain-language explanation.

### Care Plans & Daily Routine Tracking
- Transactional admin care-plan creation with initial routine tasks (`ONCE`, `DAILY`, `WEEKLY`) and `MORNING` / `AFTERNOON` / `EVENING` slots.
- Scheduled overdue-plan expiry (`ACTIVE` → `COMPLETED`) and soft-deleted routine tasks preserving historical adherence.
- Idempotent daily task completion and 7-day adherence analytics (`Asia/Kolkata` timezone).

### AI Care Coach 2.0 (Phase 1)
- **Persistent Conversations:** Create, list (paginated), open, rename, and delete conversations stored in PostgreSQL with `ON DELETE CASCADE`.
- **Multi-Turn Memory & Idempotency:** Short-term bounded conversation history + `clientMessageId` database uniqueness preventing duplicate sends on retries or concurrent taps.
- **Secure Personal Context Engine (`CareContextBuilder`):** Injects latest assessment, active plan progress, today's routines, and 7-day adherence trends while omitting PII (`email`, `password`, `name`) and raw `Assessment.answers.notes`.
- **Deterministic Offline Mode:** Works end-to-end without external API keys (`ASSISTANT_ENABLED=false`) using context-aware local responses.
- **Healthcare AI Safety Pipeline:**
  - Pre-LLM deterministic red-flag gate: self-harm (Tele-MANAS `14416` + `112`), medical emergencies (`112`), severe allergic reactions (`112`), overdose/poisoning (`112`), infection/pain, sudden severe hair loss, pregnancy/medication/stop-treatment requests, diagnosis requests, and prompt-injection attempts.
  - Prompt hardening: XML delimiter escaping and strict untrusted-data isolation.
  - Post-LLM output validator: blocks definitive diagnoses, prescriptions/dosages, stop-medication advice, dangerous remedies, guarantees, and prompt/secret leaks.

### Mobile App (Expo / React Native) & Admin Dashboard (React / Vite)
- **Mobile (`apps/mobile`):** Secure token persistence (`expo-secure-store`), Daily Tasks, Task Completion, Lifestyle Assessment, Weekly Progress, and upgraded **AI Care Coach** chat with conversation history, starter prompts, pagination, retry with preserved `clientMessageId`, and `401` auto-logout.
- **Admin Dashboard (`apps/admin`):** Platform 7-day adherence metrics, paginated customer search, assessment inspection, one-click recommended plan prefill, and care-plan/routine CRUD.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Backend** | NestJS 12, Node.js 24, TypeScript, Swagger (`/docs`), `@nestjs/throttler` |
| **Database & ORM** | PostgreSQL 16, Prisma 6 |
| **AI Providers** | Anthropic SDK (`@anthropic-ai/sdk`), Voyage / OpenAI embeddings, deterministic Fake providers |
| **Admin Web** | React 19, Vite 8, TypeScript, Axios |
| **Mobile** | Expo ~58, React Native 0.88, React 19, `expo-secure-store` |
| **Testing & Lint** | Jest 30, Supertest, Node `node:test`, `oxlint` (`--type-aware`), `tsc --noEmit` |
| **CI/CD & Hosting** | GitHub Actions, Render (`render.yaml`), Vercel (`apps/admin/vercel.json`) |

---

## Architecture & Documentation

- **[Architecture & Mermaid Diagrams](docs/ARCHITECTURE.md)** — System, modules, ERD, auth, AI orchestration, context builder, safety pipeline, and idempotency.
- **[API Documentation](docs/API_DOCUMENTATION.md)** — All endpoints, DTO validation rules, payloads, status codes, and rate limits.
- **[Deployment Guide](docs/DEPLOYMENT.md)** — Render, Vercel, Expo exports, migrations, and environment variables.
- **[Production Readiness Review](docs/PRODUCTION_READINESS.md)** — Security audit, honest readiness matrix, and limitations.
- **[Phase 1 Progress Tracker](PHASE_1_PROGRESS.md)** — Milestones 1–9 completion log and verification results.

---

## Repository Structure

```text
HealthJourney/
├── .github/workflows/ci.yml        # CI pipeline (Postgres 16, lint, build, unit, e2e, mobile typecheck)
├── docs/                           # Architecture, API, Deployment, Production Readiness docs
├── apps/
│   ├── api/                        # NestJS REST API + Prisma schema & migrations
│   │   ├── prisma/                 # schema.prisma, seed.ts, migrations/
│   │   ├── src/
│   │   │   ├── assistant/          # Conversations, CareContextBuilder, PromptBuilder, Safety, Providers
│   │   │   ├── auth/               # JWT + scrypt auth
│   │   │   ├── assessments/        # Scoring + explanation caching
│   │   │   ├── care-plans/         # Transactional plans + scheduled expiry
│   │   │   ├── routines/           # Recurrence + idempotent completions
│   │   │   ├── analytics/          # Daily & 7-day adherence
│   │   │   ├── brands/ & users/    # Brands + paginated admin customer views
│   │   │   └── common/             # Env validation, guards, date/schedule utils
│   │   └── test/                   # E2E suites (app, conversations, conversation-chat)
│   ├── admin/                      # React + Vite Admin Dashboard
│   └── mobile/                     # Expo React Native App + Care Coach Chat UI + node:test suite
├── PHASE_1_PROGRESS.md
├── render.yaml
└── package.json
```

---

## Getting Started

### Prerequisites
- **Node.js 24+** (`v24.24.0` used in CI/tests — required for Jest 30 native ESM support with NestJS 12)
- **pnpm 12+** (`pnpm@12.29.0`)
- **PostgreSQL 16** (local or Docker)

### 1. Install Dependencies

```bash
git clone https://github.com/falgunpatel12/HealthJourney.git
cd HealthJourney
pnpm install --frozen-lockfile
```

### 2. Configure Environment Variables

Copy the example files (never commit `.env` files):

```bash
cp apps/api/.env.example apps/api/.env
cp apps/admin/.env.example apps/admin/.env
cp apps/mobile/.env.example apps/mobile/.env
```

Update `apps/api/.env` with your `DATABASE_URL` and a 32+ character `JWT_SECRET`. Keep `ASSISTANT_ENABLED="false"` to run offline without external AI API keys.

### 3. Database Setup & Seed

```bash
pnpm --filter api exec prisma migrate deploy
pnpm --filter api exec prisma generate
```

Optional local demo seed (requires explicit credentials >= 12 chars; blocked when `NODE_ENV=production`):

```bash
SEED_ADMIN_EMAIL="admin@example.com" \
SEED_ADMIN_PASSWORD="replace-with-strong-password" \
SEED_CUSTOMER_EMAIL="customer@example.com" \
SEED_CUSTOMER_PASSWORD="replace-with-strong-password" \
pnpm db:seed
```

### 4. Run Locally

```bash
# Terminal 1: API (http://localhost:3000, Swagger at http://localhost:3000/docs)
pnpm dev:api

# Terminal 2: Admin Dashboard (http://localhost:5173)
pnpm dev:admin

# Terminal 3: Mobile App (Expo)
pnpm --filter mobile start
```

---

## Testing & Verification

```bash
# Backend
pnpm --filter api exec prisma validate
pnpm --filter api lint
pnpm --filter api build
pnpm --filter api test
pnpm --filter api test:e2e

# Admin
pnpm --filter admin lint
pnpm --filter admin build

# Mobile
pnpm --filter mobile typecheck
node --test apps/mobile/tests/care-coach.test.mjs
pnpm --filter mobile exec expo export --platform all --output-dir /tmp/hj-export
```

---

## Security & Privacy Highlights

- Salted `scrypt` password hashing with `timingSafeEqual`; passwords and tokens never logged or returned.
- Per-user rate limiting (`UserThrottlerGuard`) and strict `ValidationPipe` (`forbidNonWhitelisted: true`).
- `404 Not Found` isolation on foreign/missing conversations to prevent UUID enumeration.
- `CareContextBuilder` excludes `User` PII and raw `Assessment.answers.notes` from LLM prompts.
- Structured logs emit only sanitized event/outcome/error codes—never health records, prompts, or secrets.

---

## Screenshots & Demo

- **Mobile App (`apps/mobile`):** *[Screenshot placeholders: Daily Routine, Lifestyle Assessment, AI Care Coach Chat, Conversation History, Weekly Progress — capture from Expo Web/iOS/Android build]*
- **Admin Dashboard (`apps/admin`):** *[Screenshot placeholders: Platform Analytics, Customer Detail & Assessment, Care Plan Assignment]*

---

## Known Limitations & Future Improvements

- **Known Limitations:**
  - `@nestjs/throttler` uses in-memory storage (single-instance; needs Redis for horizontal scaling).
  - Deterministic regex safety detection (`detectRedFlag` / `validateAssistantOutput`) is defense-in-depth and not exhaustive against all novel paraphrases or non-English text.
  - Live Anthropic API calls and physical iOS/Android device interactions were not executed in this offline headless environment.
- **Future Improvements (Phase 2+):**
  - `pgvector`-backed managed knowledge base with admin document CRUD.
  - Streaming AI responses (SSE) and weekly AI progress insights.
  - Redis-backed rate limiting and background job queues.

---

## Contributing & License

- **Author:** Falgun Patel
- **Contributions:** Open an issue or pull request against `main` with passing CI checks (`lint`, `build`, `test`, `test:e2e`, `typecheck`).
- **License:** No root project `LICENSE` file is currently configured (`apps/mobile/LICENSE` contains Expo's MIT template license).
- **Disclaimer:** HealthJourney is an independent educational/portfolio project for general wellness tracking only—not medical advice, diagnosis, or treatment.
