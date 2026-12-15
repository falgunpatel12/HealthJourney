import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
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

  it('scores answers and persists recommendedPlan on create', async () => {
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
    expect(prismaMock.assessment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-1',
          brandId: 'brand-1',
          score: 72,
          severity: 'HIGH',
        }),
      }),
    );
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
