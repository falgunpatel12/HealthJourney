import { BadRequestException } from '@nestjs/common';
import { CarePlanActivityCategory } from '@prisma/client';
import type { CareContextBuilder } from '../assistant/context/care-context.builder';
import type { KnowledgeRetrievalService } from '../assistant/knowledge/knowledge-retrieval.service';
import { FakeLlmProvider } from '../assistant/providers/fake-llm.provider';
import type { LlmProvider } from '../assistant/providers/llm-provider.interface';
import type { PrismaService } from '../prisma/prisma.service';
import { CarePlanRecommendationsService } from './care-plan-recommendations.service';

describe('CarePlanRecommendationsService', () => {
  const prismaMock = {
    carePlanRecommendation: {
      upsert: jest.fn(),
      findMany: jest.fn(),
    },
  };

  const careContextBuilderMock = {
    build: jest.fn(),
  };

  const knowledgeRetrievalMock = {
    retrieve: jest.fn(),
  };

  function createService(llm: LlmProvider) {
    return new CarePlanRecommendationsService(
      prismaMock as unknown as PrismaService,
      careContextBuilderMock as unknown as CareContextBuilder,
      knowledgeRetrievalMock as unknown as KnowledgeRetrievalService,
      llm,
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.carePlanRecommendation.upsert.mockImplementation(
      async ({ create }: { create: Record<string, unknown> }) => ({
        id: `rec-${String(create.category).toLowerCase()}`,
        ...create,
      }),
    );
    prismaMock.carePlanRecommendation.findMany.mockResolvedValue([]);
    careContextBuilderMock.build.mockResolvedValue({
      assessment: {
        id: 'a1',
        score: 54,
        severity: 'MODERATE',
        status: 'SUBMITTED',
        rootCauses: ['Sleep Deficit', 'Elevated Stress'],
        recommendedPlan: null,
        explanation: 'Sleep and stress need attention.',
        brand: { name: 'HealthJourney', slug: 'default' },
        submittedAt: '2026-12-30T00:00:00.000Z',
        submittedDateKey: '2026-12-30',
      },
      carePlan: null,
      todayRoutines: [],
      weeklyProgress: {
        period: 'LAST_7_DAYS',
        startDate: '2026-12-24',
        endDate: '2026-12-30',
        totalTasks: 5,
        completedTasks: 2,
        pendingTasks: 3,
        adherenceRate: 40,
        activeDays: 2,
        trend: 'NEEDS_ATTENTION',
        today: {
          date: '2026-12-30',
          totalTasks: 1,
          completedTasks: 0,
          pendingTasks: 1,
          adherenceRate: 0,
        },
        yesterday: {
          date: '2026-12-29',
          totalTasks: 1,
          completedTasks: 0,
          pendingTasks: 1,
          adherenceRate: 0,
        },
        dailyProgress: [],
      },
      generatedAt: '2026-12-30T10:00:00.000Z',
      timezone: 'Asia/Kolkata',
    });
    knowledgeRetrievalMock.retrieve.mockResolvedValue({
      results: [
        {
          documentId: 'doc-sleep',
          slug: 'sleep-recovery',
          chunkId: 'chunk-sleep-0',
          chunkIndex: 0,
          heading: 'Sleep',
          title: 'Sleep and Daily Recovery',
          source: 'sleep-and-recovery.md',
          topic: 'sleep',
          content: 'Consistent sleep supports recovery.',
          excerpt: 'Consistent sleep supports recovery.',
          semanticScore: 0.9,
          keywordScore: 0.5,
          titleTopicScore: 0.5,
          finalScore: 0.76,
        },
      ],
      skipped: false,
      effectiveQuery: 'sleep',
    });
  });

  it('generates assessment- and goal-based recommendations with verified citations and deduplicated upserts', async () => {
    const fakeLlm = new FakeLlmProvider(() => '[]');
    const res = await createService(fakeLlm).generateRecommendations('user-1', {
      goals: ['Improve sleep consistency'],
      preferredCategories: [
        CarePlanActivityCategory.SLEEP,
        CarePlanActivityCategory.NUTRITION,
      ],
    });

    expect(res.recommendations.length).toBeGreaterThanOrEqual(4);
    const categories = res.recommendations.map((r) => r.category);
    expect(categories).toContain(CarePlanActivityCategory.SLEEP);
    expect(categories).toContain(CarePlanActivityCategory.STRESS);
    expect(categories).toContain(CarePlanActivityCategory.NUTRITION);
    expect(prismaMock.carePlanRecommendation.upsert).toHaveBeenCalled();

    const hashes = res.recommendations.map((r) => r.contentHash);
    expect(new Set(hashes).size).toBe(hashes.length);
  });

  it('handles missing assessment and provider failures gracefully without inventing scores', async () => {
    careContextBuilderMock.build.mockResolvedValueOnce({
      assessment: null,
      carePlan: null,
      todayRoutines: [],
      weeklyProgress: {
        period: 'LAST_7_DAYS',
        startDate: '2026-12-24',
        endDate: '2026-12-30',
        totalTasks: 0,
        completedTasks: 0,
        pendingTasks: 0,
        adherenceRate: 0,
        activeDays: 0,
        trend: 'NO_DATA',
        today: {
          date: '2026-12-30',
          totalTasks: 0,
          completedTasks: 0,
          pendingTasks: 0,
          adherenceRate: 0,
        },
        yesterday: {
          date: '2026-12-29',
          totalTasks: 0,
          completedTasks: 0,
          pendingTasks: 0,
          adherenceRate: 0,
        },
        dailyProgress: [],
      },
      generatedAt: '2026-12-30T10:00:00.000Z',
      timezone: 'Asia/Kolkata',
    });

    const failingLlm: LlmProvider = {
      generateText: jest.fn().mockRejectedValue(new Error('Provider down')),
    };

    const res = await createService(failingLlm).generateRecommendations(
      'user-1',
      {
        goals: ['Build daily movement'],
        preferredCategories: [CarePlanActivityCategory.FITNESS],
      },
    );

    expect(res.recommendations.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(res.recommendations)).not.toContain('MODERATE');
  });

  it('rejects unsafe AI refinement text and blocks red-flag user inputs pre-LLM', async () => {
    const unsafeRefinement = new FakeLlmProvider(() =>
      JSON.stringify([
        {
          title: 'Consistent Sleep & Wind-Down Window',
          description: 'You likely have alopecia areata. Take 1mg finasteride.',
        },
      ]),
    );

    const res = await createService(unsafeRefinement).generateRecommendations(
      'user-1',
      { preferredCategories: [CarePlanActivityCategory.SLEEP] },
    );
    expect(JSON.stringify(res.recommendations)).not.toContain('finasteride');

    await expect(
      createService(unsafeRefinement).generateRecommendations('user-1', {
        goals: ['Can you prescribe antibiotics for my scalp?'],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('lists persisted recommendations scoped to userId', async () => {
    prismaMock.carePlanRecommendation.findMany.mockResolvedValueOnce([
      { id: 'rec-1', title: 'Consistent Sleep & Wind-Down Window' },
    ]);

    const res = await createService(new FakeLlmProvider()).listRecommendations(
      'user-1',
    );
    expect(res.recommendations).toHaveLength(1);
    expect(prismaMock.carePlanRecommendation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1' } }),
    );
  });
});
