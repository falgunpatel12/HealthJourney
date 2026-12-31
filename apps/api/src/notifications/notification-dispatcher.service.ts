import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Notification } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PushNotificationService } from './push-notification.service';

@Injectable()
export class NotificationDispatcherService {
  private readonly logger = new Logger(NotificationDispatcherService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly pushNotificationService: PushNotificationService,
  ) {}

  isEnabled(): boolean {
    return (
      this.configService.get<string>('NOTIFICATIONS_ENABLED', 'false') ===
      'true'
    );
  }

  getBatchSize(): number {
    const raw = Number(
      this.configService.get<string | number>('NOTIFICATIONS_BATCH_SIZE', 50),
    );
    return Number.isInteger(raw) && raw > 0 ? Math.min(raw, 500) : 50;
  }

  async claimDueNotifications(batchSize: number): Promise<Notification[]> {
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.$queryRaw<Notification[]>`
        WITH due AS (
          SELECT id
          FROM "Notification"
          WHERE (
            (status = 'PENDING' AND "scheduledFor" <= NOW())
            OR (
              status = 'FAILED'
              AND "retryCount" < "maxRetries"
              AND "nextRetryAt" IS NOT NULL
              AND "nextRetryAt" <= NOW()
            )
          )
          ORDER BY "scheduledFor" ASC
          LIMIT ${batchSize}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE "Notification" n
        SET status = 'PROCESSING',
            "updatedAt" = NOW()
        FROM due
        WHERE n.id = due.id
        RETURNING n.*;
      `;
      return claimed;
    });
  }

  async dispatchDueNotifications(): Promise<{
    skipped: boolean;
    claimed: number;
    sent: number;
    retryScheduled: number;
    failed: number;
  }> {
    if (!this.isEnabled()) {
      return {
        skipped: true,
        claimed: 0,
        sent: 0,
        retryScheduled: 0,
        failed: 0,
      };
    }

    const batchSize = this.getBatchSize();
    const claimed = await this.claimDueNotifications(batchSize);

    let sent = 0;
    let retryScheduled = 0;
    let failed = 0;

    for (const notification of claimed) {
      try {
        const res =
          await this.pushNotificationService.deliverNotification(notification);
        if (res.outcome === 'SENT') sent += 1;
        else if (res.outcome === 'RETRY_SCHEDULED') retryScheduled += 1;
        else if (res.outcome === 'FAILED') failed += 1;
      } catch (error) {
        failed += 1;
        this.logger.error(
          `Unexpected dispatch failure for notification ${notification.id}: ${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
      }
    }

    return {
      skipped: false,
      claimed: claimed.length,
      sent,
      retryScheduled,
      failed,
    };
  }

  async checkPendingReceipts(): Promise<{ skipped: boolean; checked: number }> {
    if (!this.isEnabled()) {
      return { skipped: true, checked: 0 };
    }

    const { checked } =
      await this.pushNotificationService.processPendingReceipts(
        this.getBatchSize(),
      );
    return { skipped: false, checked };
  }
}
