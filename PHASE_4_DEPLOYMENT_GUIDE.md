# HealthJourney 2.0 — Phase 4 Deployment Guide

**Date:** 2026-12-31

---

## 1. Database Migrations (PostgreSQL 16 + pgvector)
Phase 4 added three additive, non-destructive Prisma migrations:
1. `20261231054334_add_care_plan_activities_and_recommendations`
2. `20261231110226_add_care_plan_activity_schedule_fields`
3. `20261231110822_add_care_plan_adaptive_adjustments`

Apply pending migrations in production/staging with:
```bash
pnpm --filter api exec prisma migrate deploy
pnpm --filter api exec prisma generate
```
> **Note:** Never run `prisma migrate reset` or `prisma db push --force-reset` against an existing database.

---

## 2. Backend API (NestJS)
Required environment variables (configured via secrets manager, never committed):
- `DATABASE_URL` (PostgreSQL 16 with `pgvector` extension enabled)
- `JWT_SECRET`
- `ASSISTANT_ENABLED` (`true` or `false`; deterministic fallbacks remain active when `false`)
- `ANTHROPIC_API_KEY` (when using live Anthropic LLM provider)
- `OPENAI_API_KEY` / `VOYAGE_API_KEY` (when using live 512-dim embedding providers)

Build and start:
```bash
pnpm --filter api build
pnpm --filter api start:prod
```

---

## 3. Admin Dashboard (React + Vite)
Build static assets:
```bash
pnpm --filter admin build
```
Deploy `apps/admin/dist` to Vercel or your static host with `VITE_API_URL` pointing to the deployed NestJS API.

---

## 4. Mobile Application (Expo React Native)
Set `EXPO_PUBLIC_API_URL` to the deployed NestJS API URL, then verify and export:
```bash
pnpm --filter mobile exec tsc --noEmit
pnpm --filter mobile exec expo export --platform web
```
For native iOS/Android builds, use `eas build` with your Expo account configuration.
