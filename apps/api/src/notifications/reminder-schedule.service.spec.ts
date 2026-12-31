import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  CarePlanActivityCategory,
  NotificationStatus,
  NotificationType,
  ReminderFrequency,
} from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { ReminderScheduleService } from './reminder-schedule.service';

describe('ReminderScheduleService', () => {
  const prismaMock = {
    reminderSchedule: {
      count: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    notificationPreference: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    carePlanActivity: {
      findMany: jest.fn(),
    },
    notification: {
      create: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  let service: ReminderScheduleService;

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.reminderSchedule.count.mockResolvedValue(0);
    prismaMock.notificationPreference.findUnique.mockResolvedValue({
      timezone: 'Asia/Kolkata',
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
    prismaMock.notificationPreference.findMany.mockResolvedValue([]);
    prismaMock.notification.updateMany.mockResolvedValue({ count: 0 });
    service = new ReminderScheduleService(
      prismaMock as unknown as PrismaService,
    );
  });

  it('creates custom reminder schedule and enforces max 20 schedules and weekly daysOfWeek', async () => {
    prismaMock.reminderSchedule.create.mockResolvedValueOnce({
      id: 'sched-1',
      title: 'Morning Water',
      frequency: ReminderFrequency.WEEKLY,
      daysOfWeek: [1, 3, 5],
      reminderTime: '08:30',
      timezone: 'Asia/Kolkata',
    });

    const created = await service.createSchedule('user-1', {
      title: 'Morning Water',
      category: CarePlanActivityCategory.HYDRATION,
      frequency: ReminderFrequency.WEEKLY,
      reminderTime: '08:30',
      daysOfWeek: [5, 1, 3, 1],
    });
    expect(created.daysOfWeek).toEqual([1, 3, 5]);

    await expect(
      service.createSchedule('user-1', {
        title: 'Invalid Weekly',
        frequency: ReminderFrequency.WEEKLY,
        reminderTime: '08:30',
        daysOfWeek: [],
      }),
    ).rejects.toThrow(BadRequestException);

    prismaMock.reminderSchedule.count.mockResolvedValueOnce(20);
    await expect(
      service.createSchedule('user-1', {
        title: 'Over Cap',
        reminderTime: '09:00',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces ownership, cancels obsolete pending notifications on update/pause/delete, and supports resume', async () => {
    prismaMock.reminderSchedule.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.pauseSchedule('foreign-id', 'user-1'),
    ).rejects.toThrow(NotFoundException);

    prismaMock.reminderSchedule.findFirst.mockResolvedValue({
      id: 'sched-1',
      userId: 'user-1',
      frequency: ReminderFrequency.DAILY,
      daysOfWeek: [],
      timezone: 'Asia/Kolkata',
    });
    prismaMock.reminderSchedule.update.mockResolvedValueOnce({
      id: 'sched-1',
      reminderTime: '09:15',
    });
    await service.updateSchedule('sched-1', 'user-1', {
      reminderTime: '09:15',
    });
    expect(prismaMock.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: NotificationStatus.CANCELLED },
      }),
    );

    prismaMock.reminderSchedule.update.mockResolvedValueOnce({
      id: 'sched-1',
      isPaused: true,
    });
    const paused = await service.pauseSchedule('sched-1', 'user-1');
    expect(paused.isPaused).toBe(true);

    prismaMock.reminderSchedule.update.mockResolvedValueOnce({
      id: 'sched-1',
      isPaused: false,
    });
    const resumed = await service.resumeSchedule('sched-1', 'user-1');
    expect(resumed.isPaused).toBe(false);

    prismaMock.reminderSchedule.delete.mockResolvedValueOnce({ id: 'sched-1' });
    const deleted = await service.deleteSchedule('sched-1', 'user-1');
    expect(deleted).toEqual({ deleted: true, id: 'sched-1' });
  });

  it('computes deterministic suggested times excluding quiet hours and conflicting activities', async () => {
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      { scheduledTime: '08:30' },
    ]);
    prismaMock.reminderSchedule.findMany.mockResolvedValueOnce([
      { reminderTime: '19:30' },
    ]);

    const res = await service.getSuggestedTimes('user-1');
    const times = res.suggestions.map((s) => s.time);

    expect(times).not.toContain('08:30');
    expect(times).not.toContain('19:30');
    expect(res.suggestions.every((s) => s.isConfirmedSchedule === false)).toBe(
      true,
    );
  });

  it('plans custom reminders respecting timezone, day-of-week, quiet hours, and idempotency', async () => {
    // 2026-12-31 is Thursday (day 4). 08:35 IST = 03:05 UTC.
    const refDate = new Date('2026-12-31T03:05:00.000Z');
    prismaMock.reminderSchedule.findMany.mockResolvedValueOnce([
      {
        id: 'sched-thursday',
        userId: 'user-1',
        title: 'Thursday Stretch',
        frequency: ReminderFrequency.WEEKLY,
        daysOfWeek: [4],
        reminderTime: '08:30',
        timezone: 'Asia/Kolkata',
        isPaused: false,
      },
      {
        id: 'sched-monday',
        userId: 'user-1',
        title: 'Monday Only',
        frequency: ReminderFrequency.WEEKLY,
        daysOfWeek: [1],
        reminderTime: '08:30',
        timezone: 'Asia/Kolkata',
        isPaused: false,
      },
    ]);

    prismaMock.notification.create
      .mockResolvedValueOnce({ id: 'notif-1' })
      .mockRejectedValueOnce({ code: 'P2002' });
    prismaMock.reminderSchedule.update.mockResolvedValue({});

    const first = await service.planCustomReminderNotifications(refDate);
    expect(first.created).toBe(1);
    expect(prismaMock.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: NotificationType.ACTIVITY_REMINDER,
          idempotencyKey: 'custom-reminder:sched-thursday:2026-12-31',
        }),
      }),
    );

    // Second run hits P2002 -> 0 created
    prismaMock.reminderSchedule.findMany.mockResolvedValueOnce([
      {
        id: 'sched-thursday',
        userId: 'user-1',
        title: 'Thursday Stretch',
        frequency: ReminderFrequency.WEEKLY,
        daysOfWeek: [4],
        reminderTime: '08:30',
        timezone: 'Asia/Kolkata',
        isPaused: false,
      },
    ]);
    const second = await service.planCustomReminderNotifications(refDate);
    expect(second.created).toBe(0);
  });
});
