import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { KnowledgeSourceType, KnowledgeStatus } from '@prisma/client';
import { AppModule } from './../src/app.module';
import { WELLNESS_ARTICLES } from './../src/assistant/knowledge/wellness-articles';
import { syncCuratedWellnessArticles } from './../src/assistant/knowledge/wellness-knowledge-sync';
import { PrismaService } from './../src/prisma/prisma.service';

describe('Knowledge Base Database Foundation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
  const customSlug = `e2e-custom-doc-${suffix}`;
  const createdDocIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma && createdDocIds.length > 0) {
      await prisma.knowledgeDocument.deleteMany({
        where: { id: { in: createdDocIds } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('has pgvector extension enabled and enforces KnowledgeDocument / KnowledgeChunk constraints and vector(512)', async () => {
    const extRows = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'vector'
    `;
    expect(extRows).toHaveLength(1);

    const doc = await prisma.knowledgeDocument.create({
      data: {
        slug: customSlug,
        title: 'E2E Custom Guide',
        source: 'e2e-guide.md',
        sourceType: KnowledgeSourceType.GUIDE,
        topic: 'sleep',
        content: 'Sample guide content.',
        contentHash: 'e2e-hash-1',
        status: KnowledgeStatus.DRAFT,
        isActive: false,
        metadata: { author: 'e2e-test' },
      },
    });
    createdDocIds.push(doc.id);

    // Unique slug enforced
    await expect(
      prisma.knowledgeDocument.create({
        data: {
          slug: customSlug,
          title: 'Duplicate Slug',
          source: 'dup.md',
          topic: 'sleep',
          content: 'Dup',
          contentHash: 'dup',
        },
      }),
    ).rejects.toThrow();

    // Create chunk + insert 512-dim pgvector embedding
    const chunk0 = await prisma.knowledgeChunk.create({
      data: {
        documentId: doc.id,
        chunkIndex: 0,
        heading: 'Intro',
        content: 'Chunk 0 content',
        contentHash: 'chunk-hash-0',
        tokenEstimate: 3,
        embeddingModel: 'voyage-3-lite',
        embeddingDim: 512,
      },
    });

    const validVectorLiteral = `[${Array.from({ length: 512 }, () => '0.01').join(',')}]`;
    await prisma.$executeRawUnsafe(
      `UPDATE "KnowledgeChunk" SET "embedding" = $1::vector(512) WHERE "id" = $2`,
      validVectorLiteral,
      chunk0.id,
    );

    // Wrong vector dimension (3 != 512) must fail at DB level
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "KnowledgeChunk" SET "embedding" = '[0.1,0.2,0.3]'::vector WHERE "id" = $1`,
        chunk0.id,
      ),
    ).rejects.toThrow();

    // Unique (documentId, chunkIndex) enforced
    await expect(
      prisma.knowledgeChunk.create({
        data: {
          documentId: doc.id,
          chunkIndex: 0,
          content: 'Duplicate index',
          contentHash: 'dup-idx',
          tokenEstimate: 2,
          embeddingModel: 'voyage-3-lite',
          embeddingDim: 512,
        },
      }),
    ).rejects.toThrow();

    // Cascade delete removes chunks when parent document is deleted
    await prisma.knowledgeDocument.delete({ where: { id: doc.id } });
    const remainingChunks = await prisma.knowledgeChunk.count({
      where: { documentId: doc.id },
    });
    expect(remainingChunks).toBe(0);
  });

  it('idempotently synchronizes all 8 curated WELLNESS_ARTICLES without overwriting unrelated documents', async () => {
    const unrelated = await prisma.knowledgeDocument.create({
      data: {
        slug: `${customSlug}-unrelated`,
        title: 'Unrelated Admin Doc',
        source: 'admin-doc.md',
        topic: 'nutrition',
        content: 'Keep me untouched.',
        contentHash: 'unrelated-hash',
      },
    });
    createdDocIds.push(unrelated.id);

    const first = await syncCuratedWellnessArticles(prisma);
    expect(first.totalCurated).toBe(8);
    expect(first.created + first.updated + first.unchanged).toBe(8);

    const second = await syncCuratedWellnessArticles(prisma);
    expect(second).toEqual({
      created: 0,
      updated: 0,
      unchanged: 8,
      totalCurated: 8,
    });

    const curatedCount = await prisma.knowledgeDocument.count({
      where: { slug: { in: WELLNESS_ARTICLES.map((a) => a.id) } },
    });
    expect(curatedCount).toBe(8);

    const unrelatedAfter = await prisma.knowledgeDocument.findUnique({
      where: { id: unrelated.id },
    });
    expect(unrelatedAfter?.content).toBe('Keep me untouched.');
  });
});
