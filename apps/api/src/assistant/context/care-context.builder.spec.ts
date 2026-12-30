import { BadRequestException } from '@nestjs/common';
import {
  AssessmentSeverity,
  AssessmentStatus,
  CarePlanStatus,
  RoutineRecurrence,
  TimeOfDay,
} from '@prisma/client';
import type { AnalyticsService } from '../../analytics/analytics.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { RoutinesService } from '../../routines/routines.service';
import {
  CARE_CONTEXT_TIMEZONE,
  CareContextBuilder,
} from './care-context.builder';

function buildSevenDayProgress(rates: { date: string; total: number; completed: number }[]) {
  const dailyProgress = rates.map((day) => {
    const pending = day.total - day.completed;
    return {
      date: day.date,
      totalTasks: day.total,
      completedTasks: day.completed,
      pendingTasks: pending,
      adherenceRate: day.total === 0 ? 0 : Math.round((day.completed / day.total) * 100),
    };
  });
  const totalTasks = dailyProgress.reduce((s, d) => s + d.totalTasks, 0);
  const completedTasks = dailyProgress.reduce((s, d) => s + d.completedTasks, 0);
  const pendingTasks = totalTasks - completedTasks;
  return {
    period: 'LAST_7_DAYS',
    startDate: dailyProgress[0]?.date ?? '2026-12-24',
    endDate: dailyProgress[dailyProgress.length - 1]?.date ?? '2026-12-30',
    totalTasks,
    completedTasks,
    pendingTasks,
    adherenceRate: totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100),
    today: dailyProgress[dailyProgress.length - 1] ?? {
      date: '2026-12-30',
      totalTasks: 0,
      completedTasks: 0,
      pendingTasks: 0,
      adherenceRate: 0,
    },
    dailyProgress,
  };
}

