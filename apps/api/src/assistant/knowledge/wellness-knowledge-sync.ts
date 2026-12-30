import {
  KnowledgeSourceType,
  KnowledgeStatus,
  type PrismaClient,
} from '@prisma/client';
import { createHash } from 'crypto';
import { WELLNESS_ARTICLES, type WellnessArticle } from './wellness-articles';

export function computeContentHash(content: string): string {
  return createHash('sha256').update(content.trim(), 'utf8').digest('hex');
}

export interface KnowledgeSyncSummary {
  created: number;
  updated: number;
  unchanged: number;
  totalCurated: number;
}

/**
 * Idempotently synchronize the curated WELLNESS_ARTICLES into KnowledgeDocument rows.
 * - Uses stable article.id slugs.
 * - Computes SHA-256 content hashes to skip unnecessary updates.
 * - Never generates embeddings or deletes unrelated KnowledgeDocument records.
 */
export async function syncCuratedWellnessArticles(
  prisma: Pick<PrismaClient, 'knowledgeDocument'>,
  articles: readonly WellnessArticle[] = WELLNESS_ARTICLES,
): Promise<KnowledgeSyncSummary> {
  let created = 0;
  let updated = 0;
  let unchanged = 0;

  for (const article of articles) {
    const slug = article.id.trim().toLowerCase();
    const content = article.content.trim();
    const contentHash = computeContentHash(`${article.title}\n${content}`);

    const existing = await prisma.knowledgeDocument.findUnique({
      where: { slug },
      select: {
        id: true,
        title: true,
        source: true,
        topic: true,
        contentHash: true,
      },
    });

    if (!existing) {
      await prisma.knowledgeDocument.create({
        data: {
          slug,
          title: article.title,
          source: article.source,
          sourceType: KnowledgeSourceType.MARKDOWN,
          topic: article.topic,
          content,
          contentHash,
          status: KnowledgeStatus.ACTIVE,
          isActive: true,
          metadata: {
            curated: true,
            origin: 'wellness-articles.ts',
          },
        },
      });
      created += 1;
      continue;
    }

    const needsUpdate =
      existing.contentHash !== contentHash ||
      existing.title !== article.title ||
      existing.source !== article.source ||
      existing.topic !== article.topic;

    if (!needsUpdate) {
      unchanged += 1;
      continue;
    }

    await prisma.knowledgeDocument.update({
      where: { id: existing.id },
      data: {
        title: article.title,
        source: article.source,
        topic: article.topic,
        content,
        contentHash,
      },
    });
    updated += 1;
  }

  return {
    created,
    updated,
    unchanged,
    totalCurated: articles.length,
  };
}
