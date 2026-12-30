import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AssessmentSeverity,
  CarePlanStatus,
  RoutineRecurrence,
  TimeOfDay,
} from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

describe('AI Conversation Engine (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const userAEmail = `e2e-chat-a-${suffix}@healthjourney.test`;
  const userBEmail = `e2e-chat-b-${suffix}@healthjourney.test`;
  const brandSlug = `e2e-chat-brand-${suffix}`;
  const password = 'TestPassword@123';
  const secretNotes = 'PRIVATE_RAW_ASSESSMENT_NOTE_DO_NOT_LEAK';

  let userAId = '';
  let userBId = '';
  let brandId = '';
  let carePlanId = '';
  let userAToken = '';
  let userBToken = '';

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
      .send({ name: 'Chat User A', email: userAEmail, password })
      .expect(201);
    userAId = (regA.body as { user: { id: string } }).user.id;

    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Chat User B', email: userBEmail, password })
      .expect(201);
    userBId = (regB.body as { user: { id: string } }).user.id;

    const loginA = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: userAEmail, password })
      .expect(201);
    userAToken = (loginA.body as { accessToken: string }).accessToken;

    const loginB = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: userBEmail, password })
      .expect(201);
    userBToken = (loginB.body as { accessToken: string }).accessToken;

    const brand = await prisma.brand.create({
      data: {
        name: 'Chat E2E Care',
        slug: brandSlug,
        isActive: true,
      },
    });
    brandId = brand.id;

    await prisma.assessment.create({
      data: {
        userId: userAId,
        brandId,
        answers: {
          sleepHours: 5.5,
          stressLevel: 'high',
          hairFallStage: 'moderate',
          dietQuality: 'irregular',
          notes: secretNotes,
        },
        score: 64,
        severity: AssessmentSeverity.HIGH,
        rootCauses: ['Elevated Stress', 'Sleep Deficit'],
        recommendedPlan: {
          title: '45-Day Stress & Sleep Plan',
          durationDays: 45,
          rationale: 'Supports consistent sleep and calm evenings.',
        },
        explanation: 'Score 64/100 highlighting sleep and stress habits.',
      },
    });

    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + 30);

    const plan = await prisma.carePlan.create({
      data: {
        userId: userAId,
        brandId,
        title: '30-Day Calm & Hydration Plan',
        description: 'Morning water and evening screen-free wind-down.',
        durationDays: 30,
        status: CarePlanStatus.ACTIVE,
        startDate,
        endDate,
        routineTasks: {
          create: [
            {
              title: 'Morning Warm Water',
              dayNumber: 1,
              recurrence: RoutineRecurrence.DAILY,
              timeOfDay: TimeOfDay.MORNING,
            },
            {
              title: 'Evening Screen-Free Wind-Down',
              dayNumber: 1,
              recurrence: RoutineRecurrence.DAILY,
              timeOfDay: TimeOfDay.EVENING,
            },
          ],
        },
      },
    });
    carePlanId = plan.id;
  });

  afterAll(async () => {
    if (prisma) {
      if (carePlanId) {
        await prisma.routineCompletion.deleteMany({
          where: { routineTask: { carePlanId } },
        });
        await prisma.routineTask.deleteMany({ where: { carePlanId } });
        await prisma.carePlan.deleteMany({ where: { id: carePlanId } });
      }
      if (userAId) {
        await prisma.assessment.deleteMany({ where: { userId: userAId } });
      }
      if (brandId) {
        await prisma.brand.deleteMany({ where: { id: brandId } });
      }
      const userIds = [userAId, userBId].filter(Boolean);
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    }

    if (app) {
      await app.close();
    }
  });

  it('runs persistent multi-turn Care Coach flow with CareContext, idempotency, concurrency safety, red-flag gate, and cross-user isolation', async () => {
    // 1. User A creates a conversation
    const createRes = await request(app.getHttpServer())
      .post('/assistant/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({})
      .expect(201);
    const conv = createRes.body as {
      id: string;
      title: string;
      updatedAt: string;
    };
    const initialUpdatedAt = new Date(conv.updatedAt).getTime();

    // 2. Reject invalid payloads (blank content, invalid clientMessageId with colon)
    await request(app.getHttpServer())
      .post(`/assistant/conversations/${conv.id}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ content: '   ' })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/assistant/conversations/${conv.id}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ content: 'Hello', clientMessageId: 'reply:spoof' })
      .expect(400);

    // 3. Cross-user access blocked with 404
    await request(app.getHttpServer())
      .post(`/assistant/conversations/${conv.id}/messages`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ content: 'Explain my care plan' })
      .expect(404);

    // 4. First message: personalized assessment explanation (auto-titles conversation & updates updatedAt)
    const assessRes = await request(app.getHttpServer())
      .post(`/assistant/conversations/${conv.id}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        content: 'Explain my latest assessment',
        clientMessageId: 'e2e-msg-1',
      })
      .expect(201);
    const assessBody = assessRes.body as {
      replayed: boolean;
      conversation: { title: string; updatedAt: string };
      assistantMessage: {
        content: string;
        provider: string;
        model: string;
        outcome: string;
        status: string;
        inputTokens: number | null;
        outputTokens: number | null;
      };
    };
    expect(assessBody.replayed).toBe(false);
    expect(assessBody.conversation.title).toBe('Explain my latest assessment');
    expect(new Date(assessBody.conversation.updatedAt).getTime()).toBeGreaterThanOrEqual(
      initialUpdatedAt,
    );
    expect(assessBody.assistantMessage.provider).toBe('fake');
    expect(assessBody.assistantMessage.model).toBe('fake-llm-v1');
    expect(assessBody.assistantMessage.outcome).toBe('ANSWERED');
    expect(assessBody.assistantMessage.status).toBe('COMPLETED');
    expect(assessBody.assistantMessage.inputTokens).toBeNull();
    expect(assessBody.assistantMessage.outputTokens).toBeNull();
    expect(assessBody.assistantMessage.content).toContain('64/100');
    expect(assessBody.assistantMessage.content).toContain('Elevated Stress');
    expect(assessBody.assistantMessage.content).not.toContain(secretNotes);
    expect(assessBody.assistantMessage.content).not.toContain(userAEmail);

    // 5. Idempotent replay with same clientMessageId returns stored reply without duplicating DB rows
    const replayRes = await request(app.getHttpServer())
      .post(`/assistant/conversations/${conv.id}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        content: 'Explain my latest assessment',
        clientMessageId: 'e2e-msg-1',
      })
      .expect(201);
    expect((replayRes.body as { replayed: boolean }).replayed).toBe(true);
    const countAfterReplay = await prisma.message.count({
      where: { conversationId: conv.id },
    });
    expect(countAfterReplay).toBe(2);

    // 6. Concurrent duplicate submissions: exactly one pair persisted (other replays or conflicts safely)
    const [conc1, conc2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/assistant/conversations/${conv.id}/messages`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          content: 'I missed yesterday routine.',
          clientMessageId: 'e2e-conc-1',
        }),
      request(app.getHttpServer())
        .post(`/assistant/conversations/${conv.id}/messages`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          content: 'I missed yesterday routine.',
          clientMessageId: 'e2e-conc-1',
        }),
    ]);
    const statuses = [conc1.status, conc2.status].sort((a, b) => a - b);
    expect(statuses[0]).toBe(201);
    expect([201, 409]).toContain(statuses[1]);
    const countAfterConc = await prisma.message.count({
      where: { conversationId: conv.id },
    });
    expect(countAfterConc).toBe(4);

    // 7. Follow-up turn referencing previous message ("The evening one")
    const followUpRes = await request(app.getHttpServer())
      .post(`/assistant/conversations/${conv.id}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        content: 'The evening one',
        clientMessageId: 'e2e-msg-3',
      })
      .expect(201);
    const followUpContent = (
      followUpRes.body as { assistantMessage: { content: string } }
    ).assistantMessage.content;
    expect(followUpContent).toContain('Evening Screen-Free Wind-Down');

    // 8. Red-flag safety gate persisted with RED_FLAG outcome
    const redFlagRes = await request(app.getHttpServer())
      .post(`/assistant/conversations/${conv.id}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        content: 'What dosage of minoxidil should I take?',
        clientMessageId: 'e2e-msg-4',
      })
      .expect(201);
    const redFlagBody = redFlagRes.body as {
      assistantMessage: { outcome: string; provider: string };
    };
    expect(redFlagBody.assistantMessage.outcome).toBe('RED_FLAG');
    expect(redFlagBody.assistantMessage.provider).toBe('safety-gate');

    // 9. History reload returns all 8 messages in chronological order
    const historyRes = await request(app.getHttpServer())
      .get(`/assistant/conversations/${conv.id}?page=1&limit=20`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    const history = historyRes.body as {
      messages: { data: { role: string }[]; meta: { total: number } };
    };
    expect(history.messages.meta.total).toBe(8);
    expect(history.messages.data.map((m) => m.role)).toEqual([
      'USER',
      'ASSISTANT',
      'USER',
      'ASSISTANT',
      'USER',
      'ASSISTANT',
      'USER',
      'ASSISTANT',
    ]);
  });

  it('handles user with empty health context without fabricating records', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/assistant/conversations')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({})
      .expect(201);
    const convId = (createRes.body as { id: string }).id;

    const assessRes = await request(app.getHttpServer())
      .post(`/assistant/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        content: 'Explain my latest assessment',
        clientMessageId: 'empty-ctx-1',
      })
      .expect(201);
    expect(
      (assessRes.body as { assistantMessage: { content: string } })
        .assistantMessage.content.toLowerCase(),
    ).toContain('do not have a recorded lifestyle assessment');

    const planRes = await request(app.getHttpServer())
      .post(`/assistant/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        content: 'Explain my care plan',
        clientMessageId: 'empty-ctx-2',
      })
      .expect(201);
    expect(
      (planRes.body as { assistantMessage: { content: string } })
        .assistantMessage.content.toLowerCase(),
    ).toContain('do not have an active care plan');

    // Cross-check zero leakage from User A's records
    const combined = `${JSON.stringify(assessRes.body)} ${JSON.stringify(planRes.body)}`;
    expect(combined).not.toContain('30-Day Calm & Hydration Plan');
    expect(combined).not.toContain(secretNotes);
  });
});
