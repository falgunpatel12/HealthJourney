# HealthJourney - Personalized Care Management Platform

HealthJourney is an independent full-stack portfolio project that demonstrates how a personalized care-management platform can manage customer assessments, care plans, daily routines, and adherence analytics.

The platform includes a NestJS REST API, a React-based administrative dashboard, and a PostgreSQL database. It demonstrates authentication, role-based authorization, resource ownership, and customer routine tracking.

> **Project status:** Core backend APIs, customer workflows, and the administrative dashboard are implemented. The React Native mobile workspace is currently a starter implementation.

## Features

### Authentication and Authorization
- Customer registration and login.
- Password hashing using Node.js `scrypt`.
- JWT-based authentication.
- Role-based access control for administrative operations.
- Protected API endpoints.

### Customer Assessments
- Submit customer assessments.
- Associate assessments with healthcare brands.
- Store structured assessment responses.
- Retrieve assessment history.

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

### Analytics
- Customer adherence metrics.
- Weekly adherence summaries.
- Administrative dashboard statistics.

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

### 7. Lint, build, and test

```bash
pnpm lint
pnpm build
pnpm test
pnpm test:e2e
```

## Security

- Passwords are stored as salted `scrypt` hashes.
- JWT authentication protects private endpoints.
- Role-based authorization restricts administrative operations.
- Ownership checks protect customer-specific resources.
- DTO validation is applied to incoming requests.
- Environment variables are used for sensitive configuration.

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
| Admin dashboard | Implemented (stats, search, brand & care plan management) |
| Customer management interface | Implemented |
| Swagger API documentation | Implemented (`/docs`) |
| Automated unit & e2e tests | Implemented (unit + Postgres e2e suite) |
| GitHub Actions CI | Implemented |
| React Native mobile workspace | Starter implementation |
| Cloud deployment | Planned |

## Future Improvements

- Build out the customer-facing mobile application.
- Add rate limiting (`@nestjs/throttler`) and centralized logging/monitoring.
- Deploy the backend, database, and frontend applications.

## Disclaimer

HealthJourney is an independent educational and portfolio project. It is not affiliated with Traya or any other healthcare company. It uses fictional demonstration data and is not intended to provide medical diagnosis or treatment.

## Author

**Falgun Patel**

Full-Stack Development | AI/ML | Software Engineering
