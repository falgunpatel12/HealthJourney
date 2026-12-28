
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

import { Prisma } from '@prisma/client';
import { AssistantService } from '../assistant/assistant.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAssessmentDto } from './dto/create-assessment.dto';
import { scoreAssessment } from './assessment-scoring';

@Injectable()
export class AssessmentsService {
  constructor(
    private prisma: PrismaService,
    private assistantService: AssistantService,
  ) {}

  async create(userId: string, data: CreateAssessmentDto) {
    const brand = await this.prisma.brand.findFirst({
      where: {
        id: data.brandId,
        isActive: true,
      },
    });

    if (!brand) {
      throw new NotFoundException('Active brand not found');
    }

    const scoring = scoreAssessment(data.answers);
    const explanation =
      await this.assistantService.explainAssessmentScore(scoring);

    return this.prisma.assessment.create({
      data: {
        userId,
        brandId: data.brandId,
        answers: data.answers as unknown as Prisma.InputJsonValue,
        score: scoring.score,
        severity: scoring.severity,
        rootCauses: scoring.rootCauses as unknown as Prisma.InputJsonValue,
        recommendedPlan:
          scoring.recommendedPlan as unknown as Prisma.InputJsonValue,
        explanation,
      },
      include: {
        brand: {
          select: {
            name: true,
            slug: true,
          },
        },
      },
    });
  }

  async findAll(userId: string) {
    return this.prisma.assessment.findMany({
      where: { userId },
      include: {
        brand: {
          select: {
            name: true,
            slug: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findOne(id: string, userId: string) {
    const assessment = await this.prisma.assessment.findUnique({
      where: { id },
      include: {
        brand: {
          select: {
            name: true,
            slug: true,
          },
        },
      },
    });

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    if (assessment.userId !== userId) {
      throw new ForbiddenException('You cannot access this assessment');
    }

    return assessment;
  }
}
