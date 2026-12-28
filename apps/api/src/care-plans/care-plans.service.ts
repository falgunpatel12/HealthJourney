import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CarePlanStatus, RoutineRecurrence, TimeOfDay } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCarePlanDto } from './dto/create-care-plan.dto';
import { UpdateCarePlanDto } from './dto/update-care-plan.dto';

@Injectable()
export class CarePlansService {
  constructor(private prisma: PrismaService) {}

  /**
   * Mark any ACTIVE care plan whose endDate has passed as COMPLETED.
   */
  async expireOverduePlans(): Promise<number> {
    const result = await this.prisma.carePlan.updateMany({
      where: {
        status: CarePlanStatus.ACTIVE,
        endDate: {
          lt: new Date(),
        },
      },
      data: {
        status: CarePlanStatus.COMPLETED,
      },
    });
    return result.count;
  }

  /**
   * Create a care plan and any initial routine tasks atomically inside a single Prisma transaction.
   */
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
    const tasks = data.tasks ?? [];

    for (const task of tasks) {
      if (task.dayNumber < 1 || task.dayNumber > duration) {
        throw new BadRequestException(
          `Task "${task.title}" dayNumber must be between 1 and ${duration}`,
        );
      }
      if (
        task.endDay != null &&
        (task.endDay < task.dayNumber || task.endDay > duration)
      ) {
        throw new BadRequestException(
          `Task "${task.title}" endDay must be between ${task.dayNumber} and ${duration}`,
        );
      }
    }

    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + duration);

    return this.prisma.$transaction(async (tx) => {
      const plan = await tx.carePlan.create({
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

      if (tasks.length > 0) {
        await tx.routineTask.createMany({
          data: tasks.map((task) => ({
            carePlanId: plan.id,
            title: task.title,
            description: task.description,
            dayNumber: task.dayNumber,
            endDay: task.endDay ?? null,
            recurrence: task.recurrence ?? RoutineRecurrence.DAILY,
            timeOfDay: task.timeOfDay ?? TimeOfDay.MORNING,
          })),
        });
      }

      return tx.carePlan.findUnique({
        where: { id: plan.id },
        include: {
          brand: { select: { name: true, slug: true } },
          routineTasks: {
            orderBy: [{ dayNumber: 'asc' }, { createdAt: 'asc' }],
          },
        },
      });
    });
  }

  async findAll(userId: string) {
    await this.expireOverduePlans();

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

  async findOne(id: string, userId: string) {
    await this.expireOverduePlans();

    const carePlan = await this.prisma.carePlan.findUnique({
      where: { id },
      include: {
        brand: {
          select: {
            name: true,
            slug: true,
          },
        },
        routineTasks: {
          orderBy: [{ dayNumber: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });

    if (!carePlan) {
      throw new NotFoundException('Care plan not found');
    }

    if (carePlan.userId !== userId) {
      throw new ForbiddenException('You cannot access this care plan');
    }

    return carePlan;
  }

  async update(id: string, data: UpdateCarePlanDto) {
    const existing = await this.prisma.carePlan.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Care plan not found');
    }

    const durationDays = data.durationDays ?? existing.durationDays;
    let endDate = existing.endDate;

    if (data.durationDays !== undefined) {
      endDate = new Date(existing.startDate);
      endDate.setUTCDate(endDate.getUTCDate() + data.durationDays);
    }

    return this.prisma.carePlan.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined
          ? { description: data.description }
          : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.durationDays !== undefined ? { durationDays, endDate } : {}),
      },
      include: {
        brand: { select: { name: true, slug: true } },
      },
    });
  }

  async remove(id: string) {
    const existing = await this.prisma.carePlan.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Care plan not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.routineCompletion.deleteMany({
        where: { routineTask: { carePlanId: id } },
      });
      await tx.routineTask.deleteMany({
        where: { carePlanId: id },
      });
      await tx.carePlan.delete({
        where: { id },
      });
    });

    return { deleted: true, id };
  }
}
