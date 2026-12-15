
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class RoutinesService {
  constructor(private prisma: PrismaService) {}

  // Admin creates a routine task
  async create(data: {
    carePlanId: string;
    title: string;
    description?: string;
    dayNumber: number;
    timeOfDay?: string;
  }) {
    const carePlan = await this.prisma.carePlan.findUnique({
      where: { id: data.carePlanId },
    });

    if (!carePlan) {
      throw new NotFoundException('Care plan not found');
    }

    return this.prisma.routineTask.create({
      data: {
        carePlanId: data.carePlanId,
        title: data.title,
        description: data.description,
        dayNumber: data.dayNumber,
        timeOfDay: data.timeOfDay ?? 'MORNING',
      },
    });
  }

  // Customer retrieves their routine tasks
  async findAll(userId: string) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const tomorrow = new Date(today);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

    return this.prisma.routineTask.findMany({
      where: {
        isActive: true,
        carePlan: {
          userId,
        },
      },
      orderBy: [
        { dayNumber: 'asc' },
        { createdAt: 'asc' },
      ],
      include: {
        carePlan: {
          select: {
            title: true,
            brand: {
              select: {
                name: true,
              },
            },
          },
        },
        completions: {
          where: {
            userId,
            completedDate: {
              gte: today,
              lt: tomorrow,
            },
          },
          select: {
            isCompleted: true,
            completedDate: true,
          },
        },
      },
    });
  }

  // Customer marks a task as completed
  async complete(
    id: string,
    userId: string,
    completedDate: Date = new Date(),
  ) {
    const task = await this.prisma.routineTask.findUnique({
      where: { id },
      include: {
        carePlan: true,
      },
    });

    if (!task) {
      throw new NotFoundException('Routine task not found');
    }

    if (task.carePlan.userId !== userId) {
      throw new ForbiddenException(
        'You cannot update another customer routine',
      );
    }

    const date = new Date(completedDate);
    date.setUTCHours(0, 0, 0, 0);

    return this.prisma.routineCompletion.upsert({
      where: {
        routineTaskId_userId_completedDate: {
          routineTaskId: id,
          userId,
          completedDate: date,
        },
      },
      update: {
        isCompleted: true,
      },
      create: {
        routineTaskId: id,
        userId,
        completedDate: date,
        isCompleted: true,
      },
    });
  }
}
