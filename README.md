# HealthJourney — Personalized Healthcare Management Platform

HealthJourney is a full-stack healthcare management platform designed to demonstrate personalized customer journeys, assessments, care plans, daily routine tracking, and administrative analytics.

The platform uses a modular backend architecture with a customer-facing mobile application and an administrative dashboard.

> **Project status:** Core backend APIs and admin dashboard implemented. Mobile application development and deployment are planned next.

## Features

### Customer Management
- Customer registration and authentication.
- Secure password hashing.
- Role-based access control.
- Customer profile management.

### Assessments
- Submit personalized assessments.
- Associate assessments with healthcare brands.
- Track assessment status and submission history.
- Store structured assessment responses.

### Care Plan Management
- Create personalized care plans.
- Assign plans to customers and brands.
- Manage plan duration and status.
- Create routine tasks associated with care plans.

### Daily Routine Tracking
- Retrieve customer-specific routine tasks.
- Track morning and other routine activities.
- Record daily task completions.
- Prevent duplicate completion records for the same task and date.

### Admin Dashboard
- Admin authentication.
- Dashboard analytics and platform statistics.
- Customer listing and search.
- Individual customer details.
- Assessment and care plan history.
- Routine completion information.

## Technology Stack

| Layer | Technology |
|---|---|
| Backend | NestJS, Node.js, TypeScript |
| Admin Dashboard | React, Vite, TypeScript |
| Mobile Application | React Native, Expo |
| Database | PostgreSQL |
| ORM | Prisma |
| Authentication | JWT, Passport |
| Password Security | Node.js crypto (scrypt) |
| HTTP Client | Axios |
| Package Manager | pnpm |

## Architecture

HealthJourney follows a modular monolithic architecture.

```text
HealthJourney
│
├── apps/
│   ├── api/                 # NestJS backend
│   │   └── src/
│   │       ├── auth/
│   │       ├── users/
│   │       ├── brands/
│   │       ├── assessments/
│   │       ├── care-plans/
│   │       ├── routines/
│   │       ├── analytics/
│   │       └── prisma/
│   │
│   ├── admin/               # React admin dashboard
│   │   └── src/
│   │       ├── components/
│   │       └── services/
│   │
│   └── mobile/              # Expo customer application
│
├── packages/                # Shared packages
├── docs/                    # Project documentation
├── package.json
└── pnpm-workspace.yaml
```

## Database Design

The application uses PostgreSQL with Prisma ORM.

Core entities:

- **User:** Customer and administrator accounts.
- **Brand:** Healthcare brands supported by the platform.
- **Assessment:** Customer assessment submissions.
- **CarePlan:** Personalized care plans assigned to customers.
- **RoutineTask:** Tasks associated with care plans.
- **RoutineCompletion:** Daily completion records for routine tasks.

Relationships connect customers, brands, assessments, care plans, routine tasks, and completion records.

## API Modules

| Module | Responsibility |
|---|---|
| Auth | Registration, login and JWT authentication |
| Users | Customer management and profiles |
| Brands | Healthcare brand management |
| Assessments | Assessment submission and retrieval |
| Care Plans | Care plan creation and retrieval |
| Routines | Routine task management and completion |
| Analytics | Customer adherence and admin dashboard metrics |

### Important API Routes

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Register a customer |
| POST | `/auth/login` | Authenticate a user |
| GET | `/users` | Retrieve customers (admin only) |
| GET | `/users/:id` | Retrieve customer details (admin only) |
| POST | `/assessments` | Submit an assessment |
| GET | `/assessments` | Retrieve customer assessments |
| POST | `/care-plans` | Create a care plan (admin only) |
| GET | `/care-plans` | Retrieve customer care plans |
| POST | `/routines` | Create routine tasks (admin only) |
| GET | `/routines` | Retrieve customer routines |
| PATCH | `/routines/:id/complete` | Record routine completion |
| GET | `/analytics/admin-dashboard` | Retrieve admin dashboard statistics |

All protected routes require JWT authentication. Administrative operations enforce role-based access.

## Getting Started

### Prerequisites

Install the following:

- Node.js
- pnpm
- PostgreSQL
- Git

### 1. Clone the repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd healthjourney
```

Replace `YOUR_GITHUB_REPOSITORY_URL` with your actual repository URL.

### 2. Install dependencies

```bash
pnpm install
```

### 3. Configure environment variables

Create an `.env` file in `apps/api`.

Example:

```env
DATABASE_URL="postgresql://USERNAME:PASSWORD@localhost:5432/healthjourney?schema=public"
JWT_SECRET="REPLACE_WITH_A_SECURE_RANDOM_SECRET"
```

Use your own local PostgreSQL credentials and a secure JWT secret. Never commit `.env` files or real credentials.

### 4. Set up the database

From the `apps/api` directory:

```bash
pnpm exec prisma migrate deploy
pnpm exec prisma generate
```

For local development when creating new migrations:

```bash
pnpm exec prisma migrate dev
```

### 5. Start the backend

From the repository root:

```bash
pnpm --filter api start:dev
```

Backend:

`http://localhost:3000`

### 6. Start the admin dashboard

Open another terminal:

```bash
pnpm --filter admin dev
```

Admin dashboard:

`http://localhost:5173`

### 7. Start the mobile application

Open another terminal:

```bash
pnpm --filter mobile start
```

Follow the Expo instructions to run the mobile application on a supported device or emulator.

## Security

- Passwords are stored as salted scrypt hashes.
- JWT-based authentication protects private endpoints.
- Role-based authorization restricts administrative operations.
- Customer-specific resources enforce ownership checks.
- Sensitive credentials are stored in environment variables.

## Current Development Status

| Component | Status |
|---|---|
| NestJS backend setup | Implemented |
| PostgreSQL and Prisma integration | Implemented |
| Authentication and authorization | Implemented |
| Brand management APIs | Implemented |
| Assessment APIs | Implemented |
| Care plan APIs | Implemented |
| Routine tracking APIs | Implemented |
| Analytics APIs | Implemented |
| Admin dashboard | Implemented |
| Customer management interface | Implemented |
| Mobile application | Planned / in development |
| Automated test suite | Further testing planned |
| Cloud deployment | Planned |

## Future Improvements

- Complete the customer-facing mobile application.
- Add automated unit and integration tests.
- Improve analytics with weekly adherence visualizations.
- Add brand management and brand switching in the admin dashboard.
- Introduce centralized logging and monitoring.
- Deploy the backend, database, and frontend applications.
- Add API documentation using Swagger.

## Disclaimer

HealthJourney is an independent educational and portfolio project. It is not affiliated with Traya or any other healthcare company. It uses fictional demonstration data and is not intended to provide medical diagnosis or treatment.

## Author

**Falgun Patel**

Full-Stack Development | AI/ML | Software Engineering