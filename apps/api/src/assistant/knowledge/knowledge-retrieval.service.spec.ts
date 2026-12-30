import { ServiceUnavailableException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import type { EmbeddingProvider } from '../providers/embedding-provider.interface';
import { FakeEmbeddingProvider } from '../providers/fake-embedding.provider';
import {
  KnowledgeRetrievalService,
  RETRIEVAL_CONFIG,
} from './knowledge-retrieval.service';

describe('KnowledgeRetrievalService', () => {
  function createPrismaMock(
    candidates: Array<{
      chunkId: string;
      documentId: string;
      chunkIndex: number;
      heading: string | null;
      content: string;
      contentHash: string;
      slug: string;
      title: string;
      source: string;
      topic: string;
      distance: number;
    }> = [],
    queryError?: Error,
  ) {
    const prisma = {
      $queryRaw: queryError
        ? jest.fn().mockRejectedValue(queryError)
        : jest.fn().mockResolvedValue(candidates),
    };
    return {
      prisma: prisma as unknown as PrismaService,
      mockPrisma: prisma,
    };
  }

  it('skips personal-record-only queries without calling embedding provider or database', async () => {
    const { prisma, mockPrisma } = createPrismaMock();
    const provider = new FakeEmbeddingProvider(512);
    const embedSpy = jest.spyOn(provider, 'embedText');
    const service = new KnowledgeRetrievalService(prisma, provider);

    for (const q of [
      'Show my progress.',
      'What is my care plan?',
      'Show my previous consultations.',
    ]) {
      const res = await service.retrieve(q);
      expect(res.skipped).toBe(true);
      expect(res.skipReason).toBe('personal_record_intent');
      expect(res.results).toEqual([]);
    }

    expect(embedSpy).not.toHaveBeenCalled();
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('does not block general wellness questions that contain "my" or "I"', async () => {
    const { prisma } = createPrismaMock([
      {
        chunkId: 'c1',
        documentId: 'd1',
        chunkIndex: 0,
        heading: null,
        content: 'Mild scalp flaking can come from excess oil or dry skin.',
        contentHash: 'h1',
        slug: 'dandruff-flaking',
        title: 'Handling Mild Scalp Flaking and Buildup',
        source: 'flaking-and-buildup.md',
        topic: 'scalp',
        distance: 0.15,
      },
    ]);
    const service = new KnowledgeRetrievalService(
      prisma,
      new FakeEmbeddingProvider(512),
    );

    const res = await service.retrieve('Why is my scalp flaking?');
    expect(res.skipped).toBe(false);
    expect(res.results).toHaveLength(1);
    expect(res.results[0]).toMatchObject({
      title: 'Handling Mild Scalp Flaking and Buildup',
      source: 'flaking-and-buildup.md',
    });
  });

  it('returns empty results when knowledge base has no indexed active chunks', async () => {
    const { prisma } = createPrismaMock([]);
    const service = new KnowledgeRetrievalService(
      prisma,
      new FakeEmbeddingProvider(512),
    );

    const res = await service.retrieve('How much sleep supports recovery?');
    expect(res.skipped).toBe(false);
    expect(res.results).toEqual([]);
  });

  it('combines semantic similarity, keyword match, and title/topic relevance deterministically', async () => {
    const { prisma } = createPrismaMock([
      {
        chunkId: 'c-sem-only',
        documentId: 'd1',
        chunkIndex: 0,
        heading: null,
        content: 'Consistent daily habits support overall vitality.',
        contentHash: 'h1',
        slug: 'routine-consistency',
        title: 'Daily Habits',
        source: 'habits.md',
        topic: 'consistency',
        distance: 0.3, // semanticScore = 0.70, keyword = 0, title = 0 -> 0.455
      },
      {
        chunkId: 'c-hybrid-boost',
        documentId: 'd2',
        chunkIndex: 0,
        heading: 'Sleep Hygiene',
        content: 'Consistent sleep of 7 to 8 hours supports cellular repair.',
        contentHash: 'h2',
        slug: 'sleep-recovery',
        title: 'Sleep Recovery Guide',
        source: 'sleep-and-recovery.md',
        topic: 'sleep',
        distance: 0.34, // semanticScore = 0.66, boosted by sleep/recovery keywords + title
      },
    ]);
    const service = new KnowledgeRetrievalService(
      prisma,
      new FakeEmbeddingProvider(512),
    );

    const res = await service.retrieve('sleep recovery');
    expect(res.results).toHaveLength(2);
    expect(res.results[0].slug).toBe('sleep-recovery');
    expect(res.results[0].finalScore).toBeGreaterThan(res.results[1].finalScore);
    expect(res.results[0]).toMatchObject({
      documentId: 'd2',
      chunkId: 'c-hybrid-boost',
      chunkIndex: 0,
      title: 'Sleep Recovery Guide',
      source: 'sleep-and-recovery.md',
    });
    expect(res.results[0].semanticScore).toBeGreaterThan(0);
    expect(res.results[0].keywordScore).toBeGreaterThan(0);
  });

  it('enforces relevance threshold and deterministic tie-breaking', async () => {
    const { prisma } = createPrismaMock([
      {
        chunkId: 'c-low',
        documentId: 'd-low',
        chunkIndex: 0,
        heading: null,
        content: 'Unrelated content about weather.',
        contentHash: 'h-low',
        slug: 'unrelated',
        title: 'Unrelated',
        source: 'unrelated.md',
        topic: 'other',
        distance: 0.92, // semanticScore = 0.08 -> below threshold
      },
      {
        chunkId: 'c-b',
        documentId: 'd-b',
        chunkIndex: 0,
        heading: null,
        content: 'Sleep duration matters.',
        contentHash: 'h-b',
        slug: 'b-sleep',
        title: 'Sleep',
        source: 'b.md',
        topic: 'sleep',
        distance: 0.25,
      },
      {
        chunkId: 'c-a',
        documentId: 'd-a',
        chunkIndex: 0,
        heading: null,
        content: 'Sleep duration matters.',
        contentHash: 'h-a',
        slug: 'a-sleep',
        title: 'Sleep',
        source: 'a.md',
        topic: 'sleep',
        distance: 0.25,
      },
    ]);
    const service = new KnowledgeRetrievalService(
      prisma,
      new FakeEmbeddingProvider(512),
    );

    const res = await service.retrieve('sleep');
    expect(res.results.every((r) => r.finalScore >= RETRIEVAL_CONFIG.DEFAULT_RELEVANCE_THRESHOLD)).toBe(true);
    expect(res.results.map((r) => r.slug)).toEqual(['a-sleep']); // c-b has identical content tokens (near-duplicate removed!), c-low filtered out
  });

  it('limits results to at most 2 chunks per document and removes near-duplicates', async () => {
    const { prisma } = createPrismaMock([
      {
        chunkId: 'd1-0',
        documentId: 'doc-1',
        chunkIndex: 0,
        heading: 'Part 1',
        content: 'Consistent sleep of 7 to 8 hours per night supports recovery.',
        contentHash: 'h1',
        slug: 'sleep-guide',
        title: 'Sleep Guide',
        source: 'sleep.md',
        topic: 'sleep',
        distance: 0.1,
      },
      {
        chunkId: 'd1-1',
        documentId: 'doc-1',
        chunkIndex: 1,
        heading: 'Part 2',
        content: 'Dimming bright screens 45 minutes before bed helps circadian rhythm.',
        contentHash: 'h2',
        slug: 'sleep-guide',
        title: 'Sleep Guide',
        source: 'sleep.md',
        topic: 'sleep',
        distance: 0.12,
      },
      {
        chunkId: 'd1-2',
        documentId: 'doc-1',
        chunkIndex: 2,
        heading: 'Part 3',
        content: 'Keeping the bedroom cool supports deeper sleep cycles.',
        contentHash: 'h3',
        slug: 'sleep-guide',
        title: 'Sleep Guide',
        source: 'sleep.md',
        topic: 'sleep',
        distance: 0.14,
      },
      {
        chunkId: 'd2-0',
        documentId: 'doc-2',
        chunkIndex: 0,
        heading: null,
        content: 'Consistent sleep of 7 to 8 hours per night supports recovery!', // near duplicate of d1-0
        contentHash: 'h4',
        slug: 'sleep-duplicate',
        title: 'Sleep Duplicate',
        source: 'dup.md',
        topic: 'sleep',
        distance: 0.15,
      },
      {
        chunkId: 'd3-0',
        documentId: 'doc-3',
        chunkIndex: 0,
        heading: null,
        content: 'Short decompression breaks regulate everyday stress hormones.',
        contentHash: 'h5',
        slug: 'stress-guide',
        title: 'Stress Guide',
        source: 'stress.md',
        topic: 'stress',
        distance: 0.2,
      },
    ]);

    const service = new KnowledgeRetrievalService(
      prisma,
      new FakeEmbeddingProvider(512),
    );
    const res = await service.retrieve('sleep and stress');

    const doc1Count = res.results.filter((r) => r.documentId === 'doc-1').length;
    expect(doc1Count).toBe(2);
    expect(res.results.map((r) => r.chunkId)).toEqual(['d1-0', 'd1-2', 'd3-0']);
  });

  it('enriches short follow-up questions with bounded recent context while skipping unrelated personal-record turns', async () => {
    const { prisma } = createPrismaMock([]);
    const provider = new FakeEmbeddingProvider(512);
    const embedSpy = jest.spyOn(provider, 'embedText');
    const service = new KnowledgeRetrievalService(prisma, provider);

    const res = await service.retrieve('Tell me more about that.', {
      recentMessages: [
        { role: 'user', content: 'Show my progress.' },
        { role: 'user', content: 'How does consistent sleep support hair recovery?' },
        { role: 'assistant', content: 'Aim for 7 to 8 hours of consistent sleep and dim screens before bed.' },
      ],
    });

    expect(res.skipped).toBe(false);
    expect(res.effectiveQuery).toContain('consistent sleep');
    expect(res.effectiveQuery).not.toContain('Show my progress');
    expect(embedSpy).toHaveBeenCalledWith(res.effectiveQuery, 'query');
  });

  it('rejects invalid embedding dimensions, NaN/Infinity, provider errors, and DB errors safely', async () => {
    const { prisma } = createPrismaMock([]);

    const badDimProvider: EmbeddingProvider = {
      dimensions: 256,
      embedText: async () => Array.from({ length: 256 }, () => 0.1),
      embedBatch: async () => [],
    };
    await expect(
      new KnowledgeRetrievalService(prisma, badDimProvider).retrieve('sleep'),
    ).rejects.toThrow(ServiceUnavailableException);

    const nanVec = Array.from({ length: 512 }, () => 0.1);
    nanVec[5] = Number.NaN;
    const nanProvider: EmbeddingProvider = {
      dimensions: 512,
      embedText: async () => nanVec,
      embedBatch: async () => [],
    };
    await expect(
      new KnowledgeRetrievalService(prisma, nanProvider).retrieve('sleep'),
    ).rejects.toThrow(ServiceUnavailableException);

    const infVec = Array.from({ length: 512 }, () => 0.1);
    infVec[8] = Number.POSITIVE_INFINITY;
    const infProvider: EmbeddingProvider = {
      dimensions: 512,
      embedText: async () => infVec,
      embedBatch: async () => [],
    };
    await expect(
      new KnowledgeRetrievalService(prisma, infProvider).retrieve('sleep'),
    ).rejects.toThrow(ServiceUnavailableException);

    const failingProvider: EmbeddingProvider = {
      dimensions: 512,
      embedText: async () => {
        throw new Error('Upstream secret stack trace');
      },
      embedBatch: async () => [],
    };
    await expect(
      new KnowledgeRetrievalService(prisma, failingProvider).retrieve('sleep'),
    ).rejects.toThrow(ServiceUnavailableException);

    const { prisma: failingDbPrisma } = createPrismaMock(
      [],
      new Error('pgvector connection lost'),
    );
    await expect(
      new KnowledgeRetrievalService(
        failingDbPrisma,
        new FakeEmbeddingProvider(512),
      ).retrieve('sleep'),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('uses parameterized $queryRaw without interpolating raw question text into SQL', async () => {
    const { prisma, mockPrisma } = createPrismaMock([]);
    const service = new KnowledgeRetrievalService(
      prisma,
      new FakeEmbeddingProvider(512),
    );

    const maliciousQuestion = "sleep'; DROP TABLE \"KnowledgeChunk\"; --";
    await service.retrieve(maliciousQuestion);

    expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
    const [templateStrings] = mockPrisma.$queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const joinedSql = templateStrings.join('?');
    expect(joinedSql).not.toContain('DROP TABLE');
    expect(joinedSql).toContain('c."embedding" <=> ?::vector(512)');
  });

  it('skips empty queries and caps very long queries to MAX_QUERY_CHARS', async () => {
    const { prisma, mockPrisma } = createPrismaMock([]);
    const provider = new FakeEmbeddingProvider(512);
    const embedSpy = jest.spyOn(provider, 'embedText');
    const service = new KnowledgeRetrievalService(prisma, provider);

    const emptyRes = await service.retrieve('   \n\t  ');
    expect(emptyRes.skipped).toBe(true);
    expect(emptyRes.skipReason).toBe('empty_query');
    expect(embedSpy).not.toHaveBeenCalled();
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();

    const hugeQuery = 'sleep '.repeat(600);
    const longRes = await service.retrieve(hugeQuery);
    expect(longRes.effectiveQuery.length).toBeLessThanOrEqual(
      RETRIEVAL_CONFIG.MAX_QUERY_CHARS,
    );
    expect(embedSpy).toHaveBeenCalledWith(longRes.effectiveQuery, 'query');
  });
});
