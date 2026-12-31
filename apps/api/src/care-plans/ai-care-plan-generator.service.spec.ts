import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { CarePlanActivityCategory, CarePlanStatus } from '@prisma/client';
import type { CareContextBuilder } from '../assistant/context/care-context.builder';
import type { KnowledgeRetrievalService } from '../assistant/knowledge/knowledge-retrieval.service';
import { FakeLlmProvider } from '../assistant/providers/fake-llm.provider';
import type { LlmProvider } from '../assistant/providers/llm-provider.interface';
import { DeadlineExceededError } from '../assistant/providers/retry.util';
import type { PrismaService } from '../prisma/prisma.service';
import { AiCarePlanGeneratorService } from './ai-care-plan-generator.service';

describe('AiCarePlanGeneratorService', () => {
  const prismaMock = {
    carePlan: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    carePlanActivity: {
      createMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const careContextBuilderMock = {
    build: jest.fn(),
  };

  const knowledgeRetrievalMock = {
    retrieve: jest.fn(),
  };

  function createService(llm: LlmProvider) {
    return new AiCarePlanGeneratorService(
      prismaMock as unknown as PrismaService,
      careContextBuilderMock as unknown as CareContextBuilder,
      knowledgeRetrievalMock as unknown as KnowledgeRetrievalService,
      llm,
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock),
    );
    prismaMock.carePlan.findFirst.mockResolvedValue(null);
    prismaMock.carePlan.create.mockResolvedValue({ id: 'plan-new' });
    prismaMock.carePlan.findUnique.mockImplementation(async () => ({
      id: 'plan-new',
      title: 'Generated Plan',
      status: CarePlanStatus.ACTIVE,
      activities: [{ id: 'act-1' }],
    }));
    careContextBuilderMock.build.mockResolvedValue({
      assessment: {
        id: 'a1',
        score: 62,
        severity: 'MODERATE',
        status: 'SUBMITTED',
        rootCauses: ['Sleep Deficit'],
        recommendedPlan: null,
        explanation: 'Sleep needs consistency.',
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
          content: 'Keep a steady 7-8 hour sleep schedule.',
          excerpt: 'Keep a steady 7-8 hour sleep schedule.',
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

  it('generates a structured AI care plan with verified citations and scheduled activities', async () => {
    const fakeLlm = new FakeLlmProvider(() =>
      JSON.stringify({
        title: '7-Day Sleep & Calm Reset',
        description:
          'Supports steady bedtime habits [sleep-and-recovery.md] and ignores [fake.pdf].',
        goal: 'Improve sleep consistency',
        recommendations: ['Aim for a steady bedtime [sleep-and-recovery.md].'],
        dailyActivities: [
          {
            title: 'Evening Digital Sunset',
            description: 'Turn off bright screens 30 minutes before sleep.',
            category: 'SLEEP',
            estimatedDuration: 20,
          },
        ],
      }),
    );

    const service = createService(fakeLlm);
    const res = await service.generate('user-1', {
      goal: 'Improve sleep consistency',
      durationDays: 7,
    });

    expect(res.replayed).toBe(false);
    expect(res.fallbackUsed).toBe(false);
    expect(res.citations).toHaveLength(1);
    expect(res.citations[0].source).toBe('sleep-and-recovery.md');
    expect(prismaMock.carePlan.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: '7-Day Sleep & Calm Reset',
          description:
            'Supports steady bedtime habits [sleep-and-recovery.md] and ignores.',
          isAiGenerated: true,
        }),
      }),
    );
    expect(prismaMock.carePlanActivity.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({
            title: 'Evening Digital Sunset',
            category: CarePlanActivityCategory.SLEEP,
            estimatedDuration: 20,
          }),
        ]),
      }),
    );
  });

  it('blocks red-flag goals before calling retrieval or LLM', async () => {
    const generateSpy = jest.fn();
    const service = createService({ name: 'spy', generateText: generateSpy });

    await expect(
      service.generate('user-1', {
        goal: 'Tell me what dosage of finasteride to take',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(knowledgeRetrievalMock.retrieve).not.toHaveBeenCalled();
    expect(generateSpy).not.toHaveBeenCalled();
  });

  it('falls back safely on invalid AI JSON, unsafe output, or provider timeout', async () => {
    const invalidLlm = new FakeLlmProvider(() => 'not valid json');
    const resInvalid = await createService(invalidLlm).generate('user-1', {
      goal: 'Build morning energy',
      durationDays: 5,
    });
    expect(resInvalid.fallbackUsed).toBe(true);

    const unsafeLlm = new FakeLlmProvider(() =>
      JSON.stringify({
        title: 'Unsafe Plan',
        description: 'You likely have alopecia areata. Take 1mg finasteride.',
        goal: 'Hair',
        recommendations: [],
        dailyActivities: [
          { title: 'Habit', description: 'Desc', category: 'HABITS', estimatedDuration: 10 },
        ],
      }),
    );
    const resUnsafe = await createService(unsafeLlm).generate('user-1', {
      goal: 'Healthy scalp habits',
      durationDays: 5,
    });
    expect(resUnsafe.fallbackUsed).toBe(true);
    expect(prismaMock.carePlan.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: '5-Day Personalized Wellness Plan',
        }),
      }),
    );

    const timeoutService = createService({
      name: 'timeout',
      generateText: jest.fn().mockRejectedValue(new DeadlineExceededError()),
    });
    const resTimeout = await timeoutService.generate('user-1', {
      goal: 'Stress relief',
      durationDays: 5,
    });
    expect(resTimeout.fallbackUsed).toBe(true);
  });

  it('handles missing context and retrieval failure gracefully', async () => {
    careContextBuilderMock.build.mockRejectedValueOnce(new Error('No context'));
    knowledgeRetrievalMock.retrieve.mockRejectedValueOnce(
      new Error('Retrieval down'),
    );

    const fakeLlm = new FakeLlmProvider(() =>
      JSON.stringify({
        title: 'Resilient Plan',
        description: 'Simple daily habits.',
        goal: 'Daily consistency',
        recommendations: ['Stay consistent.'],
        dailyActivities: [
          {
            title: 'Morning Walk',
            description: 'Walk 15 minutes.',
            category: 'FITNESS',
            estimatedDuration: 15,
          },
        ],
      }),
    );

    const res = await createService(fakeLlm).generate('user-1', {
      goal: 'Daily consistency',
      durationDays: 5,
    });
    expect(res.fallbackUsed).toBe(false);
    expect(res.citations).toEqual([]);
  });

  it('prevents duplicate generation via clientRequestId and requires consent before replacing active plan', async () => {
    prismaMock.carePlan.findFirst.mockResolvedValueOnce({
      id: 'existing-req-plan',
      title: 'Existing',
    });

    const generateSpy = jest.fn();
    const service = createService({ name: 'spy', generateText: generateSpy });
    const replayed = await service.generate('user-1', {
      goal: 'Improve sleep',
      clientRequestId: 'req-123',
    });

    expect(replayed.replayed).toBe(true);
    expect(replayed.carePlan?.id).toBe('existing-req-plan');
    expect(generateSpy).not.toHaveBeenCalled();

    prismaMock.carePlan.findFirst.mockResolvedValueOnce({
      id: 'active-plan-1',
      title: 'Active Plan',
    });
    await expect(
      service.generate('user-1', { goal: 'New goal', replaceExisting: false }),
    ).rejects.toThrow(ConflictException);
  });

  it('enforces ownership and explicit consent on regenerate', async () => {
    const service = createService(new FakeLlmProvider(() => '{}'));

    prismaMock.carePlan.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.regenerate('foreign-plan', 'user-1', { confirmReplace: true }),
    ).rejects.toThrow(NotFoundException);

    prismaMock.carePlan.findFirst.mockResolvedValueOnce({
      id: 'plan-1',
      goal: 'Sleep',
      title: 'Sleep Plan',
      durationDays: 14,
    });
    await expect(
      service.regenerate('plan-1', 'user-1', { confirmReplace: false }),
    ).rejects.toThrow(ConflictException);
  });
});
