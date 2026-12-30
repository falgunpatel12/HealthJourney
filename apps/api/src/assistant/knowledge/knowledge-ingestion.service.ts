import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { KnowledgeStatus } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { EMBEDDING_PROVIDER } from '../providers/assistant.tokens';
import type { EmbeddingProvider } from '../providers/embedding-provider.interface';
import { ChunkingService, type GeneratedChunk } from './chunking.service';
import { computeContentHash } from './wellness-knowledge-sync';

export const KNOWLEDGE_EMBEDDING_DIM = 512;
export const MIN_EMBEDDING_BATCH_SIZE = 16;
export const MAX_EMBEDDING_BATCH_SIZE = 32;
export const DEFAULT_EMBEDDING_BATCH_SIZE = 24;

export type DocumentIngestionStatus =
  | 'INDEXED'
  | 'UNCHANGED'
  | 'SKIPPED_INELIGIBLE'
  | 'FAILED';

export interface IngestDocumentOptions {
  batchSize?: number;
  forceReindex?: boolean;
}

export interface DocumentIngestionResult {
  documentId: string;
  slug: string;
  status: DocumentIngestionStatus;
  totalChunks: number;
  embeddedChunks: number;
  reusedChunks: number;
  deletedChunks: number;
  embeddingModel: string | null;
  errorMessage?: string;
}

export interface BatchIngestionSummary {
  documentsProcessed: number;
  indexed: number;
  unchanged: number;
  skipped: number;
  failed: number;
  totalChunks: number;
  embeddingsGenerated: number;
  reusedChunks: number;
  deletedChunks: number;
  results: DocumentIngestionResult[];
}

interface ExistingChunkRow {
  id: string;
  chunkIndex: number;
  contentHash: string;
  embeddingModel: string;
  embeddingDim: number;
  hasEmbedding: boolean;
}

