# HealthJourney - Personalized Care Management Platform

HealthJourney is an independent full-stack portfolio project that demonstrates how a personalized care-management platform can manage customer assessments, care plans, daily routines, and adherence analytics.

The platform includes a NestJS REST API, a React-based administrative dashboard, and a PostgreSQL database. It demonstrates authentication, role-based authorization, resource ownership, and customer routine tracking.

> **Project status:** Core backend APIs (with assessment scoring, rate-limited auth, Prisma enums, and Swagger docs), the administrative dashboard, and the 4-screen Expo mobile app are implemented. Cloud deployment and live demo URLs are ready to configure via Render/Railway + Vercel.

## Features

### Authentication and Authorization
- Customer registration and login.
- Password hashing using Node.js `scrypt`.
- JWT-based authentication.
- Role-based access control for administrative operations.
- Protected API endpoints.

### Customer Assessments & Scoring
- Submit structured lifestyle & hair-fall assessments (`sleepHours`, `stressLevel`, `hairFallStage`, `dietQuality`, `scalpCondition`).
- Automatically compute a `0–100` risk score, severity tier (`LOW` / `MODERATE` / `HIGH`), and root causes.
- Generate tailored care-plan templates with suggested daily routine tasks.
- One-click **Use Recommended Plan** prefill in the Admin Dashboard.

### Care Plan Management
- Create care plans for customers.
- Associate plans with brands.
- Configure plan duration and status.
- Create routine tasks linked to care plans.

### Daily Routine Tracking
- Retrieve customer-specific daily routines.
- Organize activities by time of day.
- Record routine completions.
- Prevent duplicate completion records for the same task and date.
- Track customer adherence.

### Administrative Dashboard
- View platform statistics.
- Search and view customers.
- Inspect customer profiles and assessment history.
- Assign care plans and add daily routine tasks to active plans.
- Create and list healthcare brands.
- Monitor routine completion information.

### Customer Mobile App (Expo / React Native)
- Sign in and register (`LoginScreen`).
- View today's scheduled routine tasks (`TodayTasksScreen`).
- Inspect task instructions and tap to complete (`TaskCompletionScreen`).
- View today and 7-day daily adherence bars (`WeeklyProgressScreen`).

## Technology Stack

| Layer | Technology |
|---|---|
| Backend | NestJS, Node.js, TypeScript |
| Frontend | React, Vite, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Authentication | JWT, Passport |
| Password Security | Node.js crypto (`scrypt`) |
| Validation | class-validator, class-transformer |
| API Docs | Swagger / OpenAPI (`@nestjs/swagger`) |
| Testing | Jest, Supertest |
| CI | GitHub Actions |
| Mobile Workspace | React Native, Expo |
| Package Manager | pnpm |

## Architecture

HealthJourney uses a modular monolithic backend architecture.

```text
HealthJourney/
├── .github/workflows/ci.yml
├── apps/
│   ├── api/
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── seed.ts
│   │   ├── src/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── brands/
│   │   │   ├── assessments/
│   │   │   ├── care-plans/
│   │   │   ├── routines/
│   │   │   ├── analytics/
│   │   │   └── common/
│   │   └── test/
│   ├── admin/
│   │   └── src/
│   └── mobile/
├── package.json
├── pnpm-lock.yaml
└── pnpm-workspace.yaml
```

## Database Design

The application uses PostgreSQL with Prisma ORM.

Core entities:

- **User:** Customer and administrator accounts.
- **Brand:** Healthcare brands supported by the platform.
- **Assessment:** Customer assessment submissions.
- **CarePlan:** Care plans assigned to customers.
- **RoutineTask:** Activities associated with care plans.
- **RoutineCompletion:** Records of completed routine activities.

The database uses relational associations and constraints to maintain data consistency and prevent duplicate daily completion records.

## Backend API Modules

| Module | Responsibility |
|---|---|
| Auth | Registration, login, and JWT authentication |
| Users | Customer management and profiles |
| Brands | Brand management |
| Assessments | Assessment submission and retrieval |
| Care Plans | Care plan creation and retrieval |
| Routines | Routine management and completion |
| Analytics | Customer adherence and admin metrics |

### Important API Routes

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Register a customer |
| POST | `/auth/login` | Authenticate a user |
| GET | `/users` | Retrieve customers (admin only) |
| GET | `/users/:id` | Retrieve customer details (admin only) |
| POST | `/assessments` | Submit an assessment |
| GET | `/assessments` | Retrieve assessments |
| POST | `/care-plans` | Create a care plan (admin only) |
| GET | `/care-plans` | Retrieve care plans |
| POST | `/routines` | Create routine tasks (admin only) |
| GET | `/routines` | Retrieve customer routines |
| PATCH | `/routines/:id/complete` | Record routine completion |
| GET | `/analytics/admin-dashboard` | Retrieve admin dashboard statistics |

