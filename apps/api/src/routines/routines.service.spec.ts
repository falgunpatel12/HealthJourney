import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { RoutinesService } from './routines.service';
import { PrismaService } from '../prisma/prisma.service';
import { dateKeyToUtcDate, getIndiaDateKey } from '../common/utils/date.util';

describe('RoutinesService', () => {
  let service: RoutinesService;
  const prismaMock = {
    carePlan: { findUnique: jest.fn() },
    routineTask: { findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn() },
    routineCompletion: { upsert: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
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

  it('rejects completing a task scheduled for a different day', async () => {
    const todayStart = dateKeyToUtcDate(getIndiaDateKey());
    prismaMock.routineTask.findUnique.mockResolvedValue({
      id: 'task-1',
      isActive: true,
      dayNumber: 2,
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

  it('upserts completion when completing today scheduled task', async () => {
    const todayKey = getIndiaDateKey();
    const todayStart = dateKeyToUtcDate(todayKey);
    prismaMock.routineTask.findUnique.mockResolvedValue({
      id: 'task-1',
      isActive: true,
      dayNumber: 1,
      carePlan: {
        userId: 'user-1',
        status: 'ACTIVE',
        durationDays: 30,
        startDate: todayStart,
        endDate: null,
      },
    });
    prismaMock.routineCompletion.upsert.mockResolvedValue({
      id: 'comp-1',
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
});
