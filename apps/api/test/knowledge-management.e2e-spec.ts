import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { KnowledgeStatus, UserRole } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { KnowledgeRetrievalService } from '../src/assistant/knowledge/knowledge-retrieval.service';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

describe('Admin Knowledge Management API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let retrievalService: KnowledgeRetrievalService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const adminEmail = `e2e-km-admin-${suffix}@healthjourney.test`;
  const customerEmail = `e2e-km-customer-${suffix}@healthjourney.test`;
  const password = 'TestPassword@123';

  let adminUserId = '';
  let customerUserId = '';
  let adminToken = '';
  let customerToken = '';
  const createdDocumentIds: string[] = [];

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
    retrievalService = app.get(KnowledgeRetrievalService);

    const regAdmin = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'KM Admin', email: adminEmail, password })
      .expect(201);
    adminUserId = (regAdmin.body as { user: { id: string } }).user.id;

    await prisma.user.update({
      where: { id: adminUserId },
      data: { role: UserRole.ADMIN },
    });

    const regCustomer = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'KM Customer', email: customerEmail, password })
      .expect(201);
    customerUserId = (regCustomer.body as { user: { id: string } }).user.id;

    const loginAdmin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: adminEmail, password })
      .expect(201);
    adminToken = (loginAdmin.body as { accessToken: string }).accessToken;

    const loginCustomer = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: customerEmail, password })
      .expect(201);
    customerToken = (loginCustomer.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    if (createdDocumentIds.length > 0) {
      await prisma.knowledgeDocument.deleteMany({
        where: { id: { in: createdDocumentIds } },
      });
    }
    await prisma.user.deleteMany({
      where: { id: { in: [adminUserId, customerUserId] } },
    });
    await app.close();
  });

  it('returns 401 when unauthenticated and 403 for non-admin users', async () => {
    await request(app.getHttpServer()).get('/admin/knowledge').expect(401);
    await request(app.getHttpServer())
      .post('/admin/knowledge')
      .send({
        title: 'Test',
        slug: `unauth-${suffix}`,
        content: 'Body',
        source: 'test.md',
        topic: 'testing',
      })
      .expect(401);

    await request(app.getHttpServer())
      .get('/admin/knowledge')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/admin/knowledge')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        title: 'Forbidden Doc',
        slug: `forbidden-${suffix}`,
        content: 'Body',
        source: 'test.md',
        topic: 'testing',
      })
      .expect(403);
  });

  it('supports full admin CRUD, validation, duplicate slug rejection, status transitions, ingestion, and retrieval exclusion', async () => {
    const uniqueToken = `orchidcobalt${Date.now()}`;
    const slug = `e2e-km-${suffix}`;

    // Invalid input, non-whitelisted mass-assignment fields, and invalid UUID rejected
    await request(app.getHttpServer())
      .get('/admin/knowledge/not-a-uuid')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    await request(app.getHttpServer())
      .post('/admin/knowledge')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Valid Title',
        slug: `mass-assign-${suffix}`,
        content: 'Valid content.',
        source: 's.md',
        topic: 'sleep',
        status: 'ACTIVE',
        createdBy: 'spoofed-admin',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/admin/knowledge')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: '',
        slug: 'INVALID SLUG!',
        content: '',
        source: 's.md',
        topic: 'sleep',
      })
      .expect(400);

    // Create defaults to DRAFT + isActive=false
    const createRes = await request(app.getHttpServer())
      .post('/admin/knowledge')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: `Evening Wind-Down ${uniqueToken}`,
        slug,
        content: `# Wind Down\n${uniqueToken} evening hydration and gentle sleep habits.`,
        source: 'e2e-wind-down.md',
        topic: 'sleep',
        metadata: { audience: 'general' },
      })
      .expect(201);

    const created = createRes.body as {
      id: string;
      slug: string;
      status: KnowledgeStatus;
      isActive: boolean;
      chunkCount: number;
    };
    createdDocumentIds.push(created.id);
    expect(created.status).toBe(KnowledgeStatus.DRAFT);
    expect(created.isActive).toBe(false);
    expect(created.chunkCount).toBe(0);

    // Duplicate slug rejected with 409
    await request(app.getHttpServer())
      .post('/admin/knowledge')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Duplicate Slug',
        slug,
        content: 'Some content.',
        source: 'dup.md',
        topic: 'sleep',
      })
      .expect(409);

    // Ingesting DRAFT document rejected
    await request(app.getHttpServer())
      .post(`/admin/knowledge/${created.id}/ingest`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(400);

    // Activate document
    const activateRes = await request(app.getHttpServer())
      .patch(`/admin/knowledge/${created.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: KnowledgeStatus.ACTIVE })
      .expect(200);
    expect((activateRes.body as { status: KnowledgeStatus; isActive: boolean }).status).toBe(
      KnowledgeStatus.ACTIVE,
    );
    expect((activateRes.body as { isActive: boolean }).isActive).toBe(true);

    // Trigger ingestion
    const ingestRes = await request(app.getHttpServer())
      .post(`/admin/knowledge/${created.id}/ingest`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    expect(ingestRes.body).toMatchObject({
      documentId: created.id,
      status: 'INDEXED',
      embeddedChunks: 1,
    });

    // List with pagination & search/filter
    const listRes = await request(app.getHttpServer())
      .get('/admin/knowledge')
      .query({ page: 1, limit: 5, search: slug, status: 'ACTIVE', isActive: 'true' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const listBody = listRes.body as {
      items: Array<{ id: string; chunkCount: number }>;
      pagination: { total: number; page: number; limit: number };
    };
    expect(listBody.items.some((item) => item.id === created.id && item.chunkCount === 1)).toBe(true);
    expect(listBody.pagination.page).toBe(1);

    // Details never expose raw embedding arrays
    const detailRes = await request(app.getHttpServer())
      .get(`/admin/knowledge/${created.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const detailBody = detailRes.body as {
      id: string;
      chunks: Array<Record<string, unknown>>;
    };
    expect(detailBody.chunks).toHaveLength(1);
    expect(detailBody.chunks[0]).not.toHaveProperty('embedding');

    // Content update invalidates stale chunks immediately
    const updateRes = await request(app.getHttpServer())
      .patch(`/admin/knowledge/${created.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        content: `# Updated Wind Down\nUpdated ${uniqueToken} guidance.`,
      })
      .expect(200);
    expect((updateRes.body as { chunksInvalidated: boolean; chunkCount: number }).chunksInvalidated).toBe(true);
    expect((updateRes.body as { chunkCount: number }).chunkCount).toBe(0);

    // Re-index and verify retrieval finds it while ACTIVE, then excludes it when ARCHIVED
    await request(app.getHttpServer())
      .post(`/admin/knowledge/${created.id}/reindex`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const activeSearch = await retrievalService.retrieve(uniqueToken, { minScore: 0.1 });
    expect(activeSearch.results.some((r) => r.documentId === created.id)).toBe(true);

    await request(app.getHttpServer())
      .patch(`/admin/knowledge/${created.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: KnowledgeStatus.ARCHIVED })
      .expect(200);

    const archivedSearch = await retrievalService.retrieve(uniqueToken, { minScore: 0.1 });
    expect(archivedSearch.results.some((r) => r.documentId === created.id)).toBe(false);

    // Delete document safely
    const deleteRes = await request(app.getHttpServer())
      .delete(`/admin/knowledge/${created.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(deleteRes.body).toEqual({ deleted: true, id: created.id });

    await request(app.getHttpServer())
      .get(`/admin/knowledge/${created.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });
});
