import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { CarePlanActivityStatus, CarePlanStatus } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { CarePlanScheduleService } from './care-plan-schedule.service';
import type { CarePlansService } from './care-plans.service';

describe('CarePlanScheduleService', () => {
  const prismaMock = {
    carePlan: {
      findFirst: jest.fn(),
    },
    carePlanActivity: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };

  const carePlansServiceMock = {
    transitionActivityStatus: jest.fn(),
  };

  let service: CarePlanScheduleService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CarePlanScheduleService(
      prismaMock as unknown as PrismaService,
      carePlansServiceMock as unknown as CarePlansService,
    );
    prismaMock.carePlan.findFirst.mockResolvedValue({
      id: 'plan-1',
      title: '14-Day Plan',
      status: CarePlanStatus.ACTIVE,
      startDate: new Date('2026-12-30T00:00:00.000Z'),
      endDate: new Date('2027-01-12T00:00:00.000Z'),
    });
  });

  it('rejects unauthorized or missing care plan access with NotFoundException', async () => {
    prismaMock.carePlan.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.listActivities('foreign-plan', 'user-1'),
    ).rejects.toThrow(NotFoundException);
  });

  it('returns today activities using Asia/Kolkata date boundary and sorts by scheduledTime', async () => {
    const baseCreatedAt = new Date('2026-12-30T00:00:00.000Z');
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-evening',
        carePlanId: 'plan-1',
        title: 'Evening Wind Down',
        scheduledDate: new Date('2026-12-30T19:00:00.000Z'), // 2026-12-31 00:30 IST
        scheduledTime: '20:00',
        createdAt: baseCreatedAt,
        status: CarePlanActivityStatus.PENDING,
      },
      {
        id: 'act-morning',
        carePlanId: 'plan-1',
        title: 'Morning Walk',
        scheduledDate: new Date('2026-12-30T19:00:00.000Z'), // 2026-12-31 00:30 IST
        scheduledTime: '07:30',
        createdAt: baseCreatedAt,
        status: CarePlanActivityStatus.PENDING,
      },
      {
        id: 'act-2',
        carePlanId: 'plan-1',
        title: 'Next Day Habit',
        scheduledDate: new Date('2027-01-01T00:00:00.000Z'), // 2027-01-01 05:30 IST
        scheduledTime: '08:00',
        createdAt: baseCreatedAt,
        status: CarePlanActivityStatus.PENDING,
      },
    ]);

    const res = await service.getTodayActivities(
      'plan-1',
      'user-1',
      new Date('2026-12-31T04:00:00.000Z'), // 2026-12-31 09:30 IST
    );

    expect(res.date).toBe('2026-12-31');
    expect(res.timezone).toBe('Asia/Kolkata');
    expect(res.activities).toHaveLength(2);
    expect(res.activities.map((a) => a.id)).toEqual([
      'act-morning',
      'act-evening',
    ]);
  });

  it('groups chronological schedule and summarizes pending, completed, and skipped counts', async () => {
    const baseCreatedAt = new Date('2026-12-30T00:00:00.000Z');
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-1',
        scheduledDate: new Date('2026-12-30T00:00:00.000Z'),
        createdAt: baseCreatedAt,
        status: CarePlanActivityStatus.COMPLETED,
      },
      {
        id: 'act-2',
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
        createdAt: baseCreatedAt,
        status: CarePlanActivityStatus.SKIPPED,
      },
      {
        id: 'act-3',
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
        createdAt: baseCreatedAt,
        status: CarePlanActivityStatus.PENDING,
      },
    ]);

    const schedule = await service.getSchedule('plan-1', 'user-1');

    expect(schedule.summary).toEqual({
      total: 3,
      pending: 1,
      completed: 1,
      skipped: 1,
    });
    expect(schedule.days).toHaveLength(2);
    expect(schedule.days[0].date).toBe('2026-12-30');
    expect(schedule.days[1].date).toBe('2026-12-31');
  });

  it('validates date filter format and delegates complete/skip transitions', async () => {
    await expect(
      service.listActivities('plan-1', 'user-1', { date: '31-12-2026' }),
    ).rejects.toThrow(BadRequestException);

    await service.completeActivity('act-1', 'user-1', 'Done!');
    expect(carePlansServiceMock.transitionActivityStatus).toHaveBeenCalledWith(
      'act-1',
      'user-1',
      CarePlanActivityStatus.COMPLETED,
      'Done!',
    );

    await service.skipActivity('act-2', 'user-1', 'Busy');
    expect(carePlansServiceMock.transitionActivityStatus).toHaveBeenCalledWith(
      'act-2',
      'user-1',
      CarePlanActivityStatus.SKIPPED,
      'Busy',
    );
  });

  it('reschedules a pending owned activity within care plan bounds', async () => {
    prismaMock.carePlanActivity.findUnique.mockResolvedValueOnce({
      id: 'act-1',
      status: CarePlanActivityStatus.PENDING,
      carePlan: {
        id: 'plan-1',
        userId: 'user-1',
        startDate: new Date('2026-12-30T00:00:00.000Z'),
        endDate: new Date('2027-01-12T00:00:00.000Z'),
      },
    });
    prismaMock.carePlanActivity.update.mockResolvedValueOnce({
      id: 'act-1',
      scheduledDate: new Date('2027-01-03T00:00:00.000Z'),
      scheduledTime: '09:00',
      feedback: 'Moved to Sunday morning',
    });

    const updated = await service.rescheduleActivity('act-1', 'user-1', {
      scheduledDate: '2027-01-03T00:00:00.000Z',
      scheduledTime: '09:00',
      feedback: 'Moved to Sunday morning',
    });

    expect(updated.scheduledDateKey).toBe('2027-01-03');
    expect(updated.scheduledTime).toBe('09:00');
  });

  it('rejects rescheduling for foreign user, non-pending status, out-of-bounds date, and duplicate conflict', async () => {
    prismaMock.carePlanActivity.findUnique.mockResolvedValueOnce({
      id: 'act-1',
      status: CarePlanActivityStatus.PENDING,
      carePlan: {
        id: 'plan-1',
        userId: 'other-user',
        startDate: new Date('2026-12-30T00:00:00.000Z'),
        endDate: new Date('2027-01-12T00:00:00.000Z'),
      },
    });
    await expect(
      service.rescheduleActivity('act-1', 'user-1', {
        scheduledDate: '2027-01-03T00:00:00.000Z',
      }),
    ).rejects.toThrow(NotFoundException);

    prismaMock.carePlanActivity.findUnique.mockResolvedValueOnce({
      id: 'act-1',
      status: CarePlanActivityStatus.COMPLETED,
      carePlan: {
        id: 'plan-1',
        userId: 'user-1',
        startDate: new Date('2026-12-30T00:00:00.000Z'),
        endDate: new Date('2027-01-12T00:00:00.000Z'),
      },
    });
    await expect(
      service.rescheduleActivity('act-1', 'user-1', {
        scheduledDate: '2027-01-03T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);

    prismaMock.carePlanActivity.findUnique.mockResolvedValueOnce({
      id: 'act-1',
      status: CarePlanActivityStatus.PENDING,
      carePlan: {
        id: 'plan-1',
        userId: 'user-1',
        startDate: new Date('2026-12-30T00:00:00.000Z'),
        endDate: new Date('2027-01-12T00:00:00.000Z'),
      },
    });
    await expect(
      service.rescheduleActivity('act-1', 'user-1', {
        scheduledDate: '2027-02-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);

    prismaMock.carePlanActivity.findUnique.mockResolvedValueOnce({
      id: 'act-1',
      status: CarePlanActivityStatus.PENDING,
      carePlan: {
        id: 'plan-1',
        userId: 'user-1',
        startDate: new Date('2026-12-30T00:00:00.000Z'),
        endDate: new Date('2027-01-12T00:00:00.000Z'),
      },
    });
    prismaMock.carePlanActivity.update.mockRejectedValueOnce({ code: 'P2002' });
    await expect(
      service.rescheduleActivity('act-1', 'user-1', {
        scheduledDate: '2027-01-03T00:00:00.000Z',
      }),
    ).rejects.toThrow(ConflictException);
  });
});
