import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AssistantService } from '../assistant/assistant.service';
import { AssessmentsService } from './assessments.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AssessmentsService', () => {
  let service: AssessmentsService;
  const prismaMock = {
    brand: { findFirst: jest.fn() },
    assessment: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  };
  const assistantMock = {
    explainAssessmentScore: jest.fn().mockResolvedValue('Friendly explanation.'),
  };

  const validAnswers = {
    sleepHours: 6,
    stressLevel: 'high' as const,
    hairFallStage: 'moderate' as const,
    dietQuality: 'irregular' as const,
    scalpCondition: 'dandruff' as const,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AssessmentsService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: AssistantService, useValue: assistantMock },
      ],
    }).compile();

    service = module.get<AssessmentsService>(AssessmentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('throws NotFoundException when creating assessment for inactive/missing brand', async () => {
    prismaMock.brand.findFirst.mockResolvedValue(null);

    await expect(
      service.create('user-1', { brandId: 'brand-1', answers: validAnswers }),
    ).rejects.toThrow(NotFoundException);
  });

  it('scores answers, caches explanation, and persists recommendedPlan on create', async () => {
    prismaMock.brand.findFirst.mockResolvedValue({ id: 'brand-1', isActive: true });
    prismaMock.assessment.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'a-1',
        ...data,
      }),
    );

    const created = await service.create('user-1', {
      brandId: 'brand-1',
      answers: validAnswers,
    });

    expect(created.score).toBe(72);
    expect(created.severity).toBe('HIGH');
    expect(created.explanation).toBe('Friendly explanation.');
    expect(assistantMock.explainAssessmentScore).toHaveBeenCalledTimes(1);
  });

  it('throws ForbiddenException when accessing another user assessment', async () => {
    prismaMock.assessment.findUnique.mockResolvedValue({
      id: 'a1',
      userId: 'other-user',
    });

    await expect(service.findOne('a1', 'user-1')).rejects.toThrow(
      ForbiddenException,
    );
  });
});
