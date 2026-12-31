import { BadRequestException, NotFoundException } from '@nestjs/common';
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

  it('returns today activities using Asia/Kolkata date boundary', async () => {
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-1',
        carePlanId: 'plan-1',
        title: 'Morning Walk',
        scheduledDate: new Date('2026-12-30T19:00:00.000Z'), // 2026-12-31 00:30 IST
        status: CarePlanActivityStatus.PENDING,
      },
      {
        id: 'act-2',
        carePlanId: 'plan-1',
        title: 'Next Day Habit',
        scheduledDate: new Date('2027-01-01T00:00:00.000Z'), // 2027-01-01 05:30 IST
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
    expect(res.activities).toHaveLength(1);
    expect(res.activities[0].id).toBe('act-1');
  });

  it('groups chronological schedule and summarizes pending, completed, and skipped counts', async () => {
    prismaMock.carePlanActivity.findMany.mockResolvedValueOnce([
      {
        id: 'act-1',
        scheduledDate: new Date('2026-12-30T00:00:00.000Z'),
        status: CarePlanActivityStatus.COMPLETED,
      },
      {
        id: 'act-2',
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
        status: CarePlanActivityStatus.SKIPPED,
      },
      {
        id: 'act-3',
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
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
});
