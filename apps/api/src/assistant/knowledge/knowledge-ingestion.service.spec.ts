import { NotFoundException } from '@nestjs/common';
import { KnowledgeStatus } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import type { EmbeddingProvider } from '../providers/embedding-provider.interface';
import { FakeEmbeddingProvider } from '../providers/fake-embedding.provider';
import { ChunkingService } from './chunking.service';
import { KnowledgeIngestionService } from './knowledge-ingestion.service';
import { computeContentHash } from './wellness-knowledge-sync';

describe('KnowledgeIngestionService', () => {
  const chunkingService = new ChunkingService();

  function createPrismaMock(options?: {
    doc?: {
      id: string;
      slug: string;
      title: string;
      content: string;
      contentHash: string;
      status: KnowledgeStatus;
      isActive: boolean;
    } | null;
    existingChunks?: Array<{
      id: string;
      chunkIndex: number;
      contentHash: string;
      embeddingModel: string;
      embeddingDim: number;
      hasEmbedding: boolean;
    }>;
    txError?: Error;
  }) {
    const tx = {
      knowledgeDocument: {
        update: jest.fn().mockResolvedValue({}),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };

    const prisma = {
      knowledgeDocument: {
        findUnique: jest.fn().mockResolvedValue(options?.doc ?? null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $queryRaw: jest.fn().mockResolvedValue(options?.existingChunks ?? []),
      $transaction: jest
        .fn()
        .mockImplementation(async (callback: (client: typeof tx) => unknown) => {
          if (options?.txError) {
            throw options.txError;
          }
          return callback(tx);
        }),
    };

    return {
      prisma: prisma as unknown as PrismaService,
      mockPrisma: prisma,
      tx,
    };
  }

  it('throws NotFoundException when document does not exist', async () => {
    const { prisma } = createPrismaMock({ doc: null });
    const service = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      new FakeEmbeddingProvider(512),
    );

    await expect(service.ingestDocument('missing-id')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('skips DRAFT or inactive documents without calling the embedding provider', async () => {
    const { prisma, mockPrisma } = createPrismaMock({
      doc: {
        id: 'doc-1',
        slug: 'draft-guide',
        title: 'Draft Guide',
        content: 'Draft content.',
        contentHash: 'abc',
        status: KnowledgeStatus.DRAFT,
        isActive: true,
      },
    });
    const provider = new FakeEmbeddingProvider(512);
    const embedSpy = jest.spyOn(provider, 'embedBatch');
    const service = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      provider,
    );

    const result = await service.ingestDocument('doc-1');

    expect(result.status).toBe('SKIPPED_INELIGIBLE');
    expect(embedSpy).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('indexes a new active document and persists 512-dim embeddings in a transaction', async () => {
    const title = 'Sleep Recovery';
    const content =
      'Consistent sleep of 7 to 8 hours per night supports daily recovery.';
    const { prisma, mockPrisma, tx } = createPrismaMock({
      doc: {
        id: 'doc-1',
        slug: 'sleep-recovery',
        title,
        content,
        contentHash: computeContentHash(`${title}\n${content}`),
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
      existingChunks: [],
    });

    const provider = new FakeEmbeddingProvider(512);
    const embedSpy = jest.spyOn(provider, 'embedBatch');
    const service = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      provider,
    );

    const result = await service.ingestDocument('doc-1');

    expect(result).toMatchObject({
      documentId: 'doc-1',
      slug: 'sleep-recovery',
      status: 'INDEXED',
      totalChunks: 1,
      embeddedChunks: 1,
      reusedChunks: 0,
      deletedChunks: 0,
      embeddingModel: 'fake-token-hash-v1',
    });
    expect(embedSpy).toHaveBeenCalledTimes(1);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('skips embedding generation when document and chunks are unchanged', async () => {
    const title = 'Sleep Recovery';
    const content =
      'Consistent sleep of 7 to 8 hours per night supports daily recovery.';
    const generated = chunkingService.chunkDocument(content);
    const { prisma, mockPrisma } = createPrismaMock({
      doc: {
        id: 'doc-1',
        slug: 'sleep-recovery',
        title,
        content,
        contentHash: computeContentHash(`${title}\n${content}`),
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
      existingChunks: generated.map((chunk) => ({
        id: `chunk-${chunk.chunkIndex}`,
        chunkIndex: chunk.chunkIndex,
        contentHash: chunk.contentHash,
        embeddingModel: 'fake-token-hash-v1',
        embeddingDim: 512,
        hasEmbedding: true,
      })),
    });

    const provider = new FakeEmbeddingProvider(512);
    const embedSpy = jest.spyOn(provider, 'embedBatch');
    const service = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      provider,
    );

    const result = await service.ingestDocument('doc-1');

    expect(result).toMatchObject({
      status: 'UNCHANGED',
      totalChunks: 1,
      embeddedChunks: 0,
      reusedChunks: 1,
      deletedChunks: 0,
    });
    expect(embedSpy).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('reuses unchanged chunks, embeds only changed chunks, and deletes obsolete chunks', async () => {
    const title = 'Multi-Section Guide';
    const sectionOne = 'Section one remains completely unchanged.';
    const sectionTwoUpdated = 'Section two has updated guidance.';
    const content = `# Part 1\n${sectionOne}\n\n# Part 2\n${sectionTwoUpdated}`;
    const oldChunk0 = chunkingService.chunkDocument(`# Part 1\n${sectionOne}`)[0];

    const { prisma, tx } = createPrismaMock({
      doc: {
        id: 'doc-1',
        slug: 'multi-section',
        title,
        content,
        contentHash: 'stale-doc-hash',
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
      existingChunks: [
        {
          id: 'chunk-0',
          chunkIndex: 0,
          contentHash: oldChunk0.contentHash,
          embeddingModel: 'fake-token-hash-v1',
          embeddingDim: 512,
          hasEmbedding: true,
        },
        {
          id: 'chunk-1',
          chunkIndex: 1,
          contentHash: 'old-section-two-hash',
          embeddingModel: 'fake-token-hash-v1',
          embeddingDim: 512,
          hasEmbedding: true,
        },
        {
          id: 'chunk-2',
          chunkIndex: 2,
          contentHash: 'obsolete-chunk-hash',
          embeddingModel: 'fake-token-hash-v1',
          embeddingDim: 512,
          hasEmbedding: true,
        },
      ],
    });

    const provider = new FakeEmbeddingProvider(512);
    const embedSpy = jest.spyOn(provider, 'embedBatch');
    const service = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      provider,
    );

    const result = await service.ingestDocument('doc-1');

    expect(result).toMatchObject({
      status: 'INDEXED',
      totalChunks: 2,
      embeddedChunks: 1,
      reusedChunks: 1,
      deletedChunks: 1,
    });
    expect(embedSpy).toHaveBeenCalledTimes(1);
    expect(embedSpy).toHaveBeenCalledWith(
      [`Part 2\n${sectionTwoUpdated}`],
      'document',
    );
    expect(tx.knowledgeDocument.update).toHaveBeenCalledTimes(1);
    // 1 upsert for chunk 1 + 1 delete for chunk >= 2
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('preserves existing chunks and allows retry when embedding provider fails mid-batch', async () => {
    const longContent = Array.from(
      { length: 20 },
      (_, idx) => `# Section ${idx + 1}\nContent block number ${idx + 1} for batching.`,
    ).join('\n\n');

    const { prisma, mockPrisma } = createPrismaMock({
      doc: {
        id: 'doc-long',
        slug: 'long-guide',
        title: 'Long Guide',
        content: longContent,
        contentHash: 'hash',
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
      existingChunks: [
        {
          id: 'existing-0',
          chunkIndex: 0,
          contentHash: 'prev-hash',
          embeddingModel: 'fake-token-hash-v1',
          embeddingDim: 512,
          hasEmbedding: true,
        },
      ],
    });

    let callCount = 0;
    const flakyProvider: EmbeddingProvider = {
      dimensions: 512,
      modelName: 'flaky-test-model',
      embedText: async () => Array.from({ length: 512 }, () => 0.01),
      embedBatch: async (texts) => {
        callCount += 1;
        if (callCount === 2) {
          throw new Error('Rate limit 429 on second batch');
        }
        return texts.map(() => Array.from({ length: 512 }, () => 0.01));
      },
    };

    const service = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      flakyProvider,
    );

    const failedResult = await service.ingestDocument('doc-long', {
      batchSize: 16,
    });
    expect(failedResult.status).toBe('FAILED');
    expect(failedResult.errorMessage).toContain('Rate limit 429');
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    // Retry succeeds cleanly without partial DB state from failed attempt
    const retryResult = await service.ingestDocument('doc-long', {
      batchSize: 16,
    });
    expect(retryResult.status).toBe('INDEXED');
    expect(retryResult.embeddedChunks).toBe(20);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('rejects wrong-dimension and NaN/Infinity vectors before persistence', async () => {
    const { prisma, mockPrisma } = createPrismaMock({
      doc: {
        id: 'doc-1',
        slug: 'sleep-recovery',
        title: 'Sleep Recovery',
        content: 'Sleep supports recovery.',
        contentHash: 'hash',
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
    });

    const nanVector = Array.from({ length: 512 }, () => 0.01);
    nanVector[10] = Number.NaN;

    const badVectorProvider: EmbeddingProvider = {
      dimensions: 512,
      modelName: 'bad-vector-model',
      embedText: async () => nanVector,
      embedBatch: async () => [nanVector],
    };

    const service = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      badVectorProvider,
    );

    const nanResult = await service.ingestDocument('doc-1');
    expect(nanResult.status).toBe('FAILED');
    expect(nanResult.errorMessage).toContain('non-finite');
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    const wrongDimProvider: EmbeddingProvider = {
      dimensions: 512,
      modelName: 'wrong-dim-model',
      embedText: async () => Array.from({ length: 256 }, () => 0.01),
      embedBatch: async () => [Array.from({ length: 256 }, () => 0.01)],
    };

    const wrongDimService = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      wrongDimProvider,
    );

    const dimResult = await wrongDimService.ingestDocument('doc-1');
    expect(dimResult.status).toBe('FAILED');
    expect(dimResult.errorMessage).toContain('Expected 512');
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns FAILED cleanly if database transaction fails', async () => {
    const { prisma } = createPrismaMock({
      doc: {
        id: 'doc-1',
        slug: 'sleep-recovery',
        title: 'Sleep Recovery',
        content: 'Sleep supports recovery.',
        contentHash: 'hash',
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
      txError: new Error('Transaction deadlock'),
    });

    const service = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      new FakeEmbeddingProvider(512),
    );

    const result = await service.ingestDocument('doc-1');

    expect(result.status).toBe('FAILED');
    expect(result.errorMessage).toContain('Transaction deadlock');
  });

  it('coalesces duplicate concurrent ingestion calls for the same document', async () => {
    const { prisma } = createPrismaMock({
      doc: {
        id: 'doc-1',
        slug: 'sleep-recovery',
        title: 'Sleep Recovery',
        content: 'Sleep supports recovery.',
        contentHash: 'hash',
        status: KnowledgeStatus.ACTIVE,
        isActive: true,
      },
    });

    const provider = new FakeEmbeddingProvider(512);
    const embedSpy = jest.spyOn(provider, 'embedBatch');
    const service = new KnowledgeIngestionService(
      prisma,
      chunkingService,
      provider,
    );

    const [first, second] = await Promise.all([
      service.ingestDocument('doc-1'),
      service.ingestDocument('doc-1'),
    ]);

    expect(first).toEqual(second);
    expect(embedSpy).toHaveBeenCalledTimes(1);
  });
});
