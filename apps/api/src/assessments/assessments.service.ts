
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AssessmentsService {
  constructor(private prisma: PrismaService) {}

  async create(
    userId: string,
    data: {
      brandId: string;
      answers: Record<string, any>;
    },
  ) {
    const brand = await this.prisma.brand.findFirst({
      where: {
        id: data.brandId,
        isActive: true,
      },
    });

    if (!brand) {
      throw new NotFoundException('Active brand not found');
    }

    return this.prisma.assessment.create({
      data: {
        userId,
        brandId: data.brandId,
        answers: data.answers,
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
