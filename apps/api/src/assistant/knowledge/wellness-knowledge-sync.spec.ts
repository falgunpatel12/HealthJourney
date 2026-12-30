import { KnowledgeSourceType, KnowledgeStatus } from '@prisma/client';
import { WELLNESS_ARTICLES } from './wellness-articles';
import {
  computeContentHash,
  syncCuratedWellnessArticles,
} from './wellness-knowledge-sync';

describe('wellness-knowledge-sync', () => {
  it('computes deterministic SHA-256 content hashes', () => {
    const h1 = computeContentHash('  Hello world  ');
    const h2 = computeContentHash('Hello world');
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
  });

  it('creates all 8 curated articles on initial run and skips unchanged rows on rerun', async () => {
    const store = new Map<
      string,
      {
        id: string;
        slug: string;
        title: string;
        source: string;
        topic: string;
        content: string;
        contentHash: string;
      }
    >();

    const prismaMock = {
      knowledgeDocument: {
        findUnique: jest.fn(
          async ({ where }: { where: { slug: string } }) =>
            store.get(where.slug) ?? null,
        ),
        create: jest.fn(
          async ({
            data,
          }: {
            data: {
              slug: string;
              title: string;
              source: string;
              sourceType: KnowledgeSourceType;
              topic: string;
              content: string;
              contentHash: string;
              status: KnowledgeStatus;
              isActive: boolean;
            };
          }) => {
            const row = { id: `doc-${store.size + 1}`, ...data };
            store.set(data.slug, row);
            return row;
          },
        ),
        update: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: Partial<{
              title: string;
              source: string;
              topic: string;
              content: string;
              contentHash: string;
            }>;
          }) => {
            const existing = [...store.values()].find((r) => r.id === where.id)!;
            Object.assign(existing, data);
            return existing;
          },
        ),
      },
    };

    const first = await syncCuratedWellnessArticles(prismaMock);
    expect(first).toEqual({
      created: WELLNESS_ARTICLES.length,
      updated: 0,
      unchanged: 0,
      totalCurated: 8,
    });
    expect(prismaMock.knowledgeDocument.create).toHaveBeenCalledTimes(8);

    const second = await syncCuratedWellnessArticles(prismaMock);
    expect(second).toEqual({
      created: 0,
      updated: 0,
      unchanged: 8,
      totalCurated: 8,
    });
    expect(prismaMock.knowledgeDocument.update).not.toHaveBeenCalled();

    // Mutate one article and verify only that single row updates
    const modified = WELLNESS_ARTICLES.map((a, idx) =>
      idx === 0 ? { ...a, content: `${a.content} Updated guidance.` } : a,
    );
    const third = await syncCuratedWellnessArticles(prismaMock, modified);
    expect(third).toEqual({
      created: 0,
      updated: 1,
      unchanged: 7,
      totalCurated: 8,
    });
    expect(prismaMock.knowledgeDocument.update).toHaveBeenCalledTimes(1);
  });
});
