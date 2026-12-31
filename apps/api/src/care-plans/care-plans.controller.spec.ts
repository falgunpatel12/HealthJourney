import { Test, TestingModule } from '@nestjs/testing';
import { AiCarePlanGeneratorService } from './ai-care-plan-generator.service';
import { CarePlanAdaptiveService } from './care-plan-adaptive.service';
import { CarePlanProgressService } from './care-plan-progress.service';
import { CarePlanRecommendationsService } from './care-plan-recommendations.service';
import { CarePlanScheduleService } from './care-plan-schedule.service';
import { CarePlansController } from './care-plans.controller';
import { CarePlansService } from './care-plans.service';

describe('CarePlansController', () => {
  let controller: CarePlansController;
  const carePlansServiceMock = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    createActivity: jest.fn(),
  };
  const aiGeneratorMock = {
    generate: jest.fn(),
    regenerate: jest.fn(),
  };
  const recommendationsMock = {
    generateRecommendations: jest.fn(),
    listRecommendations: jest.fn(),
  };
  const scheduleServiceMock = {
    listActivities: jest.fn(),
    getTodayActivities: jest.fn(),
    getSchedule: jest.fn(),
    completeActivity: jest.fn(),
    skipActivity: jest.fn(),
    rescheduleActivity: jest.fn(),
  };
  const progressServiceMock = {
    getPlanProgress: jest.fn(),
    getUserProgressSummary: jest.fn(),
    getAdminCarePlanAnalytics: jest.fn(),
  };
  const adaptiveServiceMock = {
    submitActivityFeedback: jest.fn(),
    analyzeAndSuggestAdjustments: jest.fn(),
    listAdjustments: jest.fn(),
    acceptAdjustment: jest.fn(),
    rejectAdjustment: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CarePlansController],
      providers: [
        { provide: CarePlansService, useValue: carePlansServiceMock },
        { provide: AiCarePlanGeneratorService, useValue: aiGeneratorMock },
        {
          provide: CarePlanRecommendationsService,
          useValue: recommendationsMock,
        },
        { provide: CarePlanScheduleService, useValue: scheduleServiceMock },
        { provide: CarePlanProgressService, useValue: progressServiceMock },
        { provide: CarePlanAdaptiveService, useValue: adaptiveServiceMock },
      ],
    }).compile();

    controller = module.get<CarePlansController>(CarePlansController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates generate and regenerate with authenticated userId', async () => {
    aiGeneratorMock.generate.mockResolvedValue({ replayed: false });
    aiGeneratorMock.regenerate.mockResolvedValue({ replayed: false });

    await controller.generate(
      { user: { userId: 'user-1' } },
      { goal: 'Improve sleep', durationDays: 7 },
    );
    expect(aiGeneratorMock.generate).toHaveBeenCalledWith('user-1', {
      goal: 'Improve sleep',
      durationDays: 7,
    });

    await controller.regenerate(
      'plan-1',
      { user: { userId: 'user-1' } },
      { confirmReplace: true },
    );
    expect(aiGeneratorMock.regenerate).toHaveBeenCalledWith(
      'plan-1',
      'user-1',
      { confirmReplace: true },
    );
  });
});
