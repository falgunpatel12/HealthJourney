import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Phase 4 Care Plans, Recommendations & Scheduling (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let userAToken = '';
  let userBToken = '';
  let userAId = '';
  let userBId = '';

  const runId = Date.now();
  const userAEmail = `phase4-a-${runId}@example.com`;
  const userBEmail = `phase4-b-${runId}@example.com`;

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

    const regA = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Phase4 User A',
        email: userAEmail,
        password: 'Password123!',
      })
      .expect(201);

    const loginA = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: userAEmail, password: 'Password123!' })
      .expect(201);
    const bodyA = loginA.body as { accessToken: string; user?: { id: string } };
    userAToken = bodyA.accessToken;
    userAId =
      bodyA.user?.id ??
      (regA.body as { id?: string; user?: { id: string } }).user?.id ??
      (regA.body as { id?: string }).id ??
      '';

    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Phase4 User B',
        email: userBEmail,
        password: 'Password123!',
      })
      .expect(201);

    const loginB = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: userBEmail, password: 'Password123!' })
      .expect(201);
    const bodyB = loginB.body as { accessToken: string; user?: { id: string } };
    userBToken = bodyB.accessToken;
    userBId =
      bodyB.user?.id ??
      (regB.body as { id?: string; user?: { id: string } }).user?.id ??
      (regB.body as { id?: string }).id ??
      '';
  });

  afterAll(async () => {
    const userIds = [userAId, userBId].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.carePlanRecommendation.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.carePlan.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: userIds } },
      });
    }
    await app.close();
  });

  it('supports AI care plan generation, consent check, recommendations, daily scheduling, and ownership isolation', async () => {
    // 1. Unauthenticated access rejected
    await request(app.getHttpServer())
      .post('/care-plans/generate')
      .send({ goal: 'Improve sleep' })
      .expect(401);

    // 2. Generate personalized AI care plan
    const genRes = await request(app.getHttpServer())
      .post('/care-plans/generate')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        goal: 'Improve sleep consistency and manage stress',
        durationDays: 5,
        clientRequestId: `e2e-gen-${runId}`,
      })
      .expect(201);

    const planId = (genRes.body as { carePlan: { id: string } }).carePlan.id;
    expect(planId).toBeTruthy();

    // 3. Duplicate clientRequestId replays safely
    const replayRes = await request(app.getHttpServer())
      .post('/care-plans/generate')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        goal: 'Improve sleep consistency and manage stress',
        durationDays: 5,
        clientRequestId: `e2e-gen-${runId}`,
      })
      .expect(201);
    expect((replayRes.body as { replayed: boolean }).replayed).toBe(true);

    // 4. Replacing active plan without consent returns 409
    await request(app.getHttpServer())
      .post('/care-plans/generate')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ goal: 'Another goal', replaceExisting: false })
      .expect(409);

    // 5. Cross-user access is blocked
    await request(app.getHttpServer())
      .get(`/care-plans/${planId}/schedule`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    // 6. Retrieve schedule & today's activities
    const scheduleRes = await request(app.getHttpServer())
      .get(`/care-plans/${planId}/schedule`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(
      (scheduleRes.body as { summary: { total: number } }).summary.total,
    ).toBe(5);

    const todayRes = await request(app.getHttpServer())
      .get(`/care-plans/${planId}/activities/today`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    const todayActivities = (
      todayRes.body as { activities: { id: string }[] }
    ).activities;
    expect(todayActivities.length).toBeGreaterThanOrEqual(1);

    const actId = todayActivities[0].id;

    // 7. Complete activity idempotently & reject invalid skip transition
    const completeRes = await request(app.getHttpServer())
      .patch(`/care-plans/activities/${actId}/complete`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ feedback: 'Felt rested' })
      .expect(200);
    expect((completeRes.body as { status: string }).status).toBe('COMPLETED');

    await request(app.getHttpServer())
      .patch(`/care-plans/activities/${actId}/complete`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ feedback: 'Felt rested' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/care-plans/activities/${actId}/skip`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({})
      .expect(400);

    // 7b. Reschedule another pending activity & enforce ownership
    const allActivities = (
      await request(app.getHttpServer())
        .get(`/care-plans/${planId}/activities?status=PENDING`)
        .set('Authorization', `Bearer ${userAToken}`)
        .expect(200)
    ).body as Array<{ id: string; scheduledDate: string }>;

    if (allActivities.length > 0) {
      const pendingAct = allActivities[0];
      const nextDay = new Date(
        new Date(pendingAct.scheduledDate).getTime() + 86_400_000,
      ).toISOString();

      await request(app.getHttpServer())
        .patch(`/care-plans/activities/${pendingAct.id}/reschedule`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ scheduledDate: nextDay })
        .expect(404);

      const reschedRes = await request(app.getHttpServer())
        .patch(`/care-plans/activities/${pendingAct.id}/reschedule`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          scheduledDate: nextDay,
          scheduledTime: '08:30',
          feedback: 'Shifted to morning',
        })
        .expect(200);
      expect((reschedRes.body as { scheduledTime: string }).scheduledTime).toBe(
        '08:30',
      );
    }

    // 8. Generate & list recommendations
    const recRes = await request(app.getHttpServer())
      .post('/care-plans/recommendations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        goals: ['Better sleep and stress recovery'],
        preferredCategories: ['SLEEP', 'STRESS'],
      })
      .expect(201);
    expect(
      (recRes.body as { recommendations: unknown[] }).recommendations.length,
    ).toBeGreaterThanOrEqual(3);

    const listRecRes = await request(app.getHttpServer())
      .get('/care-plans/recommendations')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(
      (listRecRes.body as { recommendations: unknown[] }).recommendations.length,
    ).toBeGreaterThanOrEqual(3);

    // 9. Care Plan progress & summary + cross-user isolation
    const progressRes = await request(app.getHttpServer())
      .get(`/care-plans/${planId}/progress`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((progressRes.body as { overall: { completed: number } }).overall.completed).toBe(1);

    await request(app.getHttpServer())
      .get(`/care-plans/${planId}/progress`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    const summaryRes = await request(app.getHttpServer())
      .get('/care-plans/progress/summary')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((summaryRes.body as { totalPlans: number }).totalPlans).toBeGreaterThanOrEqual(1);

    // 10. Adaptive feedback, adjustment suggestions, and accept/reject workflow
    await request(app.getHttpServer())
      .patch(`/care-plans/activities/${actId}/feedback`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        feedbackType: 'TOO_DIFFICULT',
        feedback: 'Felt too intense for morning',
      })
      .expect(200);

    const analyzeRes = await request(app.getHttpServer())
      .post(`/care-plans/${planId}/adjustments/analyze`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({})
      .expect(201);
    const generatedAdjustments = (
      analyzeRes.body as { generated: Array<{ id: string }> }
    ).generated;
    expect(generatedAdjustments.length).toBeGreaterThanOrEqual(1);

    const adjId = generatedAdjustments[0].id;
    await request(app.getHttpServer())
      .patch(`/care-plans/adjustments/${adjId}/accept`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({})
      .expect(404);

    const acceptRes = await request(app.getHttpServer())
      .patch(`/care-plans/adjustments/${adjId}/accept`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ decisionNote: 'Confirmed shorter duration' })
      .expect(200);
    expect(
      (acceptRes.body as { adjustment: { status: string } }).adjustment.status,
    ).toBe('ACCEPTED');
  });
});
