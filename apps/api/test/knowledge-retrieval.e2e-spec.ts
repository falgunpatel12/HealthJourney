import { KnowledgeStatus } from '@prisma/client';
import { ChunkingService } from '../src/assistant/knowledge/chunking.service';
import { KnowledgeIngestionService } from '../src/assistant/knowledge/knowledge-ingestion.service';
import { KnowledgeRetrievalService } from '../src/assistant/knowledge/knowledge-retrieval.service';
import {
  computeContentHash,
  syncCuratedWellnessArticles,
} from '../src/assistant/knowledge/wellness-knowledge-sync';
import { FakeEmbeddingProvider } from '../src/assistant/providers/fake-embedding.provider';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Knowledge Hybrid Retrieval + pgvector (e2e)', () => {
  let prisma: PrismaService;
  let retrievalService: KnowledgeRetrievalService;
  let ingestionService: KnowledgeIngestionService;
  const createdDocumentIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const fakeProvider = new FakeEmbeddingProvider(512);
    ingestionService = new KnowledgeIngestionService(
      prisma,
      new ChunkingService(),
      fakeProvider,
    );
    retrievalService = new KnowledgeRetrievalService(prisma, fakeProvider);

    await syncCuratedWellnessArticles(prisma);
    await ingestionService.ingestActiveDocuments();
  });

  afterAll(async () => {
    if (createdDocumentIds.length > 0) {
      await prisma.knowledgeDocument.deleteMany({
        where: { id: { in: createdDocumentIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('retrieves relevant curated wellness chunks using pgvector cosine distance and hybrid ranking', async () => {
    const res = await retrievalService.retrieve(
      'How many hours of sleep support recovery and circadian rhythm?',
    );

    expect(res.skipped).toBe(false);
    expect(res.results.length).toBeGreaterThanOrEqual(1);
    expect(res.results.length).toBeLessThanOrEqual(4);
    expect(res.results[0].slug).toBe('sleep-recovery');
    expect(res.results[0]).toMatchObject({
      title: 'How Consistent Sleep Supports Daily Recovery',
      source: 'sleep-and-recovery.md',
    });
    expect(res.results[0].semanticScore).toBeGreaterThan(0);
    expect(res.results[0].finalScore).toBeGreaterThan(0.22);
  });

  it('excludes DRAFT, ARCHIVED, and inactive documents even if they have indexed chunks', async () => {
    const ts = Date.now();
    const secretPhrase = `xylophonequantum${ts}`;

    const draftDoc = await prisma.knowledgeDocument.create({
      data: {
        slug: `e2e-draft-${ts}`,
        title: `Draft ${secretPhrase}`,
        source: 'draft.md',
        topic: 'testing',
        content: `Draft guidance mentioning ${secretPhrase}.`,
        contentHash: computeContentHash(`Draft ${secretPhrase}`),
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
    });
    createdDocumentIds.push(draftDoc.id);
    await ingestionService.ingestDocument(draftDoc.id);
    await prisma.knowledgeDocument.update({
      where: { id: draftDoc.id },
      data: { status: KnowledgeStatus.DRAFT },
    });

    const archivedDoc = await prisma.knowledgeDocument.create({
      data: {
        slug: `e2e-archived-${ts}`,
        title: `Archived ${secretPhrase}`,
        source: 'archived.md',
        topic: 'testing',
        content: `Archived guidance mentioning ${secretPhrase}.`,
        contentHash: computeContentHash(`Archived ${secretPhrase}`),
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
    });
    createdDocumentIds.push(archivedDoc.id);
    await ingestionService.ingestDocument(archivedDoc.id);
    await prisma.knowledgeDocument.update({
      where: { id: archivedDoc.id },
      data: { status: KnowledgeStatus.ARCHIVED, isActive: false },
    });

    const res = await retrievalService.retrieve(secretPhrase, {
      minScore: 0.05,
    });
    expect(
      res.results.some(
        (r) => r.documentId === draftDoc.id || r.documentId === archivedDoc.id,
      ),
    ).toBe(false);
  });

  it('handles SQL injection payloads safely via parameterized pgvector queries', async () => {
    const res = await retrievalService.retrieve(
      "scalp flaking'; DROP TABLE \"KnowledgeChunk\"; --",
    );

    expect(res.skipped).toBe(false);
    expect(res.results.length).toBeGreaterThanOrEqual(1);
    const count = await prisma.knowledgeChunk.count();
    expect(count).toBeGreaterThanOrEqual(8);
  });
});
