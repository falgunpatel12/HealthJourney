import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { ListNotificationsQueryDto } from './dto/list-notifications-query.dto';

const CUSTOMER_NOTIFICATION_SELECT = {
  id: true,
  type: true,
  channel: true,
  status: true,
  title: true,
  body: true,
  deepLink: true,
  scheduledFor: true,
  sentAt: true,
  readAt: true,
  dismissedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listNotifications(userId: string, query: ListNotificationsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = {
      userId,
      dismissedAt: null,
      ...(query.unreadOnly ? { readAt: null } : {}),
    };

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
        select: CUSTOMER_NOTIFICATION_SELECT,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({
        where: { userId, readAt: null, dismissedAt: null },
      }),
    ]);

    return {
      data: items,
      unreadCount,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getUnreadCount(userId: string) {
    const unreadCount = await this.prisma.notification.count({
      where: {
        userId,
        readAt: null,
        dismissedAt: null,
      },
    });

    return { unreadCount };
  }

  async markAsRead(id: string, userId: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId, dismissedAt: null },
      select: CUSTOMER_NOTIFICATION_SELECT,
    });

    if (!existing) {
      throw new NotFoundException('Notification not found');
    }

    if (existing.readAt !== null) {
      return existing;
    }

    return this.prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
      select: CUSTOMER_NOTIFICATION_SELECT,
    });
  }

  async markAllAsRead(userId: string) {
    const now = new Date();
    const result = await this.prisma.notification.updateMany({
      where: {
        userId,
        readAt: null,
        dismissedAt: null,
      },
      data: { readAt: now },
    });

    return {
      updatedCount: result.count,
      unreadCount: 0,
    };
  }

  async dismissNotification(id: string, userId: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId },
      select: { id: true, dismissedAt: true },
    });

    if (!existing) {
      throw new NotFoundException('Notification not found');
    }

    if (existing.dismissedAt !== null) {
      return {
        dismissed: true,
        id: existing.id,
        dismissedAt: existing.dismissedAt,
      };
    }

    const updated = await this.prisma.notification.update({
      where: { id: existing.id },
      data: { dismissedAt: new Date() },
      select: { id: true, dismissedAt: true },
    });

    return {
      dismissed: true,
      id: updated.id,
      dismissedAt: updated.dismissedAt,
    };
  }
}