Protected routes require JWT authentication. Administrative operations enforce role-based authorization, and customer-specific resources use ownership checks.

## Getting Started

### Prerequisites

- Node.js
- pnpm
- PostgreSQL
- Git

### 1. Clone the repository

```bash
git clone https://github.com/falgunpatel12/HealthJourney.git
cd HealthJourney
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Configure environment variables

Copy the example environment file:

```bash
# Windows PowerShell
Copy-Item apps/api/.env.example apps/api/.env
```

Update `apps/api/.env` with your local PostgreSQL connection string and a secure JWT secret.

Required variables:

```env
DATABASE_URL="postgresql://USERNAME:PASSWORD@localhost:5432/healthjourney?schema=public"
JWT_SECRET="YOUR_SECURE_RANDOM_SECRET"
PORT=3000
CORS_ORIGIN="http://localhost:5173"
```

Never commit your actual `.env` file or share real credentials.

### 4. Set up and seed the database

Make sure PostgreSQL is running and the database exists.

From the repository root:

```bash
pnpm --filter api exec prisma migrate deploy
pnpm --filter api exec prisma generate
pnpm db:seed
```

The idempotent seed script creates a demo admin (`admin@healthjourney.com` / `Admin@12345`), a demo customer (`customer@healthjourney.com` / `Customer@12345`), a sample brand, assessment, care plan, and Day 1 routine tasks (override credentials via `SEED_ADMIN_PASSWORD` / `SEED_CUSTOMER_PASSWORD`).

### 5. Start the backend

Open a terminal:

```bash
pnpm dev:api
```

API URL: `http://localhost:3000`
Swagger UI: `http://localhost:3000/docs`

### 6. Start the admin dashboard

Open another terminal:

```bash
pnpm dev:admin
```

Admin dashboard: `http://localhost:5173`

### 7. Start the mobile app (Expo)

Copy `apps/mobile/.env.example` to `apps/mobile/.env` if needed (use your machine's LAN IP or `http://10.0.2.2:3000` for Android emulator):

```bash
pnpm --filter mobile start
```

### 8. Lint, build, and test

```bash
pnpm lint
pnpm build
pnpm --filter mobile typecheck
pnpm test
pnpm test:e2e
```

## Security

- Passwords are stored as salted `scrypt` hashes and verified with `timingSafeEqual`.
- JWT authentication protects private endpoints.
- Auth routes (`/auth/login`, `/auth/register`) are rate-limited using `@nestjs/throttler`.
- Role-based authorization (`UserRole` enum + `RolesGuard`) restricts administrative operations.
- Ownership checks protect customer-specific resources.
- Strict nested DTO validation (`ValidationPipe`) is applied to incoming requests.
- Environment variables are used for sensitive configuration. **Always override `SEED_ADMIN_PASSWORD` and `JWT_SECRET` in any deployed environment.**

## Development Status

| Component | Status |
|---|---|
| NestJS backend | Implemented |
| PostgreSQL and Prisma integration | Implemented |
| Authentication and authorization | Implemented |
| Brand and assessment APIs | Implemented |
| Care plan APIs | Implemented |
| Routine tracking APIs | Implemented |
| Customer adherence analytics | Implemented |
| Assessment scoring & plan recommendations | Implemented |
| Admin dashboard | Implemented (stats, search, brands, care plan & routine creation) |
| Customer management interface | Implemented |
| Swagger API documentation | Implemented (`/docs`) |
| Automated unit & e2e tests | Implemented (unit + Postgres e2e suite) |
| GitHub Actions CI | Implemented |
| React Native mobile app | Implemented (4 core customer screens) |
| Cloud deployment | Config ready (`render.yaml`, `apps/admin/vercel.json`) |

## Deployment

- **Backend + PostgreSQL (Render):** A [render.yaml](render.yaml) blueprint is included for deploying `apps/api` and a managed PostgreSQL database. Set `CORS_ORIGIN` to your deployed admin URL and override `SEED_ADMIN_PASSWORD` before running `pnpm db:seed`.
- **Admin Dashboard (Vercel):** Deploy `apps/admin` with root directory `apps/admin` and set `VITE_API_URL` to your deployed API URL.

## Future Improvements

- Deploy live demo URLs and attach screenshots / walkthrough video to this README.
- Add centralized logging and monitoring.
- Add end-to-end mobile assessment submission flow.

## Disclaimer

HealthJourney is an independent educational and portfolio project. It is not affiliated with Traya or any other healthcare company. It uses fictional demonstration data and is not intended to provide medical diagnosis or treatment.

## Author

**Falgun Patel**

Full-Stack Development | AI/ML | Software Engineering
