import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CarePlansService } from './care-plans.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CarePlansService', () => {
  let service: CarePlansService;
  const prismaMock = {
    user: { findUnique: jest.fn() },
    brand: { findFirst: jest.fn() },
    carePlan: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
    carePlanActivity: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    routineTask: {
      findMany: jest.fn(),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    routineCompletion: { deleteMany: jest.fn() },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.carePlan.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarePlansService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<CarePlansService>(CarePlansService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('throws ForbiddenException when assigning care plan to non-customer', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'admin-1',
      role: 'ADMIN',
    });

    await expect(
      service.create({
        userId: 'admin-1',
        brandId: 'brand-1',
        title: 'Plan',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when brand is inactive or missing', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'cust-1',
      role: 'CUSTOMER',
    });
    prismaMock.brand.findFirst.mockResolvedValue(null);

    await expect(
      service.create({
        userId: 'cust-1',
        brandId: 'brand-1',
        title: 'Plan',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('creates care plan and initial tasks inside a single transaction', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'cust-1',
      role: 'CUSTOMER',
    });
    prismaMock.brand.findFirst.mockResolvedValue({ id: 'brand-1', isActive: true });
    prismaMock.carePlan.create.mockResolvedValue({ id: 'plan-1' });
    prismaMock.carePlan.findUnique.mockResolvedValue({
      id: 'plan-1',
      title: 'Atomic Plan',
      routineTasks: [{ id: 't1', title: 'Morning Hydration' }],
    });

    const result = await service.create({
      userId: 'cust-1',
      brandId: 'brand-1',
      title: 'Atomic Plan',
      durationDays: 30,
      tasks: [{ title: 'Morning Hydration', dayNumber: 1 }],
    });

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.routineTask.createMany).toHaveBeenCalledTimes(1);
    expect(result?.id).toBe('plan-1');
  });

  it('rejects shortening care plan duration when active tasks exceed new durationDays', async () => {
    prismaMock.carePlan.findUnique.mockResolvedValue({
      id: 'plan-1',
      durationDays: 30,
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
    });
    prismaMock.routineTask.findMany.mockResolvedValue([
      { title: 'Week 3 Check', dayNumber: 15, endDay: 21 },
    ]);

    await expect(
      service.update('plan-1', { durationDays: 14 }),
    ).rejects.toThrow(BadRequestException);
    expect(prismaMock.carePlan.update).not.toHaveBeenCalled();
  });

  it('allows shortening care plan duration inside a transaction when active tasks fit', async () => {
    prismaMock.carePlan.findUnique.mockResolvedValue({
      id: 'plan-1',
      durationDays: 30,
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
    });
    prismaMock.routineTask.findMany.mockResolvedValue([
      { title: 'Morning Walk', dayNumber: 1, endDay: 14 },
    ]);
    prismaMock.carePlan.update.mockResolvedValue({
      id: 'plan-1',
      durationDays: 14,
    });

    const updated = await service.update('plan-1', { durationDays: 14 });

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(updated.durationDays).toBe(14);
  });

  it('rejects findOne for a care plan owned by another user', async () => {
    prismaMock.carePlan.findUnique.mockResolvedValue({
      id: 'plan-1',
      userId: 'user-owner',
    });

    await expect(service.findOne('plan-1', 'user-other')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('creates a CarePlanActivity within plan date bounds and rejects out-of-range dates or foreign plans', async () => {
    prismaMock.carePlan.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.createActivity('plan-foreign', 'user-1', {
        title: 'Walk',
        scheduledDate: '2026-12-31T00:00:00.000Z',
      }),
    ).rejects.toThrow(NotFoundException);

    prismaMock.carePlan.findFirst.mockResolvedValue({
      id: 'plan-1',
      startDate: new Date('2026-12-25T00:00:00.000Z'),
      endDate: new Date('2027-01-24T00:00:00.000Z'),
    });

    await expect(
      service.createActivity('plan-1', 'user-1', {
        title: 'Out of range',
        scheduledDate: '2027-02-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);

    prismaMock.carePlanActivity.create.mockResolvedValue({
      id: 'act-1',
      carePlanId: 'plan-1',
      title: 'Evening Breathing',
      status: 'PENDING',
    });

    const created = await service.createActivity('plan-1', 'user-1', {
      title: 'Evening Breathing',
      scheduledDate: '2026-12-31T00:00:00.000Z',
      estimatedDuration: 10,
    });
    expect(created.id).toBe('act-1');
  });

  it('transitions activity status idempotently and rejects invalid transitions or unauthorized access', async () => {
    prismaMock.carePlanActivity.findUnique.mockResolvedValueOnce({
      id: 'act-1',
      status: 'PENDING',
      carePlan: { userId: 'other-user' },
    });
    await expect(
      service.transitionActivityStatus('act-1', 'user-1', 'COMPLETED'),
    ).rejects.toThrow(NotFoundException);

    prismaMock.carePlanActivity.findUnique.mockResolvedValueOnce({
      id: 'act-1',
      status: 'SKIPPED',
      carePlan: { userId: 'user-1' },
    });
    await expect(
      service.transitionActivityStatus('act-1', 'user-1', 'COMPLETED'),
    ).rejects.toThrow(BadRequestException);

    prismaMock.carePlanActivity.findUnique.mockResolvedValueOnce({
      id: 'act-1',
      status: 'PENDING',
      carePlan: { userId: 'user-1' },
    });
    prismaMock.carePlanActivity.update.mockResolvedValueOnce({
      id: 'act-1',
      status: 'COMPLETED',
    });

    const completed = await service.transitionActivityStatus(
      'act-1',
      'user-1',
      'COMPLETED',
      'Felt calm',
    );
    expect(completed.status).toBe('COMPLETED');
  });
});
