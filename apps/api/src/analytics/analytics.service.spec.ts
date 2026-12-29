import { Test, TestingModule } from '@nestjs/testing';
import { CarePlanStatus, RoutineRecurrence } from '@prisma/client';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDaysToDateKey,
  dateKeyToUtcDate,
  getIndiaDateKey,
} from '../common/utils/date.util';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  const prismaMock = {
    routineTask: { findMany: jest.fn() },
    user: { count: jest.fn() },
    carePlan: { count: jest.fn(), updateMany: jest.fn() },
    assessment: { count: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.carePlan.updateMany.mockResolvedValue({ count: 0 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('computes admin 7-day completed / due adherence rate accurately', async () => {
    const todayKey = getIndiaDateKey();
    const yesterdayKey = addDaysToDateKey(todayKey, -1);
    const startDate = dateKeyToUtcDate(yesterdayKey);

    prismaMock.user.count.mockResolvedValue(5);
    prismaMock.carePlan.count.mockResolvedValue(2);
    prismaMock.assessment.count.mockResolvedValue(4);
    prismaMock.routineTask.findMany.mockResolvedValue([
      {
        dayNumber: 1,
        endDay: null,
        recurrence: RoutineRecurrence.DAILY,
        carePlan: { startDate, endDate: null, durationDays: 30 },
        // Completed only yesterday -> 1 completed / 2 due (yesterday + today) = 50%
        completions: [{ completedDate: dateKeyToUtcDate(yesterdayKey) }],
      },
      {
        dayNumber: 5,
        endDay: null,
        recurrence: RoutineRecurrence.ONCE,
        carePlan: { startDate, endDate: null, durationDays: 30 },
        // Future task -> 0 due in the last 7 days
        completions: [],
      },
    ]);

    const dashboard = await service.getAdminDashboard();

    expect(dashboard).toEqual({
      totalCustomers: 5,
      activeCarePlans: 2,
      submittedAssessments: 4,
      activeRoutineTasks: 2,
      dueRoutineTasks: 2,
      completedRoutineTasks: 1,
      routineCompletionRate: 50,
      period: 'LAST_7_DAYS',
    });
  });

  it('computes today adherence for active tasks due today', async () => {
    const todayStart = dateKeyToUtcDate(getIndiaDateKey());
    prismaMock.routineTask.findMany.mockResolvedValue([
      {
        id: 't1',
        dayNumber: 1,
        endDay: null,
        recurrence: RoutineRecurrence.DAILY,
        carePlan: { startDate: todayStart, endDate: null, durationDays: 30 },
        completions: [{ isCompleted: true }],
      },
      {
        id: 't2',
        dayNumber: 2,
        endDay: null,
        recurrence: RoutineRecurrence.ONCE,
        carePlan: { startDate: todayStart, endDate: null, durationDays: 30 },
        completions: [],
      },
    ]);

    const adherence = await service.getCustomerAdherence('user-1');

    expect(adherence).toEqual({
      totalTasks: 1,
      completedTasks: 1,
      pendingTasks: 0,
      adherenceRate: 100,
    });
  });

  it('does not count newly created tasks as missed on earlier days in weekly adherence', async () => {
    const todayKey = getIndiaDateKey();
    const sixDaysAgoKey = addDaysToDateKey(todayKey, -6);

    prismaMock.routineTask.findMany.mockResolvedValue([
      {
        id: 't-new',
        isActive: true,
        dayNumber: 1,
        endDay: null,
        recurrence: RoutineRecurrence.DAILY,
        createdAt: dateKeyToUtcDate(todayKey),
        updatedAt: dateKeyToUtcDate(todayKey),
        carePlan: {
          startDate: dateKeyToUtcDate(sixDaysAgoKey),
          endDate: null,
          durationDays: 30,
        },
        completions: [],
      },
    ]);

    const weekly = await service.getWeeklyAdherence('user-1');

    expect(weekly.totalTasks).toBe(1);
    expect(weekly.completedTasks).toBe(0);
    expect(weekly.pendingTasks).toBe(1);
  });

  it('preserves historical completions for soft-deleted tasks without counting future days as missed', async () => {
    const todayKey = getIndiaDateKey();
    const twoDaysAgoKey = addDaysToDateKey(todayKey, -2);
    const yesterdayKey = addDaysToDateKey(todayKey, -1);

    prismaMock.routineTask.findMany.mockResolvedValue([
      {
        id: 't-deleted',
        isActive: false,
        dayNumber: 1,
        endDay: null,
        recurrence: RoutineRecurrence.DAILY,
        createdAt: dateKeyToUtcDate(twoDaysAgoKey),
        updatedAt: dateKeyToUtcDate(yesterdayKey),
        carePlan: {
          startDate: dateKeyToUtcDate(twoDaysAgoKey),
          endDate: null,
          durationDays: 30,
        },
        completions: [
          {
            isCompleted: true,
            completedDate: dateKeyToUtcDate(twoDaysAgoKey),
          },
        ],
      },
    ]);

    const weekly = await service.getWeeklyAdherence('user-1');

    expect(weekly.totalTasks).toBe(1);
    expect(weekly.completedTasks).toBe(1);
    expect(weekly.adherenceRate).toBe(100);
  });

  it('includes COMPLETED care plans for the dates they were running', async () => {
    const todayKey = getIndiaDateKey();
    const threeDaysAgoKey = addDaysToDateKey(todayKey, -3);
    const yesterdayKey = addDaysToDateKey(todayKey, -1);

    prismaMock.routineTask.findMany.mockResolvedValue([
      {
        id: 't-completed-plan',
        isActive: true,
        dayNumber: 1,
        endDay: null,
        recurrence: RoutineRecurrence.DAILY,
        createdAt: dateKeyToUtcDate(threeDaysAgoKey),
        updatedAt: dateKeyToUtcDate(threeDaysAgoKey),
        carePlan: {
          startDate: dateKeyToUtcDate(threeDaysAgoKey),
          endDate: dateKeyToUtcDate(yesterdayKey),
          durationDays: 3,
        },
        completions: [
          {
            isCompleted: true,
            completedDate: dateKeyToUtcDate(threeDaysAgoKey),
          },
          {
            isCompleted: true,
            completedDate: dateKeyToUtcDate(yesterdayKey),
          },
        ],
      },
    ]);

    const weekly = await service.getWeeklyAdherence('user-1');

    expect(prismaMock.routineTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          carePlan: {
            userId: 'user-1',
            status: { in: [CarePlanStatus.ACTIVE, CarePlanStatus.COMPLETED] },
          },
        }),
      }),
    );
    expect(weekly.totalTasks).toBe(3);
    expect(weekly.completedTasks).toBe(2);
    expect(weekly.adherenceRate).toBe(67);
  });
});
