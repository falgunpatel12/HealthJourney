
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CreateCarePlanDto } from './dto/create-care-plan.dto';

@Injectable()
export class CarePlansService {
  constructor(private prisma: PrismaService) {}

  // Create a care plan for a customer
  async create(data: CreateCarePlanDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: data.userId },
    });

    if (!user) {
      throw new NotFoundException('Customer not found');
    }

    if (user.role !== 'CUSTOMER') {
      throw new ForbiddenException(
        'Care plans can only be assigned to customers',
      );
    }

    const brand = await this.prisma.brand.findFirst({
      where: {
        id: data.brandId,
        isActive: true,
      },
    });

    if (!brand) {
      throw new NotFoundException('Active brand not found');
    }

    const duration = data.durationDays ?? 30;

    const startDate = new Date();
    const endDate = new Date(startDate);

    endDate.setUTCDate(endDate.getUTCDate() + duration);

    return this.prisma.carePlan.create({
      data: {
        userId: data.userId,
        brandId: data.brandId,
        title: data.title,
        description: data.description,
        durationDays: duration,
        startDate,
        endDate,
      },
    });
  }

  // Get all care plans belonging to a customer
  async findAll(userId: string) {
    return this.prisma.carePlan.findMany({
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

  // Get one care plan with ownership verification
  async findOne(id: string, userId: string) {
    const carePlan = await this.prisma.carePlan.findUnique({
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

    if (!carePlan) {
      throw new NotFoundException('Care plan not found');
    }

    if (carePlan.userId !== userId) {
      throw new ForbiddenException(
        'You cannot access this care plan',
      );
    }

    return carePlan;
  }
}
