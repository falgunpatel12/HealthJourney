import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { MessageRole, MessageStatus } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

describe('Assistant Conversations API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const userAEmail = `e2e-conv-a-${suffix}@healthjourney.test`;
  const userBEmail = `e2e-conv-b-${suffix}@healthjourney.test`;
  const password = 'TestPassword@123';

  let userAId = '';
  let userBId = '';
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
      .send({ name: 'Conv User A', email: userAEmail, password })
      .expect(201);
    userAId = (regA.body as { user: { id: string } }).user.id;

    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Conv User B', email: userBEmail, password })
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
  });

  afterAll(async () => {
    if (prisma) {
      const userIds = [userAId, userBId].filter(Boolean);
      if (userIds.length > 0) {
        // Cascades to Conversation and Message rows
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    }

    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated requests to all conversation endpoints', async () => {
    const fakeId = '00000000-0000-4000-8000-000000000001';

    await request(app.getHttpServer())
      .post('/assistant/conversations')
      .send({})
      .expect(401);

    await request(app.getHttpServer())
      .get('/assistant/conversations')
      .expect(401);

    await request(app.getHttpServer())
      .get(`/assistant/conversations/${fakeId}`)
      .expect(401);

    await request(app.getHttpServer())
      .patch(`/assistant/conversations/${fakeId}`)
      .send({ title: 'Updated' })
      .expect(401);

    await request(app.getHttpServer())
      .delete(`/assistant/conversations/${fakeId}`)
      .expect(401);
  });

  it('supports create, default/custom title, pagination, sorting, preview, chronological messages, rename, delete cascade, and strict ownership isolation', async () => {
    // Reject spoofed userId in request body (whitelist + forbidNonWhitelisted)
    await request(app.getHttpServer())
      .post('/assistant/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Spoofed', userId: userBId })
      .expect(400);

    // Reject invalid title inputs
    await request(app.getHttpServer())
      .post('/assistant/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: '   ' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/assistant/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'x'.repeat(121) })
      .expect(400);

    // Create default-title and custom-title conversations for User A
    const convDefaultRes = await request(app.getHttpServer())
      .post('/assistant/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({})
      .expect(201);
    const convDefault = convDefaultRes.body as {
      id: string;
      title: string;
      createdAt: string;
      updatedAt: string;
    };
    expect(convDefault.title).toBe('New conversation');
    expect(convDefault).not.toHaveProperty('userId');

    const convCustomRes = await request(app.getHttpServer())
      .post('/assistant/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: '  Sleep Routine  ' })
      .expect(201);
    const convCustom = convCustomRes.body as { id: string; title: string };
    expect(convCustom.title).toBe('Sleep Routine');

    // Create a third conversation for User A to verify pagination and updatedAt sorting
    const convThirdRes = await request(app.getHttpServer())
      .post('/assistant/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Nutrition Tips' })
      .expect(201);
    const convThird = convThirdRes.body as { id: string; title: string };

    // Explicitly set deterministic updatedAt ordering
    await prisma.conversation.update({
      where: { id: convDefault.id },
      data: { updatedAt: new Date('2026-12-30T08:00:00.000Z') },
    });
    await prisma.conversation.update({
      where: { id: convCustom.id },
      data: { updatedAt: new Date('2026-12-30T10:00:00.000Z') },
    });
    await prisma.conversation.update({
      where: { id: convThird.id },
      data: { updatedAt: new Date('2026-12-30T09:00:00.000Z') },
    });

    // Seed chronological messages directly in DB to verify ordering & preview
    await prisma.message.createMany({
      data: [
        {
          conversationId: convCustom.id,
          role: MessageRole.USER,
          content: 'How does sleep affect my routine?',
          status: MessageStatus.COMPLETED,
          createdAt: new Date('2026-12-30T09:50:00.000Z'),
        },
        {
          conversationId: convCustom.id,
          role: MessageRole.ASSISTANT,
          content:
            'Consistent sleep of 7 to 8 hours per night supports daily recovery and steady habits.',
          status: MessageStatus.COMPLETED,
          outcome: 'ANSWERED',
          disclaimer: 'General wellness information only.',
          createdAt: new Date('2026-12-30T09:51:00.000Z'),
        },
        {
          conversationId: convCustom.id,
          role: MessageRole.USER,
          content: 'What about evening screen habits?',
          status: MessageStatus.COMPLETED,
          createdAt: new Date('2026-12-30T09:52:00.000Z'),
        },
      ],
    });

    // Invalid pagination rejected
    for (const qs of ['page=0', 'page=-1', 'page=abc', 'limit=0', 'limit=101', 'limit=1.5']) {
      await request(app.getHttpServer())
        .get(`/assistant/conversations?${qs}`)
        .set('Authorization', `Bearer ${userAToken}`)
        .expect(400);
    }

    // List User A conversations page 1 (limit 2) -> sorted updatedAt DESC
    const listPage1Res = await request(app.getHttpServer())
      .get('/assistant/conversations?page=1&limit=2')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    const listPage1 = listPage1Res.body as {
      data: {
        id: string;
        title: string;
        messageCount: number;
        lastMessage: { role: string; preview: string } | null;
      }[];
      meta: { total: number; page: number; limit: number; totalPages: number };
    };
    expect(listPage1.meta).toEqual({
      total: 3,
      page: 1,
      limit: 2,
      totalPages: 2,
    });
    expect(listPage1.data.map((c) => c.id)).toEqual([
      convCustom.id,
      convThird.id,
    ]);
    expect(listPage1.data[0].messageCount).toBe(3);
    expect(listPage1.data[0].lastMessage?.preview).toBe(
      'What about evening screen habits?',
    );
    expect(listPage1.data[1].messageCount).toBe(0);
    expect(listPage1.data[1].lastMessage).toBeNull();

    // List page 2
    const listPage2Res = await request(app.getHttpServer())
      .get('/assistant/conversations?page=2&limit=2')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    const listPage2 = listPage2Res.body as { data: { id: string }[] };
    expect(listPage2.data.map((c) => c.id)).toEqual([convDefault.id]);

    // Pagination beyond last page returns empty data with accurate meta
    const listBeyondRes = await request(app.getHttpServer())
      .get('/assistant/conversations?page=99&limit=2')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(listBeyondRes.body).toEqual({
      data: [],
      meta: { total: 3, page: 99, limit: 2, totalPages: 2 },
    });

    // User B list does NOT include User A's conversations
    const userBListRes = await request(app.getHttpServer())
      .get('/assistant/conversations')
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect((userBListRes.body as { data: unknown[] }).data).toEqual([]);

    // Invalid UUID returns 400
    await request(app.getHttpServer())
      .get('/assistant/conversations/not-a-uuid')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(400);

    // Invalid message pagination returns 400
    await request(app.getHttpServer())
      .get(`/assistant/conversations/${convCustom.id}?page=0`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(400);

    // Get conversation with paginated chronological messages
    const detailRes = await request(app.getHttpServer())
      .get(`/assistant/conversations/${convCustom.id}?page=1&limit=2`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    const detail = detailRes.body as {
      id: string;
      messages: {
        data: { role: string; content: string }[];
        meta: { total: number; page: number; limit: number; totalPages: number };
      };
    };
    expect(detail.messages.meta).toEqual({
      total: 3,
      page: 1,
      limit: 2,
      totalPages: 2,
    });
    expect(detail.messages.data.map((m) => m.content)).toEqual([
      'How does sleep affect my routine?',
      'Consistent sleep of 7 to 8 hours per night supports daily recovery and steady habits.',
    ]);

    // User B CANNOT read, rename, or delete User A's conversation (always 404)
    await request(app.getHttpServer())
      .get(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ title: 'Hijacked' })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    // Rename validation failures
    await request(app.getHttpServer())
      .patch(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: '   ' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'y'.repeat(121) })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({})
      .expect(400);

    // Rename succeeds for owner
    const renameRes = await request(app.getHttpServer())
      .patch(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: '  Evening Sleep & Habits  ' })
      .expect(200);
    expect((renameRes.body as { title: string }).title).toBe(
      'Evening Sleep & Habits',
    );

    // Delete cascades dependent messages in PostgreSQL
    const deleteRes = await request(app.getHttpServer())
      .delete(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(deleteRes.body).toEqual({ deleted: true, id: convCustom.id });

    const remainingMessages = await prisma.message.count({
      where: { conversationId: convCustom.id },
    });
    expect(remainingMessages).toBe(0);

    // Deleted conversation returns 404 on subsequent reads/deletes
    await request(app.getHttpServer())
      .get(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/assistant/conversations/${convCustom.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(404);
  });
});
