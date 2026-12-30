import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  KnowledgeSourceType,
  KnowledgeStatus,
  Prisma,
} from '@prisma/client';
import { KnowledgeIngestionService } from '../assistant/knowledge/knowledge-ingestion.service';
import { computeContentHash } from '../assistant/knowledge/wellness-knowledge-sync';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateKnowledgeDocumentDto } from './dto/create-knowledge-document.dto';
import type { ListKnowledgeQueryDto } from './dto/list-knowledge-query.dto';
import type { UpdateKnowledgeDocumentDto } from './dto/update-knowledge-document.dto';
import type { UpdateKnowledgeStatusDto } from './dto/update-knowledge-status.dto';

const DOCUMENT_SUMMARY_SELECT = {
  id: true,
  slug: true,
  title: true,
  source: true,
  sourceType: true,
  topic: true,
  contentHash: true,
  status: true,
  isActive: true,
  metadata: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      chunks: true,
    },
  },
} as const;

const DOCUMENT_DETAIL_SELECT = {
  id: true,
  slug: true,
  title: true,
  source: true,
  sourceType: true,
  topic: true,
  content: true,
  contentHash: true,
  status: true,
  isActive: true,
  metadata: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  chunks: {
    orderBy: { chunkIndex: 'asc' as const },
    select: {
      id: true,
      chunkIndex: true,
      heading: true,
      content: true,
      contentHash: true,
      tokenEstimate: true,
      embeddingModel: true,
      embeddingDim: true,
      createdAt: true,
      updatedAt: true,
    },
  },
} as const;

const ALLOWED_STATUS_TRANSITIONS: Record<
  KnowledgeStatus,
  readonly KnowledgeStatus[]
