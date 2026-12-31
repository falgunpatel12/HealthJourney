import { Injectable } from '@nestjs/common';
import {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ListAdminFailuresQueryDto } from './dto/list-admin-failures-query.dto';
import type { RetryFailedNotificationsDto } from './dto/retry-failed-notifications.dto';

const MAX_DIAGNOSTIC_ERROR_LENGTH = 240;

/**
 * Strips potentially sensitive values (Expo push tokens, Bearer credentials,
 * email addresses) from delivery error messages before exposing them to admins.
 */
export function sanitizeDiagnosticText(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const sanitized = value
    .replace(/ExponentPushToken\[[^\]]*\]/gi, '[REDACTED_DEVICE_TOKEN]')
    .replace(/ExpoPushToken\[[^\]]*\]/gi, '[REDACTED_DEVICE_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .trim();

  if (!sanitized) {
    return null;
  }

  return sanitized.length > MAX_DIAGNOSTIC_ERROR_LENGTH
    ? `${sanitized.slice(0, MAX_DIAGNOSTIC_ERROR_LENGTH - 3)}...`
    : sanitized;
}

function toPercent(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 1000) / 10;
}

export interface StatusBreakdownBucket {
  total: number;
  sent: number;
  failed: number;
  pending: number;
  processing: number;
  cancelled: number;
}

function emptyBucket(): StatusBreakdownBucket {
  return {
    total: 0,
    sent: 0,
    failed: 0,
    pending: 0,
    processing: 0,
    cancelled: 0,
  };
}

function applyStatusCount(
  bucket: StatusBreakdownBucket,
  status: NotificationStatus,
  count: number,
) {
  bucket.total += count;
  if (status === NotificationStatus.SENT) bucket.sent += count;
  else if (status === NotificationStatus.FAILED) bucket.failed += count;
  else if (status === NotificationStatus.PENDING) bucket.pending += count;
  else if (status === NotificationStatus.PROCESSING) bucket.processing += count;
  else if (status === NotificationStatus.CANCELLED) bucket.cancelled += count;
}

@Injectable()
export class NotificationsAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getMetrics() {
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [
      byStatusRows,
      byTypeRows,
      byChannelRows,
      readCount,
      activeDevices,
      inactiveDevices,
      totalAttempts,
      failedAttempts,
      last24hSent,
      last24hFailed,
    ] = await Promise.all([
      this.prisma.notification.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.notification.groupBy({
        by: ['type', 'status'],
        _count: { _all: true },
      }),
      this.prisma.notification.groupBy({
        by: ['channel', 'status'],
        _count: { _all: true },
      }),
      this.prisma.notification.count({
        where: {
          status: NotificationStatus.SENT,
          readAt: { not: null },
        },
      }),
      this.prisma.deviceToken.count({ where: { isActive: true } }),
      this.prisma.deviceToken.count({ where: { isActive: false } }),
      this.prisma.notificationDeliveryAttempt.count(),
      this.prisma.notificationDeliveryAttempt.count({
        where: {
          status: { in: ['ERROR', 'FAILED'] },
        },
      }),
      this.prisma.notification.count({
        where: {
          status: NotificationStatus.SENT,
          sentAt: { gte: last24h },
        },
      }),
      this.prisma.notification.count({
        where: {
          status: NotificationStatus.FAILED,
          updatedAt: { gte: last24h },
        },
      }),
    ]);

    const totals = emptyBucket();
    for (const row of byStatusRows) {
      applyStatusCount(totals, row.status, row._count._all);
    }

    const typeMap = new Map<NotificationType, StatusBreakdownBucket>();
    for (const row of byTypeRows) {
      const bucket = typeMap.get(row.type) ?? emptyBucket();
      applyStatusCount(bucket, row.status, row._count._all);
      typeMap.set(row.type, bucket);
    }

    const channelMap = new Map<NotificationChannel, StatusBreakdownBucket>();
    for (const row of byChannelRows) {
      const bucket = channelMap.get(row.channel) ?? emptyBucket();
      applyStatusCount(bucket, row.status, row._count._all);
      channelMap.set(row.channel, bucket);
    }

    const unreadSentCount = Math.max(0, totals.sent - readCount);
    const terminalCount = totals.sent + totals.failed;

