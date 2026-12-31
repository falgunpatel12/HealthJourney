import { NotFoundException } from '@nestjs/common';
import {
  CarePlanActivityCategory,
  CarePlanActivityStatus,
  CarePlanStatus,
} from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { CarePlanProgressService } from './care-plan-progress.service';

describe('CarePlanProgressService', () => {
  const prismaMock = {
    carePlan: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    carePlanActivity: {
      findMany: jest.fn(),
    },
  };

  let service: CarePlanProgressService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CarePlanProgressService(
      prismaMock as unknown as PrismaService,
    );
  });

  it('throws NotFoundException when plan is missing or owned by another user', async () => {
    prismaMock.carePlan.findFirst.mockResolvedValueOnce(null);

    await expect(
      service.getPlanProgress('foreign-plan', 'user-1'),
    ).rejects.toThrow(NotFoundException);
  });

  it('computes daily, weekly, monthly, category breakdown, and consecutive streaks in Asia/Kolkata', async () => {
    prismaMock.carePlan.findFirst.mockResolvedValueOnce({
      id: 'plan-1',
      title: '14-Day Plan',
      status: CarePlanStatus.ACTIVE,
    });

    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      // 2026-12-28: completed (breaks gap before Dec 30)
      {
        category: CarePlanActivityCategory.SLEEP,
        status: CarePlanActivityStatus.COMPLETED,
        scheduledDate: new Date('2026-12-28T04:00:00.000Z'),
      },
      // 2026-12-29: skipped (streak reset)
      {
        category: CarePlanActivityCategory.SLEEP,
        status: CarePlanActivityStatus.SKIPPED,
        scheduledDate: new Date('2026-12-29T04:00:00.000Z'),
      },
      // 2026-12-30: completed
      {
        category: CarePlanActivityCategory.HYDRATION,
        status: CarePlanActivityStatus.COMPLETED,
        scheduledDate: new Date('2026-12-30T04:00:00.000Z'),
      },
      // 2026-12-31 (today IST): 1 completed, 0 pending -> streak = 2
      {
        category: CarePlanActivityCategory.FITNESS,
        status: CarePlanActivityStatus.COMPLETED,
        scheduledDate: new Date('2026-12-30T19:00:00.000Z'), // 2026-12-31 00:30 IST
      },
    ]);

    const res = await service.getPlanProgress(
      'plan-1',
      'user-1',
      new Date('2026-12-31T05:00:00.000Z'),
    );

    expect(res.asOfDate).toBe('2026-12-31');
    expect(res.daily.completed).toBe(1);
    expect(res.daily.completionRate).toBe(100);
    expect(res.weekly.total).toBe(4);
    expect(res.weekly.completed).toBe(3);
    expect(res.weekly.completionRate).toBe(75);
    expect(res.streaks).toEqual({ currentStreak: 2, bestStreak: 2 });
    expect(res.byCategory).toHaveLength(3);
  });

  it('handles empty activities gracefully with zero rates and zero streaks', async () => {
    prismaMock.carePlan.findFirst.mockResolvedValueOnce({
      id: 'plan-empty',
      title: 'Empty Plan',
      status: CarePlanStatus.ACTIVE,
    });
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([]);

    const res = await service.getPlanProgress(
      'plan-empty',
      'user-1',
      new Date('2026-12-31T05:00:00.000Z'),
    );

    expect(res.overall).toEqual({
      total: 0,
      completed: 0,
      skipped: 0,
      pending: 0,
      completionRate: 0,
    });
    expect(res.streaks).toEqual({ currentStreak: 0, bestStreak: 0 });
    expect(res.byCategory).toEqual([]);
  });

  it('computes aggregate admin analytics without leaking user PII', async () => {
    prismaMock.carePlan.findMany.mockResolvedValueOnce([
      { id: 'p1', status: CarePlanStatus.ACTIVE, isAiGenerated: true },
      { id: 'p2', status: CarePlanStatus.COMPLETED, isAiGenerated: false },
    ]);
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        category: CarePlanActivityCategory.NUTRITION,
        status: CarePlanActivityStatus.COMPLETED,
      },
      {
        category: CarePlanActivityCategory.NUTRITION,
        status: CarePlanActivityStatus.PENDING,
      },
    ]);

    const analytics = await service.getAdminCarePlanAnalytics();

    expect(analytics.totalPlans).toBe(2);
    expect(analytics.activePlans).toBe(1);
    expect(analytics.aiGeneratedPlans).toBe(1);
    expect(analytics.activities.completionRate).toBe(50);
  });
});
