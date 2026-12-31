import type { ConfigService } from '@nestjs/config';
import {
  CarePlanActivityCategory,
  CarePlanActivityStatus,
  CarePlanStatus,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
} from '@prisma/client';
import type { CarePlanProgressService } from '../care-plans/care-plan-progress.service';
import type { PrismaService } from '../prisma/prisma.service';
import { CarePlanReminderService } from './care-plan-reminder.service';
import type { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationSchedulerService } from './notification-scheduler.service';

describe('CarePlanReminderService', () => {
  const prismaMock = {
    carePlanActivity: {
      findMany: jest.fn(),
    },
    carePlan: {
      findMany: jest.fn(),
    },
    notificationPreference: {
      findMany: jest.fn(),
    },
    notification: {
      create: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  const configMock = {
    get: jest.fn((_key: string, fallback?: unknown) => fallback),
  };

  const progressMock = {
    getPlanProgress: jest.fn(),
  };

  let service: CarePlanReminderService;

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.notificationPreference.findMany.mockResolvedValue([]);
    prismaMock.notification.create.mockResolvedValue({ id: 'notif-1' });
    service = new CarePlanReminderService(
      prismaMock as unknown as PrismaService,
      configMock as unknown as ConfigService,
      progressMock as unknown as CarePlanProgressService,
    );
  });

  it('creates privacy-safe upcoming activity reminders within lead window and queries only PENDING activities', async () => {
    // 2026-12-31 07:50 IST = 02:20 UTC (10 min before 08:00 scheduledTime)
    const refDate = new Date('2026-12-31T02:20:00.000Z');
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-hydration',
        category: CarePlanActivityCategory.HYDRATION,
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
        scheduledTime: '08:00',
        carePlan: { id: 'plan-1', userId: 'user-1' },
      },
    ]);

    const res = await service.planUpcomingActivityReminders(refDate);

    expect(res.created).toBe(1);
    expect(prismaMock.carePlanActivity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: CarePlanActivityStatus.PENDING,
          carePlan: { status: CarePlanStatus.ACTIVE },
        }),
      }),
    );
    expect(prismaMock.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-1',
          type: NotificationType.ACTIVITY_REMINDER,
          channel: NotificationChannel.BOTH,
          title: 'Hydration check-in',
          idempotencyKey: 'activity-reminder:act-hydration:2026-12-31',
        }),
      }),
    );
  });

  it('skips reminders during quiet hours and when user opted out', async () => {
    const refDate = new Date('2026-12-31T02:20:00.000Z'); // 07:50 IST
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-quiet',
        category: CarePlanActivityCategory.SLEEP,
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
        scheduledTime: '08:00',
        carePlan: { id: 'plan-1', userId: 'user-quiet' },
      },
      {
        id: 'act-optout',
        category: CarePlanActivityCategory.FITNESS,
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
        scheduledTime: '08:00',
        carePlan: { id: 'plan-2', userId: 'user-optout' },
      },
    ]);

    prismaMock.notificationPreference.findMany.mockResolvedValueOnce([
      {
        userId: 'user-quiet',
        pushEnabled: true,
        inAppEnabled: true,
        activityReminders: true,
        streakMilestones: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '08:30',
        timezone: 'Asia/Kolkata',
      },
      {
        userId: 'user-optout',
        pushEnabled: true,
        inAppEnabled: true,
        activityReminders: false,
        streakMilestones: true,
        quietHoursStart: null,
        quietHoursEnd: null,
        timezone: 'Asia/Kolkata',
      },
    ]);

    const res = await service.planUpcomingActivityReminders(refDate);
    expect(res.created).toBe(0);
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
  });

  it('respects user timezone boundaries when evaluating upcoming reminders', async () => {
    // 2026-12-31 12:50 UTC = 07:50 EST (America/New_York, 10 min before 08:00)
    const refDate = new Date('2026-12-31T12:50:00.000Z');
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-ny',
        category: CarePlanActivityCategory.MINDFULNESS,
        scheduledDate: new Date('2026-12-31T12:00:00.000Z'),
        scheduledTime: '08:00',
        carePlan: { id: 'plan-ny', userId: 'user-ny' },
      },
    ]);
    prismaMock.notificationPreference.findMany.mockResolvedValueOnce([
      {
        userId: 'user-ny',
        pushEnabled: true,
        inAppEnabled: true,
        activityReminders: true,
        streakMilestones: true,
        quietHoursStart: null,
        quietHoursEnd: null,
        timezone: 'America/New_York',
      },
    ]);

    const res = await service.planUpcomingActivityReminders(refDate);
    expect(res.created).toBe(1);
  });

  it('creates missed-activity reminders only after configurable grace period and prevents duplicates', async () => {
    // 09:05 IST (65 min after 08:00, grace=60)
    const refDate = new Date('2026-12-31T03:35:00.000Z');
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-missed',
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
        scheduledTime: '08:00',
        carePlan: { id: 'plan-1', userId: 'user-1' },
      },
    ]);
    prismaMock.notification.create
      .mockResolvedValueOnce({ id: 'notif-missed' })
      .mockRejectedValueOnce({ code: 'P2002' });

    const first = await service.planMissedActivityReminders(refDate);
    expect(first.created).toBe(1);

    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-missed',
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
        scheduledTime: '08:00',
        carePlan: { id: 'plan-1', userId: 'user-1' },
      },
    ]);
    const second = await service.planMissedActivityReminders(refDate);
    expect(second.created).toBe(0);
  });

  it('creates streak milestone notifications once per milestone and skips incomplete progress', async () => {
    const refDate = new Date('2026-12-31T05:00:00.000Z');
    prismaMock.carePlan.findMany.mockResolvedValueOnce([
      { id: 'plan-empty', userId: 'user-1' },
      { id: 'plan-7d', userId: 'user-2' },
    ]);

    progressMock.getPlanProgress
      .mockResolvedValueOnce({
        overall: { total: 0 },
        streaks: { currentStreak: 0 },
      })
      .mockResolvedValueOnce({
        overall: { total: 10 },
        streaks: { currentStreak: 7 },
      });

    const res = await service.planStreakMilestoneNotifications(refDate);
    expect(res.created).toBe(2); // 3-day and 7-day milestones
    expect(prismaMock.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          idempotencyKey: 'streak-milestone:user-2:plan-7d:7',
          type: NotificationType.STREAK_MILESTONE,
        }),
      }),
    );
  });

  it('cancels pending reminders for completed or skipped activities', async () => {
    prismaMock.notification.updateMany.mockResolvedValueOnce({ count: 2 });

    const cancelled = await service.cancelPendingRemindersForActivity(
      'act-1',
      'user-1',
    );
    expect(cancelled).toBe(2);
    expect(prismaMock.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'user-1',
          status: NotificationStatus.PENDING,
        }),
        data: { status: NotificationStatus.CANCELLED },
      }),
    );
  });

  it('prevents concurrent scheduler planning overlap', async () => {
    const dispatcherMock = {
      isEnabled: jest.fn(() => true),
      dispatchDueNotifications: jest.fn(),
      checkPendingReceipts: jest.fn(),
    };
    let resolveCycle: (() => void) | null = null;
    const reminderMock = {
      runReminderPlanningCycle: jest.fn(
        () =>
          new Promise<{
            upcomingCreated: number;
            missedCreated: number;
            streakCreated: number;
          }>((resolve) => {
            resolveCycle = () =>
              resolve({
                upcomingCreated: 1,
                missedCreated: 0,
                streakCreated: 0,
              });
          }),
      ),
    };

    const scheduler = new NotificationSchedulerService(
      dispatcherMock as unknown as NotificationDispatcherService,
      reminderMock as unknown as CarePlanReminderService,
    );

    const p1 = scheduler.handleReminderPlanningCron();
    const p2 = scheduler.handleReminderPlanningCron();
    expect(reminderMock.runReminderPlanningCycle).toHaveBeenCalledTimes(1);

    resolveCycle!();
    await Promise.all([p1, p2]);
  });
});
