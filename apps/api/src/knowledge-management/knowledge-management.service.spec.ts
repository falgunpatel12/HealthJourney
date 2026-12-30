import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { KnowledgeSourceType, KnowledgeStatus } from '@prisma/client';
import type { KnowledgeIngestionService } from '../assistant/knowledge/knowledge-ingestion.service';
import { computeContentHash } from '../assistant/knowledge/wellness-knowledge-sync';
import type { PrismaService } from '../prisma/prisma.service';
import { KnowledgeManagementService } from './knowledge-management.service';

describe('KnowledgeManagementService', () => {
  function createMocks() {
    const tx = {
      knowledgeChunk: {
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      knowledgeDocument: {
        update: jest.fn().mockResolvedValue({
          id: 'doc-1',
          slug: 'sleep-guide',
          title: 'Updated Title',
          source: 'sleep.md',
          sourceType: KnowledgeSourceType.MARKDOWN,
          topic: 'sleep',
          contentHash: 'newhash',
          status: KnowledgeStatus.ACTIVE,
          isActive: true,
          metadata: null,
          createdBy: 'admin-1',
          createdAt: new Date(),
          updatedAt: new Date(),
          _count: { chunks: 0 },
        }),
      },
    };

    const prisma = {
      knowledgeDocument: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      $transaction: jest
        .fn()
        .mockImplementation(async (cb: (client: typeof tx) => unknown) =>
          cb(tx),
        ),
    };

    const ingestionService = {
      ingestDocument: jest.fn(),
    };

    return {
      service: new KnowledgeManagementService(
        prisma as unknown as PrismaService,
        ingestionService as unknown as KnowledgeIngestionService,
      ),
      prisma,
      tx,
      ingestionService,
    };
  }

  it('creates a new knowledge document defaulting to DRAFT and isActive=false', async () => {
    const { service, prisma } = createMocks();
    prisma.knowledgeDocument.create.mockResolvedValue({
      id: 'doc-1',
      slug: 'hydration-guide',
      title: 'Hydration Guide',
      source: 'hydration.md',
      sourceType: KnowledgeSourceType.MARKDOWN,
      topic: 'nutrition',
      contentHash: computeContentHash('Hydration Guide\nDrink water.'),
      status: KnowledgeStatus.DRAFT,
      isActive: false,
      metadata: null,
      createdBy: 'admin-1',
      createdAt: new Date(),
      updatedAt: new Date(),
      _count: { chunks: 0 },
    });

    const result = await service.create('admin-1', {
      title: 'Hydration Guide',
      slug: 'hydration-guide',
      content: 'Drink water.',
      source: 'hydration.md',
      topic: 'nutrition',
    });

    expect(result.status).toBe(KnowledgeStatus.DRAFT);
    expect(result.isActive).toBe(false);
    expect(result.chunkCount).toBe(0);
    expect(prisma.knowledgeDocument.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: KnowledgeStatus.DRAFT,
          isActive: false,
          createdBy: 'admin-1',
        }),
      }),
    );
  });

  it('throws ConflictException on duplicate slug', async () => {
    const { service, prisma } = createMocks();
    prisma.knowledgeDocument.create.mockRejectedValue({ code: 'P2002' });

    await expect(
      service.create('admin-1', {
        title: 'Dup',
        slug: 'sleep-recovery',
        content: 'Content',
        source: 's.md',
        topic: 'sleep',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('invalidates existing chunks in a transaction when document content changes', async () => {
    const { service, prisma, tx } = createMocks();
    prisma.knowledgeDocument.findUnique.mockResolvedValue({
      id: 'doc-1',
      title: 'Old Title',
      content: 'Old content.',
      contentHash: computeContentHash('Old Title\nOld content.'),
    });

    const res = await service.update('doc-1', {
      content: 'Brand new content.',
    });

    expect(res.chunksInvalidated).toBe(true);
    expect(tx.knowledgeChunk.deleteMany).toHaveBeenCalledWith({
      where: { documentId: 'doc-1' },
    });
  });

  it('rejects invalid status transitions and active DRAFT/ARCHIVED combinations', async () => {
    const { service, prisma } = createMocks();
    prisma.knowledgeDocument.findUnique.mockResolvedValue({
      id: 'doc-1',
      status: KnowledgeStatus.ARCHIVED,
    });

    await expect(
      service.updateStatus('doc-1', { status: KnowledgeStatus.ACTIVE }),
    ).rejects.toThrow(BadRequestException);

    prisma.knowledgeDocument.findUnique.mockResolvedValue({
      id: 'doc-1',
      status: KnowledgeStatus.DRAFT,
    });

    await expect(
      service.updateStatus('doc-1', {
        status: KnowledgeStatus.DRAFT,
        isActive: true,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when deleting a missing document', async () => {
    const { service, prisma } = createMocks();
    prisma.knowledgeDocument.findUnique.mockResolvedValue(null);

    await expect(service.remove('missing-id')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('maps SKIPPED_INELIGIBLE and FAILED ingestion outcomes safely without leaking provider errors', async () => {
    const { service, ingestionService } = createMocks();
    ingestionService.ingestDocument.mockResolvedValueOnce({
      documentId: 'doc-1',
      slug: 'draft',
      status: 'SKIPPED_INELIGIBLE',
      totalChunks: 0,
      embeddedChunks: 0,
      reusedChunks: 0,
      deletedChunks: 0,
      embeddingModel: null,
    });

    await expect(service.ingest('doc-1')).rejects.toThrow(BadRequestException);

    ingestionService.ingestDocument.mockResolvedValueOnce({
      documentId: 'doc-1',
      slug: 'active-doc',
      status: 'FAILED',
      totalChunks: 1,
      embeddedChunks: 0,
      reusedChunks: 0,
      deletedChunks: 0,
      embeddingModel: 'voyage-3-lite',
      errorMessage: 'Internal secret HTTP 401 stack trace',
    });

    await expect(service.ingest('doc-1')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
