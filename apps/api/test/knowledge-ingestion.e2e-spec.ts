import { KnowledgeStatus } from '@prisma/client';
import { ChunkingService } from '../src/assistant/knowledge/chunking.service';
import { KnowledgeIngestionService } from '../src/assistant/knowledge/knowledge-ingestion.service';
import {
  computeContentHash,
  syncCuratedWellnessArticles,
} from '../src/assistant/knowledge/wellness-knowledge-sync';
import type { EmbeddingProvider } from '../src/assistant/providers/embedding-provider.interface';
import { FakeEmbeddingProvider } from '../src/assistant/providers/fake-embedding.provider';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Knowledge Ingestion + pgvector (e2e)', () => {
  let prisma: PrismaService;
  const chunkingService = new ChunkingService();
  const createdDocumentIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
  });

  afterAll(async () => {
    if (createdDocumentIds.length > 0) {
      await prisma.knowledgeDocument.deleteMany({
        where: { id: { in: createdDocumentIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('indexes all 8 curated wellness articles into pgvector and is idempotent on rerun', async () => {
    await syncCuratedWellnessArticles(prisma);

    const fakeProvider = new FakeEmbeddingProvider(512);
    const embedSpy = jest.spyOn(fakeProvider, 'embedBatch');
    const ingestion = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      fakeProvider,
    );

    const firstRun = await ingestion.ingestActiveDocuments({
      forceReindex: true,
    });
    expect(firstRun.documentsProcessed).toBeGreaterThanOrEqual(8);
    expect(firstRun.failed).toBe(0);
    expect(firstRun.indexed).toBeGreaterThanOrEqual(8);
    expect(firstRun.embeddingsGenerated).toBeGreaterThanOrEqual(8);

    const rows = await prisma.$queryRaw<
      Array<{
        slug: string;
        embeddingModel: string;
        embeddingDim: number;
        dims: number;
      }>
    >`
      SELECT
        d."slug",
        c."embeddingModel",
        c."embeddingDim",
        vector_dims(c."embedding") AS "dims"
      FROM "KnowledgeChunk" c
      INNER JOIN "KnowledgeDocument" d ON d."id" = c."documentId"
      WHERE d."isActive" = true AND d."status" = 'ACTIVE'
    `;

    expect(rows.length).toBeGreaterThanOrEqual(8);
    for (const row of rows) {
      expect(row.embeddingModel).toBe('fake-token-hash-v1');
      expect(row.embeddingDim).toBe(512);
      expect(Number(row.dims)).toBe(512);
    }

    embedSpy.mockClear();
    const secondRun = await ingestion.ingestActiveDocuments();
    expect(secondRun.indexed).toBe(0);
    expect(secondRun.unchanged).toBeGreaterThanOrEqual(8);
    expect(secondRun.embeddingsGenerated).toBe(0);
    expect(embedSpy).not.toHaveBeenCalled();
  });

  it('reuses unchanged chunks on update, removes obsolete chunks, and preserves index on provider failure', async () => {
    const slug = `e2e-ingestion-${Date.now()}`;
    const title = 'E2E Reindex Guide';
    const initialContent = [
      '# Section One',
      'Consistent hydration supports scalp and body wellness.',
      '# Section Two',
      'Gentle cleansing avoids buildup.',
    ].join('\n\n');

    const doc = await prisma.knowledgeDocument.create({
      data: {
        slug,
        title,
        source: 'e2e-guide.md',
        topic: 'testing',
        content: initialContent,
        contentHash: computeContentHash(`${title}\n${initialContent}`),
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
    });
    createdDocumentIds.push(doc.id);

    const fakeProvider = new FakeEmbeddingProvider(512);
    const ingestion = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      fakeProvider,
    );

    const initialIndex = await ingestion.ingestDocument(doc.id);
    expect(initialIndex).toMatchObject({
      status: 'INDEXED',
      totalChunks: 2,
      embeddedChunks: 2,
      reusedChunks: 0,
      deletedChunks: 0,
    });

    // Update only Section Two -> Section One chunk should be reused
    const updatedContent = [
      '# Section One',
      'Consistent hydration supports scalp and body wellness.',
      '# Section Two',
      'Updated guidance for gentle cleansing.',
    ].join('\n\n');

    await prisma.knowledgeDocument.update({
      where: { id: doc.id },
      data: {
        content: updatedContent,
        contentHash: computeContentHash(`${title}\n${updatedContent}`),
      },
    });

    const partialReindex = await ingestion.ingestDocument(doc.id);
    expect(partialReindex).toMatchObject({
      status: 'INDEXED',
      totalChunks: 2,
      embeddedChunks: 1,
      reusedChunks: 1,
      deletedChunks: 0,
    });

    // Shrink document to 1 section -> obsolete chunk 1 must be deleted
    const shrunkContent =
      '# Section One\nConsistent hydration supports scalp and body wellness.';
    await prisma.knowledgeDocument.update({
      where: { id: doc.id },
      data: {
        content: shrunkContent,
        contentHash: computeContentHash(`${title}\n${shrunkContent}`),
      },
    });

    const shrinkReindex = await ingestion.ingestDocument(doc.id);
    expect(shrinkReindex).toMatchObject({
      status: 'INDEXED',
      totalChunks: 1,
      embeddedChunks: 0,
      reusedChunks: 1,
      deletedChunks: 1,
    });

    const remainingChunks = await prisma.knowledgeChunk.findMany({
      where: { documentId: doc.id },
      orderBy: { chunkIndex: 'asc' },
    });
    expect(remainingChunks).toHaveLength(1);

    // Simulate provider failure on changed content -> existing valid chunk must survive
    await prisma.knowledgeDocument.update({
      where: { id: doc.id },
      data: {
        content: '# Section One\nModified content that fails embedding.',
        contentHash: 'outdated',
      },
    });

    const failingProvider: EmbeddingProvider = {
      dimensions: 512,
      modelName: 'fake-token-hash-v1',
      embedText: async () => {
        throw new Error('Upstream unavailable');
      },
      embedBatch: async () => {
        throw new Error('Upstream unavailable');
      },
    };
    const failingIngestion = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      failingProvider,
    );

    const failedResult = await failingIngestion.ingestDocument(doc.id);
    expect(failedResult.status).toBe('FAILED');

    const preservedChunks = await prisma.$queryRaw<
      Array<{ chunkIndex: number; hasEmbedding: boolean }>
    >`
      SELECT "chunkIndex", ("embedding" IS NOT NULL) AS "hasEmbedding"
      FROM "KnowledgeChunk"
      WHERE "documentId" = ${doc.id}
    `;
    expect(preservedChunks).toEqual([{ chunkIndex: 0, hasEmbedding: true }]);
  });
});
