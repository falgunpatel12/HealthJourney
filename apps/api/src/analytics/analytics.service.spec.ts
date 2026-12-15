import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../prisma/prisma.service';
import { dateKeyToUtcDate, getIndiaDateKey } from '../common/utils/date.util';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  const prismaMock = {
    routineTask: { findMany: jest.fn() },
    user: { count: jest.fn() },
    carePlan: { count: jest.fn() },
    assessment: { count: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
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

  it('caps admin routineCompletionRate at 100% by counting unique completed tasks', async () => {
    prismaMock.user.count.mockResolvedValue(5);
    prismaMock.carePlan.count.mockResolvedValue(2);
    prismaMock.assessment.count.mockResolvedValue(4);
    prismaMock.routineTask.findMany.mockResolvedValue([
      { id: 't1', completions: [{ id: 'c1' }] },
      { id: 't2', completions: [] },
    ]);

    const dashboard = await service.getAdminDashboard();

    expect(dashboard).toEqual({
      totalCustomers: 5,
      activeCarePlans: 2,
      submittedAssessments: 4,
      activeRoutineTasks: 2,
      completedRoutineTasks: 1,
      routineCompletionRate: 50,
    });
  });

  it('computes today adherence for active tasks scheduled today', async () => {
    const todayStart = dateKeyToUtcDate(getIndiaDateKey());
    prismaMock.routineTask.findMany.mockResolvedValue([
      {
        id: 't1',
        dayNumber: 1,
        carePlan: { startDate: todayStart, endDate: null, durationDays: 30 },
        completions: [{ isCompleted: true }],
      },
      {
        id: 't2',
        dayNumber: 2,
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
});
