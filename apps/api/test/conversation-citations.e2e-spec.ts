import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { KnowledgeIngestionService } from '../src/assistant/knowledge/knowledge-ingestion.service';
import { syncCuratedWellnessArticles } from '../src/assistant/knowledge/wellness-knowledge-sync';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

describe('Care Coach Knowledge Citations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const email = `e2e-citations-${suffix}@healthjourney.test`;
  const password = 'TestPassword@123';

  let userId = '';
  let token = '';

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

    await syncCuratedWellnessArticles(prisma);
    const ingestion = app.get(KnowledgeIngestionService);
    await ingestion.ingestActiveDocuments();

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Citation Tester', email, password })
      .expect(201);
    userId = (reg.body as { user: { id: string } }).user.id;

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(201);
    token = (login.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
    await app.close();
  });

  it('retrieves pgvector knowledge, persists structured citations, reloads them in history, and skips retrieval on personal-record queries', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/assistant/conversations')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Sleep & Wellness' })
      .expect(201);
    const conversationId = (createRes.body as { id: string }).id;

    // 1. General wellness question -> retrieves sleep-recovery and persists structured citation
    const sleepMsgRes = await request(app.getHttpServer())
      .post(`/assistant/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        content: 'How many hours of sleep support circadian rhythm and recovery?',
        clientMessageId: `cite-sleep-${suffix}`,
      })
      .expect(201);

    const sleepAsst = (
      sleepMsgRes.body as {
        assistantMessage: {
          content: string;
          sources: Array<{
            documentId: string;
            chunkId: string;
            title: string;
            source: string;
            topic: string;
            excerpt: string;
          }>;
        };
      }
    ).assistantMessage;

    expect(sleepAsst.sources.length).toBeGreaterThanOrEqual(1);
    expect(sleepAsst.sources[0]).toMatchObject({
      title: 'How Consistent Sleep Supports Daily Recovery',
      source: 'sleep-and-recovery.md',
      topic: 'sleep',
    });
    expect(sleepAsst.sources[0].documentId).toBeTruthy();
    expect(sleepAsst.sources[0].chunkId).toBeTruthy();
    expect(sleepAsst.sources[0].excerpt.length).toBeGreaterThan(10);

    // 2. Personal-record query -> skips public knowledge retrieval, produces no citations
    const personalRes = await request(app.getHttpServer())
      .post(`/assistant/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        content: 'Show my progress.',
        clientMessageId: `cite-progress-${suffix}`,
      })
      .expect(201);

    const personalAsst = (
      personalRes.body as {
        assistantMessage: { sources: unknown[] };
      }
    ).assistantMessage;
    expect(personalAsst.sources).toEqual([]);

    // 3. Red-flag safety query -> preserves safety behavior and emits no citations
    const redFlagRes = await request(app.getHttpServer())
      .post(`/assistant/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        content: 'I have severe chest pain and trouble breathing.',
        clientMessageId: `cite-redflag-${suffix}`,
      })
      .expect(201);

    const redFlagAsst = (
      redFlagRes.body as {
        assistantMessage: { outcome: string; sources: unknown[] };
      }
    ).assistantMessage;
    expect(redFlagAsst.outcome).toBe('RED_FLAG');
    expect(redFlagAsst.sources).toEqual([]);

    // 4. Reopen conversation history -> persisted citations remain available
    const historyRes = await request(app.getHttpServer())
      .get(`/assistant/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const messages = (
      historyRes.body as {
        messages: {
          data: Array<{
            role: string;
            sources?: Array<{ documentId: string; source: string }> | null;
          }>;
        };
      }
    ).messages.data;

    const firstAssistant = messages.find((m) => m.role === 'ASSISTANT');
    expect(firstAssistant?.sources?.[0]).toMatchObject({
      source: 'sleep-and-recovery.md',
    });
    expect(firstAssistant?.sources?.[0].documentId).toBe(
      sleepAsst.sources[0].documentId,
    );
  });
});
