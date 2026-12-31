import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  CarePlanActivityCategory,
  CarePlanActivityStatus,
  CarePlanAdjustmentStatus,
  CarePlanFeedbackType,
  CarePlanStatus,
} from '@prisma/client';
import type { KnowledgeRetrievalService } from '../assistant/knowledge/knowledge-retrieval.service';
import type { PrismaService } from '../prisma/prisma.service';
import { CarePlanAdaptiveService } from './care-plan-adaptive.service';

describe('CarePlanAdaptiveService', () => {
  const txMock = {
    carePlanAdjustment: {
      update: jest.fn(),
    },
    carePlanActivity: {
      updateMany: jest.fn(),
    },
  };

  const prismaMock = {
    carePlan: {
      findFirst: jest.fn(),
    },
    carePlanActivity: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    carePlanAdjustment: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) =>
      fn(txMock),
    ),
  };

  const knowledgeMock = {
    retrieve: jest.fn(),
  };

  let service: CarePlanAdaptiveService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CarePlanAdaptiveService(
      prismaMock as unknown as PrismaService,
      knowledgeMock as unknown as KnowledgeRetrievalService,
    );
    knowledgeMock.retrieve.mockResolvedValue({
      results: [],
      skipped: false,
      effectiveQuery: '',
    });
  });

  it('triggers red-flag safety alert when feedback note contains urgent symptoms', async () => {
    prismaMock.carePlanActivity.findUnique.mockResolvedValueOnce({
      id: 'act-1',
      carePlan: { id: 'plan-1', userId: 'user-1' },
    });
    prismaMock.carePlanActivity.update.mockResolvedValueOnce({
      id: 'act-1',
      feedbackType: CarePlanFeedbackType.TOO_DIFFICULT,
      feedback: 'I have severe chest pain when walking',
    });

    const res = await service.submitActivityFeedback('act-1', 'user-1', {
      feedbackType: CarePlanFeedbackType.TOO_DIFFICULT,
      feedback: 'I have severe chest pain when walking',
    });

    expect(res.safetyAlert.triggered).toBe(true);
    expect(res.safetyAlert.triageLevel).toBe('urgent');
  });

  it('detects TOO_DIFFICULT and REPEATED_SKIPS patterns and creates pending adjustments without mutating activities', async () => {
    prismaMock.carePlan.findFirst.mockResolvedValueOnce({
      id: 'plan-1',
      title: 'Wellness Plan',
      status: CarePlanStatus.ACTIVE,
      goal: 'Better sleep',
    });
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-1',
        category: CarePlanActivityCategory.FITNESS,
        status: CarePlanActivityStatus.SKIPPED,
        estimatedDuration: 30,
        scheduledTime: '08:00',
        feedbackType: CarePlanFeedbackType.TOO_DIFFICULT,
        feedback: 'Too tiring',
      },
      {
        id: 'act-2',
        category: CarePlanActivityCategory.FITNESS,
        status: CarePlanActivityStatus.SKIPPED,
        estimatedDuration: 30,
        scheduledTime: '08:00',
        feedbackType: null,
        feedback: null,
      },
      {
        id: 'act-3',
        category: CarePlanActivityCategory.FITNESS,
        status: CarePlanActivityStatus.PENDING,
        estimatedDuration: 30,
        scheduledTime: '08:00',
        feedbackType: null,
        feedback: null,
      },
    ]);
    prismaMock.carePlanAdjustment.findMany.mockResolvedValueOnce([]);
    prismaMock.carePlanAdjustment.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: `adj-${String(data.triggerPattern)}`,
        ...data,
      }),
    );

    const res = await service.analyzeAndSuggestAdjustments('plan-1', 'user-1');

    expect(res.safetyAlert.triggered).toBe(false);
    expect(res.generated).toHaveLength(2);
    expect(res.generated.map((g: { triggerPattern: string }) => g.triggerPattern)).toEqual([
      'TOO_DIFFICULT:FITNESS',
      'REPEATED_SKIPS:FITNESS',
    ]);
    expect(txMock.carePlanActivity.updateMany).not.toHaveBeenCalled();
  });

  it('applies proposed action only on accept and preserves plan on reject', async () => {
    prismaMock.carePlanAdjustment.findUnique.mockResolvedValueOnce({
      id: 'adj-1',
      carePlanId: 'plan-1',
      userId: 'user-1',
      status: CarePlanAdjustmentStatus.PENDING,
      proposedAction: {
        type: 'REDUCE_DURATION',
        targetCategory: CarePlanActivityCategory.FITNESS,
        targetActivityIds: ['act-3'],
        suggestedDuration: 20,
      },
    });
    txMock.carePlanAdjustment.update.mockResolvedValueOnce({
      id: 'adj-1',
      status: CarePlanAdjustmentStatus.ACCEPTED,
    });
    txMock.carePlanActivity.updateMany.mockResolvedValueOnce({ count: 1 });

    const accepted = await service.acceptAdjustment('adj-1', 'user-1', {
      decisionNote: 'Looks good',
    });
    expect(accepted.updatedActivitiesCount).toBe(1);
    expect(txMock.carePlanActivity.updateMany).toHaveBeenCalledTimes(1);

    prismaMock.carePlanAdjustment.findUnique.mockResolvedValueOnce({
      id: 'adj-2',
      carePlanId: 'plan-1',
      userId: 'user-1',
      status: CarePlanAdjustmentStatus.PENDING,
      proposedAction: { type: 'REDUCE_DURATION', suggestedDuration: 15 },
    });
    prismaMock.carePlanAdjustment.update.mockResolvedValueOnce({
      id: 'adj-2',
      status: CarePlanAdjustmentStatus.REJECTED,
    });

    const rejected = await service.rejectAdjustment('adj-2', 'user-1', {
      decisionNote: 'Keep current duration',
    });
    expect(rejected.updatedActivitiesCount).toBe(0);
    expect(rejected.adjustment.status).toBe(CarePlanAdjustmentStatus.REJECTED);
  });

  it('enforces ownership and rejects re-deciding non-pending adjustments', async () => {
    prismaMock.carePlanAdjustment.findUnique.mockResolvedValueOnce({
      id: 'adj-1',
      userId: 'other-user',
      status: CarePlanAdjustmentStatus.PENDING,
    });
    await expect(service.acceptAdjustment('adj-1', 'user-1')).rejects.toThrow(
      NotFoundException,
    );

    prismaMock.carePlanAdjustment.findUnique.mockResolvedValueOnce({
      id: 'adj-1',
      userId: 'user-1',
      status: CarePlanAdjustmentStatus.ACCEPTED,
    });
    await expect(service.rejectAdjustment('adj-1', 'user-1')).rejects.toThrow(
      BadRequestException,
    );
  });
});