> = {
  [KnowledgeStatus.DRAFT]: [
    KnowledgeStatus.DRAFT,
    KnowledgeStatus.ACTIVE,
    KnowledgeStatus.ARCHIVED,
  ],
  [KnowledgeStatus.ACTIVE]: [
    KnowledgeStatus.ACTIVE,
    KnowledgeStatus.DRAFT,
    KnowledgeStatus.ARCHIVED,
  ],
  [KnowledgeStatus.ARCHIVED]: [
    KnowledgeStatus.ARCHIVED,
    KnowledgeStatus.DRAFT,
  ],
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class KnowledgeManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ingestionService: KnowledgeIngestionService,
  ) {}

  async create(adminUserId: string, dto: CreateKnowledgeDocumentDto) {
    const title = dto.title.trim();
    const content = dto.content.trim();
    const contentHash = computeContentHash(`${title}\n${content}`);

    try {
      const created = await this.prisma.knowledgeDocument.create({
        data: {
          slug: dto.slug.trim().toLowerCase(),
          title,
          source: dto.source.trim(),
          sourceType: dto.sourceType ?? KnowledgeSourceType.MARKDOWN,
          topic: dto.topic.trim().toLowerCase(),
          content,
          contentHash,
          status: KnowledgeStatus.DRAFT,
          isActive: false,
          metadata: dto.metadata
            ? (dto.metadata as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          createdBy: adminUserId,
        },
        select: DOCUMENT_SUMMARY_SELECT,
      });

      return this.formatSummary(created);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A knowledge document with this slug already exists.',
        );
      }
      throw error;
    }
  }

  async findAll(query: ListKnowledgeQueryDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.KnowledgeDocumentWhereInput = {};
    if (query.status !== undefined) {
      where.status = query.status;
    }
    if (query.sourceType !== undefined) {
      where.sourceType = query.sourceType;
    }
    if (query.topic) {
      where.topic = query.topic.trim().toLowerCase();
    }
    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { slug: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.knowledgeDocument.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: limit,
        select: DOCUMENT_SUMMARY_SELECT,
      }),
      this.prisma.knowledgeDocument.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.formatSummary(row)),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const doc = await this.prisma.knowledgeDocument.findUnique({
      where: { id },
      select: DOCUMENT_DETAIL_SELECT,
    });

    if (!doc) {
      throw new NotFoundException('Knowledge document not found.');
    }

    return {
      ...doc,
      chunkCount: doc.chunks.length,
    };
  }

  async update(id: string, dto: UpdateKnowledgeDocumentDto) {
    const hasChanges =
      dto.title !== undefined ||
      dto.slug !== undefined ||
      dto.content !== undefined ||
      dto.source !== undefined ||
      dto.topic !== undefined ||
      dto.sourceType !== undefined ||
      dto.metadata !== undefined;

    if (!hasChanges) {
      throw new BadRequestException(
        'At least one updatable field must be provided.',
      );
    }

    const existing = await this.prisma.knowledgeDocument.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        content: true,
        contentHash: true,
      },
    });

    if (!existing) {
      throw new NotFoundException('Knowledge document not found.');
    }

    const nextTitle = dto.title !== undefined ? dto.title.trim() : existing.title;
    const nextContent =
      dto.content !== undefined ? dto.content.trim() : existing.content;
    const nextHash = computeContentHash(`${nextTitle}\n${nextContent}`);
    const contentChanged = nextHash !== existing.contentHash;

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        if (contentChanged) {
          // Remove stale chunks/embeddings so outdated content cannot be retrieved.
          await tx.knowledgeChunk.deleteMany({
            where: { documentId: id },
          });
        }

        return tx.knowledgeDocument.update({
          where: { id },
          data: {
            ...(dto.title !== undefined ? { title: nextTitle } : {}),
            ...(dto.slug !== undefined
              ? { slug: dto.slug.trim().toLowerCase() }
              : {}),
            ...(dto.content !== undefined ? { content: nextContent } : {}),
            ...(dto.source !== undefined ? { source: dto.source.trim() } : {}),
            ...(dto.topic !== undefined
              ? { topic: dto.topic.trim().toLowerCase() }
              : {}),
            ...(dto.sourceType !== undefined
              ? { sourceType: dto.sourceType }
              : {}),
            ...(dto.metadata !== undefined
              ? { metadata: dto.metadata as Prisma.InputJsonValue }
              : {}),
            contentHash: nextHash,
          },
          select: DOCUMENT_SUMMARY_SELECT,
        });
      });

      return {
        ...this.formatSummary(updated),
        chunksInvalidated: contentChanged,
      };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A knowledge document with this slug already exists.',
        );
      }
      throw error;
    }
  }

  async updateStatus(id: string, dto: UpdateKnowledgeStatusDto) {
    const existing = await this.prisma.knowledgeDocument.findUnique({
      where: { id },
      select: { id: true, status: true },
    });

    if (!existing) {
      throw new NotFoundException('Knowledge document not found.');
    }

    const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Invalid status transition from ${existing.status} to ${dto.status}.`,
      );
    }

    if (
      (dto.status === KnowledgeStatus.DRAFT ||
        dto.status === KnowledgeStatus.ARCHIVED) &&
      dto.isActive === true
    ) {
      throw new BadRequestException(
        `Documents with status ${dto.status} cannot be marked active.`,
      );
    }

    const nextIsActive =
      dto.status === KnowledgeStatus.ACTIVE
        ? (dto.isActive ?? true)
        : false;

    const updated = await this.prisma.knowledgeDocument.update({
      where: { id },
      data: {
        status: dto.status,
        isActive: nextIsActive,
      },
      select: DOCUMENT_SUMMARY_SELECT,
    });

    return this.formatSummary(updated);
  }

  async remove(id: string) {
    const existing = await this.prisma.knowledgeDocument.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Knowledge document not found.');
    }

    await this.prisma.knowledgeDocument.delete({
      where: { id },
    });

    return { deleted: true, id };
  }

  async ingest(id: string, forceReindex = false) {
    const result = await this.ingestionService.ingestDocument(id, {
      forceReindex,
    });

    if (result.status === 'SKIPPED_INELIGIBLE') {
      throw new BadRequestException(
        'Only active documents with status ACTIVE can be ingested.',
      );
    }

    if (result.status === 'FAILED') {
      throw new ServiceUnavailableException(
        'Knowledge ingestion failed because the embedding service is temporarily unavailable.',
      );
    }

    return result;
  }

  private formatSummary(row: {
    id: string;
    slug: string;
    title: string;
    source: string;
    sourceType: KnowledgeSourceType;
    topic: string;
    contentHash: string;
    status: KnowledgeStatus;
    isActive: boolean;
    metadata: Prisma.JsonValue;
    createdBy: string | null;
    createdAt: Date;
    updatedAt: Date;
    _count: { chunks: number };
  }) {
    const { _count, ...rest } = row;
    return {
      ...rest,
      chunkCount: _count.chunks,
    };
  }
}