    return {
      totals,
      engagement: {
        readCount,
        unreadCount: unreadSentCount,
        readRatePercent: toPercent(readCount, totals.sent),
      },
      delivery: {
        totalAttempts,
        failedAttempts,
        last24hSent,
        last24hFailed,
        deliverySuccessRatePercent: toPercent(totals.sent, terminalCount),
      },
      devices: {
        total: activeDevices + inactiveDevices,
        active: activeDevices,
        inactive: inactiveDevices,
      },
      byType: Array.from(typeMap.entries())
        .map(([type, bucket]) => ({ type, ...bucket }))
        .sort((a, b) => b.total - a.total),
      byChannel: Array.from(channelMap.entries())
        .map(([channel, bucket]) => ({ channel, ...bucket }))
        .sort((a, b) => b.total - a.total),
      generatedAt: new Date().toISOString(),
    };
  }

  async listFailures(query: ListAdminFailuresQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const filter = query.filter ?? 'ALL';

    const where: Prisma.NotificationWhereInput = {
      status: NotificationStatus.FAILED,
    };

    const allFailedRows = await this.prisma.notification.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      select: {
        id: true,
        type: true,
        channel: true,
        status: true,
        retryCount: true,
        maxRetries: true,
        scheduledFor: true,
        nextRetryAt: true,
        lastError: true,
        expoReceiptStatus: true,
        receiptCheckedAt: true,
        createdAt: true,
        updatedAt: true,
        deliveryAttempts: {
          orderBy: [{ createdAt: 'desc' }],
          take: 1,
          select: {
            provider: true,
            status: true,
            errorCode: true,
            errorMessage: true,
            createdAt: true,
          },
        },
      },
    });

    const filteredRows = allFailedRows.filter((row) => {
      const eligible = row.retryCount < row.maxRetries;
      if (filter === 'RETRY_ELIGIBLE') return eligible;
      if (filter === 'RETRY_EXHAUSTED') return !eligible;
      return true;
    });

    const total = filteredRows.length;
    const skip = (page - 1) * limit;
    const pagedRows = filteredRows.slice(skip, skip + limit);

    return {
      data: pagedRows.map((row) => {
        const latest = row.deliveryAttempts[0] ?? null;
        return {
          id: row.id,
          type: row.type,
          channel: row.channel,
          status: row.status,
          retryCount: row.retryCount,
          maxRetries: row.maxRetries,
          eligibleForRetry: row.retryCount < row.maxRetries,
          scheduledFor: row.scheduledFor,
          nextRetryAt: row.nextRetryAt,
          lastError: sanitizeDiagnosticText(row.lastError),
          expoReceiptStatus: row.expoReceiptStatus,
          receiptCheckedAt: row.receiptCheckedAt,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          latestAttempt: latest
            ? {
                provider: latest.provider,
                status: latest.status,
                errorCode: sanitizeDiagnosticText(latest.errorCode),
                errorMessage: sanitizeDiagnosticText(latest.errorMessage),
                createdAt: latest.createdAt,
              }
            : null,
        };
      }),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        filter,
      },
    };
  }

  async retryFailed(dto: RetryFailedNotificationsDto) {
    const limit = dto.limit ?? 50;
    const includeExhausted = dto.includeExhausted ?? false;
    const requestedIds =
      dto.notificationIds && dto.notificationIds.length > 0
        ? Array.from(new Set(dto.notificationIds))
        : undefined;

    const candidates = await this.prisma.notification.findMany({
      where: {
        status: NotificationStatus.FAILED,
        ...(requestedIds ? { id: { in: requestedIds } } : {}),
      },
      orderBy: [{ updatedAt: 'asc' }],
      take: requestedIds ? requestedIds.length : limit * 2,
      select: {
        id: true,
        retryCount: true,
        maxRetries: true,
      },
    });

    const eligible = candidates
      .filter((row) => includeExhausted || row.retryCount < row.maxRetries)
      .slice(0, limit);

    const skippedCount = requestedIds
      ? Math.max(0, requestedIds.length - eligible.length)
      : Math.max(0, candidates.length - eligible.length);

    if (eligible.length === 0) {
      return {
        requeuedCount: 0,
        skippedCount,
        notificationIds: [],
        executedAt: new Date().toISOString(),
      };
    }

    const now = new Date();
    const regularIds = eligible
      .filter((row) => row.retryCount < row.maxRetries)
      .map((row) => row.id);
    const exhaustedRows = eligible.filter(
      (row) => row.retryCount >= row.maxRetries,
    );

    await this.prisma.$transaction(async (tx) => {
      if (regularIds.length > 0) {
        await tx.notification.updateMany({
          where: {
            id: { in: regularIds },
            status: NotificationStatus.FAILED,
          },
          data: {
            status: NotificationStatus.PENDING,
            nextRetryAt: now,
            lastError: null,
          },
        });
      }

      for (const row of exhaustedRows) {
        await tx.notification.updateMany({
          where: {
            id: row.id,
            status: NotificationStatus.FAILED,
          },
          data: {
            status: NotificationStatus.PENDING,
            nextRetryAt: now,
            lastError: null,
            maxRetries: row.retryCount + 1,
          },
        });
      }
    });

    const notificationIds = eligible.map((row) => row.id);
    return {
      requeuedCount: notificationIds.length,
      skippedCount,
      notificationIds,
      executedAt: now.toISOString(),
    };
  }
}