@Injectable()
export class KnowledgeIngestionService {
  private readonly logger = new Logger(KnowledgeIngestionService.name);
  private readonly inFlightDocuments = new Map<
    string,
    Promise<DocumentIngestionResult>
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly chunkingService: ChunkingService,
    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: EmbeddingProvider,
  ) {}

  async ingestDocument(
    documentId: string,
    options: IngestDocumentOptions = {},
  ): Promise<DocumentIngestionResult> {
    const existingInFlight = this.inFlightDocuments.get(documentId);
    if (existingInFlight) {
      return existingInFlight;
    }

    const promise = this.runIngestDocument(documentId, options).finally(() => {
      this.inFlightDocuments.delete(documentId);
    });
    this.inFlightDocuments.set(documentId, promise);
    return promise;
  }

  async ingestActiveDocuments(
    options: IngestDocumentOptions = {},
  ): Promise<BatchIngestionSummary> {
    const activeDocs = await this.prisma.knowledgeDocument.findMany({
      where: {
        isActive: true,
        status: KnowledgeStatus.ACTIVE,
      },
      select: { id: true },
      orderBy: { slug: 'asc' },
    });

    const results: DocumentIngestionResult[] = [];
    let indexed = 0;
    let unchanged = 0;
    let skipped = 0;
    let failed = 0;
    let totalChunks = 0;
    let embeddingsGenerated = 0;
    let reusedChunks = 0;
    let deletedChunks = 0;

    for (const doc of activeDocs) {
      const result = await this.ingestDocument(doc.id, options);
      results.push(result);
      totalChunks += result.totalChunks;
      embeddingsGenerated += result.embeddedChunks;
      reusedChunks += result.reusedChunks;
      deletedChunks += result.deletedChunks;

      if (result.status === 'INDEXED') indexed += 1;
      else if (result.status === 'UNCHANGED') unchanged += 1;
      else if (result.status === 'SKIPPED_INELIGIBLE') skipped += 1;
      else failed += 1;
    }

    return {
      documentsProcessed: activeDocs.length,
      indexed,
      unchanged,
      skipped,
      failed,
      totalChunks,
      embeddingsGenerated,
      reusedChunks,
      deletedChunks,
      results,
    };
  }

  private async runIngestDocument(
    documentId: string,
    options: IngestDocumentOptions,
  ): Promise<DocumentIngestionResult> {
    const startedAt = Date.now();
    const doc = await this.prisma.knowledgeDocument.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        slug: true,
        title: true,
        content: true,
        contentHash: true,
        status: true,
        isActive: true,
      },
    });

    if (!doc) {
      throw new NotFoundException(`KnowledgeDocument ${documentId} not found.`);
    }

    if (!doc.isActive || doc.status !== KnowledgeStatus.ACTIVE) {
      this.logger.log(
        JSON.stringify({
          event: 'knowledge_document_skipped',
          documentId: doc.id,
          slug: doc.slug,
          status: doc.status,
          isActive: doc.isActive,
        }),
      );
      return {
        documentId: doc.id,
        slug: doc.slug,
        status: 'SKIPPED_INELIGIBLE',
        totalChunks: 0,
        embeddedChunks: 0,
        reusedChunks: 0,
        deletedChunks: 0,
        embeddingModel: null,
      };
    }

    const embeddingModel = this.resolveEmbeddingModel();
    if (this.embeddingProvider.dimensions !== KNOWLEDGE_EMBEDDING_DIM) {
      return {
        documentId: doc.id,
        slug: doc.slug,
        status: 'FAILED',
        totalChunks: 0,
        embeddedChunks: 0,
        reusedChunks: 0,
        deletedChunks: 0,
        embeddingModel,
        errorMessage: `Embedding provider dimensions must be ${KNOWLEDGE_EMBEDDING_DIM}, received ${this.embeddingProvider.dimensions}.`,
      };
    }

    const computedDocHash = computeContentHash(`${doc.title}\n${doc.content}`);
    const generatedChunks = this.chunkingService.chunkDocument(doc.content);
    const existingChunks = await this.prisma.$queryRaw<ExistingChunkRow[]>`
      SELECT
        "id",
        "chunkIndex",
        "contentHash",
        "embeddingModel",
        "embeddingDim",
        ("embedding" IS NOT NULL) AS "hasEmbedding"
      FROM "KnowledgeChunk"
      WHERE "documentId" = ${doc.id}
      ORDER BY "chunkIndex" ASC
    `;

    const existingByIndex = new Map<number, ExistingChunkRow>(
      existingChunks.map((row) => [row.chunkIndex, row]),
    );

    const reusableIndexes = new Set<number>();
    if (!options.forceReindex) {
      for (const chunk of generatedChunks) {
        const existing = existingByIndex.get(chunk.chunkIndex);
        if (
          existing &&
          existing.hasEmbedding &&
          existing.contentHash === chunk.contentHash &&
          existing.embeddingModel === embeddingModel &&
          existing.embeddingDim === KNOWLEDGE_EMBEDDING_DIM
        ) {
          reusableIndexes.add(chunk.chunkIndex);
        }
      }
    }

    const obsoleteCount = existingChunks.filter(
      (row) => row.chunkIndex >= generatedChunks.length,
    ).length;

    if (
      !options.forceReindex &&
      doc.contentHash === computedDocHash &&
      reusableIndexes.size === generatedChunks.length &&
      obsoleteCount === 0
    ) {
      this.logger.log(
        JSON.stringify({
          event: 'knowledge_document_unchanged',
          documentId: doc.id,
          slug: doc.slug,
          totalChunks: generatedChunks.length,
          embeddingModel,
          durationMs: Date.now() - startedAt,
        }),
      );
      return {
        documentId: doc.id,
        slug: doc.slug,
        status: 'UNCHANGED',
        totalChunks: generatedChunks.length,
        embeddedChunks: 0,
        reusedChunks: generatedChunks.length,
        deletedChunks: 0,
        embeddingModel,
      };
    }

    const chunksToEmbed = generatedChunks.filter(
      (chunk) => !reusableIndexes.has(chunk.chunkIndex),
    );

    const vectorsByIndex = new Map<number, number[]>();
    try {
      const batchSize = this.clampBatchSize(options.batchSize);
      for (let offset = 0; offset < chunksToEmbed.length; offset += batchSize) {
        const batch = chunksToEmbed.slice(offset, offset + batchSize);
        const batchInputs = batch.map((chunk) =>
          this.formatChunkForEmbedding(chunk),
        );
        const vectors = await this.embeddingProvider.embedBatch(
          batchInputs,
          'document',
        );

        if (!Array.isArray(vectors) || vectors.length !== batch.length) {
          throw new Error(
            `Embedding provider returned ${Array.isArray(vectors) ? vectors.length : 0} vectors for batch of ${batch.length} chunks.`,
          );
        }

        for (let i = 0; i < batch.length; i += 1) {
          const vector = vectors[i];
          this.assertValidVector(vector);
          vectorsByIndex.set(batch[i].chunkIndex, vector);
        }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Embedding generation failed.';
      this.logger.warn(
        JSON.stringify({
          event: 'knowledge_document_failed',
          documentId: doc.id,
          slug: doc.slug,
          embeddingModel,
          error: message,
          durationMs: Date.now() - startedAt,
        }),
      );
      return {
        documentId: doc.id,
        slug: doc.slug,
        status: 'FAILED',
        totalChunks: generatedChunks.length,
        embeddedChunks: 0,
        reusedChunks: reusableIndexes.size,
        deletedChunks: 0,
        embeddingModel,
        errorMessage: message,
      };
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        if (doc.contentHash !== computedDocHash) {
          await tx.knowledgeDocument.update({
            where: { id: doc.id },
            data: { contentHash: computedDocHash },
          });
        }

        for (const chunk of chunksToEmbed) {
          const vector = vectorsByIndex.get(chunk.chunkIndex);
          if (!vector) {
            throw new Error(
              `Missing validated embedding for chunk index ${chunk.chunkIndex}.`,
            );
          }
          const vectorLiteral = this.toPgVectorLiteral(vector);
          const newChunkId = randomUUID();

          await tx.$executeRaw`
            INSERT INTO "KnowledgeChunk" (
              "id",
              "documentId",
              "chunkIndex",
              "heading",
              "content",
              "contentHash",
              "tokenEstimate",
              "embedding",
              "embeddingModel",
              "embeddingDim",
              "createdAt",
              "updatedAt"
            )
            VALUES (
              ${newChunkId},
              ${doc.id},
              ${chunk.chunkIndex},
              ${chunk.heading},
              ${chunk.content},
              ${chunk.contentHash},
              ${chunk.tokenEstimate},
              ${vectorLiteral}::vector(512),
              ${embeddingModel},
              ${KNOWLEDGE_EMBEDDING_DIM},
              NOW(),
              NOW()
            )
            ON CONFLICT ("documentId", "chunkIndex") DO UPDATE SET
              "heading" = EXCLUDED."heading",
              "content" = EXCLUDED."content",
              "contentHash" = EXCLUDED."contentHash",
              "tokenEstimate" = EXCLUDED."tokenEstimate",
              "embedding" = EXCLUDED."embedding",
              "embeddingModel" = EXCLUDED."embeddingModel",
              "embeddingDim" = EXCLUDED."embeddingDim",
              "updatedAt" = NOW()
          `;
        }

        if (obsoleteCount > 0) {
          await tx.$executeRaw`
            DELETE FROM "KnowledgeChunk"
            WHERE "documentId" = ${doc.id}
              AND "chunkIndex" >= ${generatedChunks.length}
          `;
        }
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Database persistence failed.';
      this.logger.warn(
        JSON.stringify({
          event: 'knowledge_document_failed',
          documentId: doc.id,
          slug: doc.slug,
          embeddingModel,
          error: message,
          durationMs: Date.now() - startedAt,
        }),
      );
      return {
        documentId: doc.id,
        slug: doc.slug,
        status: 'FAILED',
        totalChunks: generatedChunks.length,
        embeddedChunks: 0,
        reusedChunks: reusableIndexes.size,
        deletedChunks: 0,
        embeddingModel,
        errorMessage: message,
      };
    }

    this.logger.log(
      JSON.stringify({
        event: 'knowledge_document_indexed',
        documentId: doc.id,
        slug: doc.slug,
        totalChunks: generatedChunks.length,
        embeddedChunks: chunksToEmbed.length,
        reusedChunks: reusableIndexes.size,
        deletedChunks: obsoleteCount,
        embeddingModel,
        durationMs: Date.now() - startedAt,
      }),
    );

    return {
      documentId: doc.id,
      slug: doc.slug,
      status: 'INDEXED',
      totalChunks: generatedChunks.length,
      embeddedChunks: chunksToEmbed.length,
      reusedChunks: reusableIndexes.size,
      deletedChunks: obsoleteCount,
      embeddingModel,
    };
  }

  private clampBatchSize(requested?: number): number {
    if (requested === undefined) {
      return DEFAULT_EMBEDDING_BATCH_SIZE;
    }
    return Math.min(
      MAX_EMBEDDING_BATCH_SIZE,
      Math.max(MIN_EMBEDDING_BATCH_SIZE, Math.floor(requested)),
    );
  }

  private formatChunkForEmbedding(chunk: GeneratedChunk): string {
    return chunk.heading ? `${chunk.heading}\n${chunk.content}` : chunk.content;
  }

  private resolveEmbeddingModel(): string {
    return (
      this.embeddingProvider.modelName?.trim() ||
      this.embeddingProvider.constructor.name ||
      'unknown-embedding-model'
    );
  }

  private assertValidVector(vector: unknown): asserts vector is number[] {
    if (!Array.isArray(vector) || vector.length !== KNOWLEDGE_EMBEDDING_DIM) {
      throw new Error(
        `Invalid embedding vector length. Expected ${KNOWLEDGE_EMBEDDING_DIM}, received ${Array.isArray(vector) ? vector.length : 'non-array'}.`,
      );
    }

    for (let i = 0; i < vector.length; i += 1) {
      const value = vector[i];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(
          `Invalid non-finite embedding value at index ${i}.`,
        );
      }
    }
  }

  private toPgVectorLiteral(vector: number[]): string {
    return `[${vector.join(',')}]`;
  }
}
