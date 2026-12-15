
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import { TimeOfDay } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRoutineDto } from './dto/create-routine.dto';
import {
  dateKeyToUtcDate,
  getCarePlanDay,
  getIndiaDateKey,
} from '../common/utils/date.util';

@Injectable()
export class RoutinesService {
  constructor(private prisma: PrismaService) {}

  // Admin creates a routine task.
  async create(data: CreateRoutineDto) {
    const carePlan = await this.prisma.carePlan.findUnique({
      where: { id: data.carePlanId },
    });

    if (!carePlan) {
      throw new NotFoundException('Care plan not found');
    }

    if (carePlan.status !== 'ACTIVE') {
      throw new BadRequestException(
        'Routine tasks can only be added to active care plans',
      );
    }

    if (
      data.dayNumber < 1 ||
      data.dayNumber > carePlan.durationDays
    ) {
      throw new BadRequestException(
        `Day number must be between 1 and ${carePlan.durationDays}`,
      );
    }

    return this.prisma.routineTask.create({
      data: {
        carePlanId: data.carePlanId,
        title: data.title,
        description: data.description,
        dayNumber: data.dayNumber,
        timeOfDay: data.timeOfDay ?? TimeOfDay.MORNING,
      },
    });
  }

  // Customers retrieve only tasks scheduled for today.
  async findAll(userId: string) {
    const todayKey = getIndiaDateKey();
    const today = dateKeyToUtcDate(todayKey);
    const tomorrow = new Date(today);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

    const tasks = await this.prisma.routineTask.findMany({
      where: {
        isActive: true,
        carePlan: {
          userId,
          status: 'ACTIVE',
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
            durationDays: true,
            startDate: true,
            endDate: true,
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

    return tasks.filter((task) => {
      const currentDay = getCarePlanDay(
        task.carePlan.startDate,
        todayKey,
      );

      const planHasStarted = currentDay >= 1;
      const planIsNotExpired =
        currentDay <= task.carePlan.durationDays;

      const beforeEndDate =
        !task.carePlan.endDate ||
        todayKey <= getIndiaDateKey(task.carePlan.endDate);

      return (
        planHasStarted &&
        planIsNotExpired &&
        beforeEndDate &&
        task.dayNumber === currentDay
      );
    });
  }

  // Customers mark a task as completed.
  async complete(id: string, userId: string) {
    const task = await this.prisma.routineTask.findUnique({
      where: { id },
      include: {
        carePlan: true,
      },
    });

    if (!task || !task.isActive) {
      throw new NotFoundException('Active routine task not found');
    }

    if (task.carePlan.userId !== userId) {
      throw new ForbiddenException(
        'You cannot update another customer routine',
      );
    }

    if (task.carePlan.status !== 'ACTIVE') {
      throw new BadRequestException('This care plan is not active');
    }

    const todayKey = getIndiaDateKey();
    const currentDay = getCarePlanDay(
      task.carePlan.startDate,
      todayKey,
    );

    if (
      currentDay < 1 ||
      currentDay > task.carePlan.durationDays
    ) {
      throw new BadRequestException(
        'This care plan is not currently active by date',
      );
    }

    if (
      task.carePlan.endDate &&
      todayKey > getIndiaDateKey(task.carePlan.endDate)
    ) {
      throw new BadRequestException('This care plan has expired');
    }

    if (task.dayNumber !== currentDay) {
      throw new BadRequestException(
        `This task is scheduled for Day ${task.dayNumber}, but today is Day ${currentDay}`,
      );
    }

    const completedDate = dateKeyToUtcDate(todayKey);

    return this.prisma.routineCompletion.upsert({
      where: {
        routineTaskId_userId_completedDate: {
          routineTaskId: id,
          userId,
          completedDate,
        },
      },
      update: {
        isCompleted: true,
      },
      create: {
        routineTaskId: id,
        userId,
        completedDate,
        isCompleted: true,
      },
    });
  }
}
