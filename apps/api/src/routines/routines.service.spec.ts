import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { RoutineRecurrence } from '@prisma/client';
import { RoutinesService } from './routines.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDaysToDateKey,
  dateKeyToUtcDate,
  getIndiaDateKey,
} from '../common/utils/date.util';

describe('RoutinesService', () => {
  let service: RoutinesService;
  const prismaMock = {
    carePlan: { findUnique: jest.fn(), updateMany: jest.fn() },
    routineTask: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    routineCompletion: { upsert: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.carePlan.updateMany.mockResolvedValue({ count: 0 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoutinesService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<RoutinesService>(RoutinesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('rejects routine task creation beyond care plan durationDays', async () => {
    prismaMock.carePlan.findUnique.mockResolvedValue({
      id: 'cp-1',
      status: 'ACTIVE',
      durationDays: 14,
    });

    await expect(
      service.create({
        carePlanId: 'cp-1',
        title: 'Morning Walk',
        dayNumber: 15,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects completing another user routine task', async () => {
    prismaMock.routineTask.findUnique.mockResolvedValue({
      id: 'task-1',
      isActive: true,
      dayNumber: 1,
      recurrence: RoutineRecurrence.DAILY,
      carePlan: {
        userId: 'other-user',
        status: 'ACTIVE',
        durationDays: 30,
        startDate: new Date(),
        endDate: null,
      },
    });

    await expect(service.complete('task-1', 'user-1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects completing a ONCE task scheduled for a different day', async () => {
    const todayStart = dateKeyToUtcDate(getIndiaDateKey());
    prismaMock.routineTask.findUnique.mockResolvedValue({
      id: 'task-1',
      isActive: true,
      dayNumber: 2,
      recurrence: RoutineRecurrence.ONCE,
      carePlan: {
        userId: 'user-1',
        status: 'ACTIVE',
        durationDays: 30,
        startDate: todayStart,
        endDate: null,
      },
    });

    await expect(service.complete('task-1', 'user-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('allows completing a DAILY recurring task on Day 2', async () => {
    const todayKey = getIndiaDateKey();
    const yesterdayStart = dateKeyToUtcDate(addDaysToDateKey(todayKey, -1));
    const todayStart = dateKeyToUtcDate(todayKey);

    prismaMock.routineTask.findUnique.mockResolvedValue({
      id: 'task-1',
      isActive: true,
      dayNumber: 1,
      endDay: null,
      recurrence: RoutineRecurrence.DAILY,
      carePlan: {
        userId: 'user-1',
        status: 'ACTIVE',
        durationDays: 45,
        startDate: yesterdayStart,
        endDate: null,
      },
    });
    prismaMock.routineCompletion.upsert.mockResolvedValue({
      id: 'comp-2',
      isCompleted: true,
    });

    const result = await service.complete('task-1', 'user-1');

    expect(result.isCompleted).toBe(true);
    expect(prismaMock.routineCompletion.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          routineTaskId_userId_completedDate: {
            routineTaskId: 'task-1',
            userId: 'user-1',
            completedDate: todayStart,
          },
        },
      }),
    );
  });

  it('soft-deletes a routine task by setting isActive: false without deleting completions', async () => {
    prismaMock.routineTask.findUnique.mockResolvedValue({ id: 'task-1' });
    prismaMock.routineTask.update.mockResolvedValue({
      id: 'task-1',
      isActive: false,
    });

    const result = await service.remove('task-1');

    expect(result).toEqual({ deleted: true, id: 'task-1' });
    expect(prismaMock.routineTask.update).toHaveBeenCalledWith({
      where: { id: 'task-1' },
      data: { isActive: false },
    });
    expect(prismaMock.routineCompletion.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.routineTask.delete).not.toHaveBeenCalled();
  });
});
