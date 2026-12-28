import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

describe('HealthJourney API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const adminEmail = `e2e-admin-${suffix}@healthjourney.test`;
  const customerEmail = `e2e-customer-${suffix}@healthjourney.test`;
  const password = 'TestPassword@123';
  const brandSlug = `e2e-brand-${suffix}`;

  let adminId = '';
  let customerId = '';
  let brandId = '';
  let carePlanId = '';
  let routineTaskId = '';
  let assessmentId = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma) {
      if (routineTaskId) {
        await prisma.routineCompletion.deleteMany({
          where: { routineTaskId },
        });
        await prisma.routineTask.deleteMany({
          where: { id: routineTaskId },
        });
      }
      if (carePlanId) {
        await prisma.carePlan.deleteMany({ where: { id: carePlanId } });
      }
      if (assessmentId) {
        await prisma.assessment.deleteMany({ where: { id: assessmentId } });
      }
      if (brandId) {
        await prisma.brand.deleteMany({ where: { id: brandId } });
      }
      const userIds = [customerId, adminId].filter(Boolean);
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    }

    if (app) {
      await app.close();
    }
  });

  it('GET / returns Hello World!', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('runs auth, RBAC, brand, assessment, care plan, routine, and adherence flow', async () => {
    // 1. Validation check on register
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Bad', email: 'not-an-email', password: '123' })
      .expect(400);

    // 2. Register customer and admin accounts
    const custRegRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'E2E Customer',
        email: customerEmail,
        password,
      })
      .expect(201);
    customerId = (custRegRes.body as { user: { id: string } }).user.id;

    const adminRegRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'E2E Admin',
        email: adminEmail,
        password,
      })
      .expect(201);
    adminId = (adminRegRes.body as { user: { id: string } }).user.id;

    await prisma.user.update({
      where: { id: adminId },
      data: { role: 'ADMIN' },
    });

    // 3. Log in as both users
    const custLoginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: customerEmail, password })
      .expect(201);
    const customerToken = (custLoginRes.body as { accessToken: string })
      .accessToken;

    const adminLoginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: adminEmail, password })
      .expect(201);
    const adminToken = (adminLoginRes.body as { accessToken: string })
      .accessToken;

    // 4. Customer cannot access admin routes
    await request(app.getHttpServer())
      .post('/brands')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ name: 'Unauthorized Brand', slug: `${brandSlug}-unauth` })
      .expect(403);

    await request(app.getHttpServer())
      .get('/analytics/admin-dashboard')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    // 5. Admin lists customers (paginated, excludes admins)
    const usersListRes = await request(app.getHttpServer())
      .get('/users?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const usersPage = usersListRes.body as {
      data: { id: string; role: string }[];
      meta: { total: number; page: number; limit: number; totalPages: number };
    };
    expect(usersPage.meta.page).toBe(1);
    expect(usersPage.data.every((u) => u.role === 'CUSTOMER')).toBe(true);

    // 6. Admin creates brand and assigns care plan WITH initial daily routine task in one transaction
    const brandRes = await request(app.getHttpServer())
      .post('/brands')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'E2E Wellness Brand',
        slug: brandSlug,
        description: 'Automated e2e test brand',
      })
      .expect(201);
    brandId = (brandRes.body as { id: string }).id;

    const carePlanRes = await request(app.getHttpServer())
      .post('/care-plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        userId: customerId,
        brandId,
        title: 'E2E 30-Day Plan',
        durationDays: 30,
        tasks: [
          {
            title: 'Morning Hydration',
            dayNumber: 1,
            recurrence: 'DAILY',
            timeOfDay: 'MORNING',
          },
        ],
      })
      .expect(201);
    const createdPlan = carePlanRes.body as {
      id: string;
      routineTasks: { id: string }[];
    };
    carePlanId = createdPlan.id;
    routineTaskId = createdPlan.routineTasks[0].id;

    // 7. Customer submits structured assessment & receives score + recommended plan + cached explanation
    const assessmentRes = await request(app.getHttpServer())
      .post('/assessments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        brandId,
        answers: {
          sleepHours: 6,
          stressLevel: 'high',
          hairFallStage: 'moderate',
          dietQuality: 'irregular',
          scalpCondition: 'dandruff',
        },
      })
      .expect(201);
    const createdAssessment = assessmentRes.body as {
      id: string;
      score: number;
      severity: string;
      explanation: string | null;
      recommendedPlan: { title: string; durationDays: number };
    };
    assessmentId = createdAssessment.id;
    expect(createdAssessment.score).toBe(72);
    expect(createdAssessment.severity).toBe('HIGH');
    expect(createdAssessment.recommendedPlan.durationDays).toBe(45);
    expect(createdAssessment.explanation).toBeTruthy();

    // 8. Customer asks Care Coach assistant (wellness question + red-flag gate)
    const redFlagRes = await request(app.getHttpServer())
      .post('/assistant/ask')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ question: 'What dosage of minoxidil should I take?' })
      .expect(201);
    expect((redFlagRes.body as { outcome: string }).outcome).toBe('RED_FLAG');

    const coachRes = await request(app.getHttpServer())
      .post('/assistant/ask')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ question: 'How does sleep schedule support recovery?' })
      .expect(201);
    expect((coachRes.body as { outcome: string }).outcome).toBe('ANSWERED');
    expect((coachRes.body as { sources: unknown[] }).sources.length).toBeGreaterThan(0);

    // 9. Customer fetches today's routine and completes it twice (idempotent)
    const routinesListRes = await request(app.getHttpServer())
      .get('/routines')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    const routines = routinesListRes.body as { id: string }[];
    expect(routines.some((t) => t.id === routineTaskId)).toBe(true);

    await request(app.getHttpServer())
      .patch(`/routines/${routineTaskId}/complete`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/routines/${routineTaskId}/complete`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    // 10. Adherence reflects 100% completion for today
    const adherenceRes = await request(app.getHttpServer())
      .get('/analytics/adherence')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(adherenceRes.body).toEqual({
      totalTasks: 1,
      completedTasks: 1,
      pendingTasks: 0,
      adherenceRate: 100,
    });

    // 11. Admin pauses and resumes care plan
    await request(app.getHttpServer())
      .patch(`/care-plans/${carePlanId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PAUSED' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/care-plans/${carePlanId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
  });
});