describe('CareContextBuilder', () => {
  const prismaMock = {
    assessment: {
      findFirst: jest.fn(),
    },
    carePlan: {
      findFirst: jest.fn(),
    },
  };

  const routinesMock = {
    findAll: jest.fn(),
  };

  const analyticsMock = {
    getWeeklyAdherence: jest.fn(),
  };

  let builder: CareContextBuilder;

  beforeEach(() => {
    jest.clearAllMocks();
    builder = new CareContextBuilder(
      prismaMock as unknown as PrismaService,
      routinesMock as unknown as RoutinesService,
      analyticsMock as unknown as AnalyticsService,
    );
  });

  it('rejects empty or whitespace userId to prevent unscoped queries', async () => {
    await expect(builder.build('   ')).rejects.toThrow(BadRequestException);
    expect(prismaMock.assessment.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.carePlan.findFirst).not.toHaveBeenCalled();
  });

  it('builds complete structured health context without PII or raw assessment notes', async () => {
    const now = new Date('2026-12-30T10:00:00.000Z');
    prismaMock.assessment.findFirst.mockResolvedValue({
      id: 'assess-2',
      score: 62,
      severity: AssessmentSeverity.HIGH,
      status: AssessmentStatus.SUBMITTED,
      rootCauses: ['Elevated Stress', 'Sleep Deficit'],
      recommendedPlan: {
        title: '45-Day Recovery',
        durationDays: 45,
        rationale: 'Targets elevated stress and sleep deficit.',
        suggestedTasks: [
          {
            title: 'Evening Wind-Down',
            timeOfDay: 'EVENING',
            recurrence: 'DAILY',
            secretExtra: 'should-be-dropped',
          },
        ],
        rawInternalNotes: 'must-not-appear',
      },
      explanation: 'Your score is 62/100 indicating high focus areas.',
      submittedAt: new Date('2026-12-29T06:00:00.000Z'),
      brand: { name: 'Vitality Care', slug: 'vitality-care' },
    });

    prismaMock.carePlan.findFirst.mockResolvedValue({
      id: 'plan-active',
      title: '30-Day Daily Wellness Reset',
      description: 'Daily hydration and evening wind-down.',
      status: CarePlanStatus.ACTIVE,
      durationDays: 30,
      startDate: new Date('2026-12-26T06:00:00.000Z'),
      endDate: new Date('2027-01-25T06:00:00.000Z'),
      brand: { name: 'Vitality Care', slug: 'vitality-care' },
    });

    routinesMock.findAll.mockResolvedValue([
      {
        id: 'task-1',
        carePlanId: 'plan-active',
        title: 'Morning Hydration',
        description: 'Drink 500ml water.',
        timeOfDay: TimeOfDay.MORNING,
        recurrence: RoutineRecurrence.DAILY,
        dayNumber: 1,
        completions: [{ isCompleted: true, completedDate: now }],
      },
      {
        id: 'task-2',
        carePlanId: 'plan-active',
        title: 'Weekly Scalp Mask',
        description: 'Apply gently once a week.',
        timeOfDay: TimeOfDay.EVENING,
        recurrence: RoutineRecurrence.WEEKLY,
        dayNumber: 5,
        completions: [],
      },
    ]);

    analyticsMock.getWeeklyAdherence.mockResolvedValue(
      buildSevenDayProgress([
        { date: '2026-12-24', total: 2, completed: 0 },
        { date: '2026-12-25', total: 2, completed: 1 },
        { date: '2026-12-26', total: 2, completed: 1 },
        { date: '2026-12-27', total: 2, completed: 2 },
        { date: '2026-12-28', total: 2, completed: 2 },
        { date: '2026-12-29', total: 2, completed: 1 },
        { date: '2026-12-30', total: 2, completed: 1 },
      ]),
    );

    const ctx = await builder.build('user-a', now);

    // Privacy check: `answers` (containing notes) must NOT be selected in Prisma query
    const assessmentCall = prismaMock.assessment.findFirst.mock.calls[0][0] as {
      where: { userId: string };
      select: Record<string, unknown>;
    };
    expect(assessmentCall.where).toEqual({ userId: 'user-a' });
    expect(assessmentCall.select).not.toHaveProperty('answers');
    expect(assessmentCall.select).not.toHaveProperty('user');
    expect(assessmentCall.select).not.toHaveProperty('userId');

    // User isolation across every service/query
    expect(prismaMock.carePlan.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'user-a',
          status: CarePlanStatus.ACTIVE,
          OR: [{ endDate: null }, { endDate: { gte: now } }],
        },
      }),
    );
    expect(routinesMock.findAll).toHaveBeenCalledWith('user-a');
    expect(analyticsMock.getWeeklyAdherence).toHaveBeenCalledWith('user-a');

    expect(ctx.timezone).toBe(CARE_CONTEXT_TIMEZONE);
    expect(ctx.generatedAt).toBe(now.toISOString());

    // Assessment assertions & unsafe field stripping
    expect(ctx.assessment).toEqual(
      expect.objectContaining({
        id: 'assess-2',
        score: 62,
        severity: AssessmentSeverity.HIGH,
        rootCauses: ['Elevated Stress', 'Sleep Deficit'],
        submittedDateKey: '2026-12-29',
      }),
    );
    expect(ctx.assessment?.recommendedPlan).toEqual({
      title: '45-Day Recovery',
      durationDays: 45,
      rationale: 'Targets elevated stress and sleep deficit.',
      suggestedTasks: [
        {
          title: 'Evening Wind-Down',
          timeOfDay: 'EVENING',
          recurrence: 'DAILY',
        },
      ],
    });
    expect(JSON.stringify(ctx)).not.toContain('must-not-appear');
    expect(JSON.stringify(ctx)).not.toContain('should-be-dropped');

    // Care plan progress (Dec 26 -> Dec 30 = Day 5 of 30)
    expect(ctx.carePlan?.progress).toEqual({
      currentDay: 5,
      durationDays: 30,
      daysRemaining: 25,
      percentComplete: 17,
      hasStarted: true,
    });

    // Routines recurrence & completion state
    expect(ctx.todayRoutines).toEqual([
      {
        id: 'task-1',
        carePlanId: 'plan-active',
        title: 'Morning Hydration',
        description: 'Drink 500ml water.',
        timeOfDay: TimeOfDay.MORNING,
        recurrence: RoutineRecurrence.DAILY,
        dayNumber: 1,
        isCompleted: true,
      },
      {
        id: 'task-2',
        carePlanId: 'plan-active',
        title: 'Weekly Scalp Mask',
        description: 'Apply gently once a week.',
        timeOfDay: TimeOfDay.EVENING,
        recurrence: RoutineRecurrence.WEEKLY,
        dayNumber: 5,
        isCompleted: false,
      },
    ]);

    // Weekly trend & yesterday snapshot
    expect(ctx.weeklyProgress.activeDays).toBe(7);
    expect(ctx.weeklyProgress.trend).toBe('IMPROVING');
    expect(ctx.weeklyProgress.yesterday?.date).toBe('2026-12-29');
    expect(ctx.weeklyProgress.yesterday?.pendingTasks).toBe(1);
  });

  it('handles missing assessment, care plan, routines, and weekly activity gracefully', async () => {
    const now = new Date('2026-12-30T10:00:00.000Z');
    prismaMock.assessment.findFirst.mockResolvedValue(null);
    prismaMock.carePlan.findFirst.mockResolvedValue(null);
    routinesMock.findAll.mockResolvedValue([]);
    analyticsMock.getWeeklyAdherence.mockResolvedValue(
      buildSevenDayProgress([
        { date: '2026-12-24', total: 0, completed: 0 },
        { date: '2026-12-25', total: 0, completed: 0 },
        { date: '2026-12-26', total: 0, completed: 0 },
        { date: '2026-12-27', total: 0, completed: 0 },
        { date: '2026-12-28', total: 0, completed: 0 },
        { date: '2026-12-29', total: 0, completed: 0 },
        { date: '2026-12-30', total: 0, completed: 0 },
      ]),
    );

    const ctx = await builder.build('user-empty', now);

    expect(ctx.assessment).toBeNull();
    expect(ctx.carePlan).toBeNull();
    expect(ctx.todayRoutines).toEqual([]);
    expect(ctx.weeklyProgress.totalTasks).toBe(0);
    expect(ctx.weeklyProgress.adherenceRate).toBe(0);
    expect(ctx.weeklyProgress.activeDays).toBe(0);
    expect(ctx.weeklyProgress.trend).toBe('NO_DATA');
    expect(ctx.weeklyProgress.yesterday?.date).toBe('2026-12-29');
  });

  it('selects only the latest assessment via deterministic descending order', async () => {
    prismaMock.assessment.findFirst.mockResolvedValue(null);
    prismaMock.carePlan.findFirst.mockResolvedValue(null);
    routinesMock.findAll.mockResolvedValue([]);
    analyticsMock.getWeeklyAdherence.mockResolvedValue(buildSevenDayProgress([]));

    await builder.build('user-a', new Date('2026-12-30T10:00:00.000Z'));

    expect(prismaMock.assessment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-a' },
        orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it('selects active non-expired care plan ordered by startDate desc then createdAt desc', async () => {
    const now = new Date('2026-12-30T10:00:00.000Z');
    prismaMock.assessment.findFirst.mockResolvedValue(null);
    prismaMock.carePlan.findFirst.mockResolvedValue({
      id: 'plan-newest-active',
      title: 'Current Active Plan',
      description: null,
      status: CarePlanStatus.ACTIVE,
      durationDays: 21,
      startDate: new Date('2026-12-31T00:00:00.000Z'), // future start
      endDate: new Date('2027-01-21T00:00:00.000Z'),
      brand: { name: 'Vitality Care', slug: 'vitality-care' },
    });
    routinesMock.findAll.mockResolvedValue([]);
    analyticsMock.getWeeklyAdherence.mockResolvedValue(buildSevenDayProgress([]));

    const ctx = await builder.build('user-a', now);

    expect(prismaMock.carePlan.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'user-a',
          status: CarePlanStatus.ACTIVE,
          OR: [{ endDate: null }, { endDate: { gte: now } }],
        },
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
    expect(ctx.carePlan?.id).toBe('plan-newest-active');
    expect(ctx.carePlan?.progress).toEqual({
      currentDay: 0,
      durationDays: 21,
      daysRemaining: 21,
      percentComplete: 0,
      hasStarted: false,
    });
  });

  it('respects Asia/Kolkata midnight boundary when computing date keys and plan day', async () => {
    // 2026-12-30 19:00:00 UTC == 2026-12-31 00:30:00 IST
    const istNextDay = new Date('2026-12-30T19:00:00.000Z');

    prismaMock.assessment.findFirst.mockResolvedValue({
      id: 'assess-ist',
      score: 40,
      severity: AssessmentSeverity.MODERATE,
      status: AssessmentStatus.SUBMITTED,
      rootCauses: ['Moderate Stress'],
      recommendedPlan: null,
      explanation: null,
      // 2026-12-29 19:30:00 UTC == 2026-12-30 01:00:00 IST
      submittedAt: new Date('2026-12-29T19:30:00.000Z'),
      brand: { name: 'Vitality Care', slug: 'vitality-care' },
    });
    prismaMock.carePlan.findFirst.mockResolvedValue({
      id: 'plan-ist',
      title: 'IST Boundary Plan',
      description: null,
      status: CarePlanStatus.ACTIVE,
      durationDays: 10,
      // 2026-12-29 20:00:00 UTC == 2026-12-30 01:30:00 IST -> Dec 31 IST is Day 2
      startDate: new Date('2026-12-29T20:00:00.000Z'),
      endDate: new Date('2027-01-08T20:00:00.000Z'),
      brand: { name: 'Vitality Care', slug: 'vitality-care' },
    });
    routinesMock.findAll.mockResolvedValue([]);
    analyticsMock.getWeeklyAdherence.mockResolvedValue(buildSevenDayProgress([]));

    const ctx = await builder.build('user-ist', istNextDay);

    expect(ctx.assessment?.submittedDateKey).toBe('2026-12-30');
    expect(ctx.carePlan?.startDateKey).toBe('2026-12-30');
    expect(ctx.carePlan?.endDateKey).toBe('2027-01-09');
    expect(ctx.carePlan?.progress.currentDay).toBe(2);
    expect(ctx.carePlan?.progress.daysRemaining).toBe(8);
  });

  it('classifies DECLINING and STEADY weekly trends accurately', async () => {
    prismaMock.assessment.findFirst.mockResolvedValue(null);
    prismaMock.carePlan.findFirst.mockResolvedValue(null);
    routinesMock.findAll.mockResolvedValue([]);

    analyticsMock.getWeeklyAdherence.mockResolvedValueOnce(
      buildSevenDayProgress([
        { date: '2026-12-27', total: 2, completed: 2 },
        { date: '2026-12-28', total: 2, completed: 2 },
        { date: '2026-12-29', total: 2, completed: 0 },
        { date: '2026-12-30', total: 2, completed: 1 },
      ]),
    );

    const declining = await builder.build('user-a');
    expect(declining.weeklyProgress.trend).toBe('DECLINING');

    analyticsMock.getWeeklyAdherence.mockResolvedValueOnce(
      buildSevenDayProgress([
        { date: '2026-12-29', total: 2, completed: 1 },
        { date: '2026-12-30', total: 2, completed: 1 },
      ]),
    );

    const steady = await builder.build('user-a');
    expect(steady.weeklyProgress.trend).toBe('STEADY');
  });

  it('degrades gracefully on partial section errors without leaking error messages', async () => {
    prismaMock.assessment.findFirst.mockRejectedValue(
      new Error('DB connection string secret'),
    );
    prismaMock.carePlan.findFirst.mockResolvedValue(null);
    routinesMock.findAll.mockRejectedValue(new Error('timeout'));
    analyticsMock.getWeeklyAdherence.mockRejectedValue(new Error('timeout'));

    const ctx = await builder.build('user-a', new Date('2026-12-30T10:00:00.000Z'));

    expect(ctx.assessment).toBeNull();
    expect(ctx.carePlan).toBeNull();
    expect(ctx.todayRoutines).toEqual([]);
    expect(ctx.weeklyProgress.trend).toBe('NO_DATA');
    expect(ctx.weeklyProgress.startDate).toBe('2026-12-24');
    expect(ctx.weeklyProgress.endDate).toBe('2026-12-30');
  });
});
