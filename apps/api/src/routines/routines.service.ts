import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import { CarePlanStatus, RoutineRecurrence, TimeOfDay } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRoutineDto } from './dto/create-routine.dto';
import { UpdateRoutineDto } from './dto/update-routine.dto';
import {
  addDaysToDateKey,
  dateKeyToUtcDate,
  getCarePlanDay,
  getIndiaDateKey,
} from '../common/utils/date.util';
import { isTaskDueOnDateKey } from '../common/utils/routine-schedule.util';

@Injectable()
export class RoutinesService {
  constructor(private prisma: PrismaService) {}

  private async expireOverduePlans() {
    await this.prisma.carePlan.updateMany({
      where: {
        status: CarePlanStatus.ACTIVE,
        endDate: { lt: new Date() },
      },
      data: { status: CarePlanStatus.COMPLETED },
    });
  }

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

    if (data.dayNumber < 1 || data.dayNumber > carePlan.durationDays) {
      throw new BadRequestException(
        `Day number must be between 1 and ${carePlan.durationDays}`,
      );
    }

    if (
      data.endDay != null &&
      (data.endDay < data.dayNumber || data.endDay > carePlan.durationDays)
    ) {
      throw new BadRequestException(
        `End day must be between ${data.dayNumber} and ${carePlan.durationDays}`,
      );
    }

    return this.prisma.routineTask.create({
      data: {
        carePlanId: data.carePlanId,
        title: data.title,
        description: data.description,
        dayNumber: data.dayNumber,
        endDay: data.endDay ?? null,
        recurrence: data.recurrence ?? RoutineRecurrence.DAILY,
        timeOfDay: data.timeOfDay ?? TimeOfDay.MORNING,
      },
    });
  }

  async update(id: string, data: UpdateRoutineDto) {
    const existing = await this.prisma.routineTask.findUnique({
      where: { id },
      include: { carePlan: { select: { durationDays: true } } },
    });

    if (!existing) {
      throw new NotFoundException('Routine task not found');
    }

    const dayNumber = data.dayNumber ?? existing.dayNumber;
    const endDay = data.endDay === undefined ? existing.endDay : data.endDay;

    if (dayNumber < 1 || dayNumber > existing.carePlan.durationDays) {
      throw new BadRequestException(
        `Day number must be between 1 and ${existing.carePlan.durationDays}`,
      );
    }

    if (
      endDay != null &&
      (endDay < dayNumber || endDay > existing.carePlan.durationDays)
    ) {
      throw new BadRequestException(
        `End day must be between ${dayNumber} and ${existing.carePlan.durationDays}`,
      );
    }

    return this.prisma.routineTask.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined
          ? { description: data.description }
          : {}),
        ...(data.dayNumber !== undefined ? { dayNumber } : {}),
        ...(data.endDay !== undefined ? { endDay } : {}),
        ...(data.recurrence !== undefined
          ? { recurrence: data.recurrence }
          : {}),
        ...(data.timeOfDay !== undefined ? { timeOfDay: data.timeOfDay } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });
  }

  async remove(id: string) {
    const existing = await this.prisma.routineTask.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Routine task not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.routineCompletion.deleteMany({ where: { routineTaskId: id } });
      await tx.routineTask.delete({ where: { id } });
    });

    return { deleted: true, id };
  }

  // Customers retrieve tasks scheduled for today (respecting DAILY, WEEKLY, and ONCE recurrence).
  async findAll(userId: string) {
    await this.expireOverduePlans();

    const todayKey = getIndiaDateKey();
    const today = dateKeyToUtcDate(todayKey);
    const tomorrow = dateKeyToUtcDate(addDaysToDateKey(todayKey, 1));

    const tasks = await this.prisma.routineTask.findMany({
      where: {
        isActive: true,
        carePlan: {
          userId,
          status: 'ACTIVE',
        },
      },
      orderBy: [{ timeOfDay: 'asc' }, { dayNumber: 'asc' }, { createdAt: 'asc' }],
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

    return tasks.filter((task) =>
      isTaskDueOnDateKey(task, task.carePlan, todayKey),
    );
  }

  // Customers mark a task due today as completed (stored per date).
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
    const currentDay = getCarePlanDay(task.carePlan.startDate, todayKey);

    if (currentDay < 1 || currentDay > task.carePlan.durationDays) {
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

    if (!isTaskDueOnDateKey(task, task.carePlan, todayKey)) {
      throw new BadRequestException(
        `This task is not scheduled for today (Day ${currentDay})`,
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
