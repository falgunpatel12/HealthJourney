import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  type Notification,
} from '@prisma/client';
import {
  getZonedDateTimeParts,
  isWithinQuietHours,
} from '../common/utils/date.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  PermanentPushTransportError,
  RetryablePushTransportError,
} from './expo-push.transport';
import {
  PUSH_TRANSPORT,
  type ExpoPushMessage,
  type ExpoPushTicket,
  type PushTransport,
} from './push-transport.interface';

const BASE_BACKOFF_MS = 60_000;
const RETRYABLE_EXPO_ERRORS = new Set(['MessageRateExceeded']);
const QUIET_HOURS_DEFER_MS = 15 * 60_000;

function computeNextRetryAt(retryCount: number, now: Date): Date {
  const delayMs = BASE_BACKOFF_MS * Math.pow(2, Math.max(0, retryCount));
  return new Date(now.getTime() + delayMs);
}

function isCategoryEnabledForPrefs(
  type: NotificationType | undefined,
  prefs: {
    activityReminders: boolean;
    adaptiveSuggestions: boolean;
    streakMilestones: boolean;
    weeklySummaries: boolean;
    coachFollowups: boolean;
  },
): boolean {
  switch (type) {
    case NotificationType.ACTIVITY_REMINDER:
    case NotificationType.MISSED_ACTIVITY_NUDGE:
      return prefs.activityReminders;
    case NotificationType.ADAPTIVE_SUGGESTION:
      return prefs.adaptiveSuggestions;
    case NotificationType.STREAK_MILESTONE:
      return prefs.streakMilestones;
    case NotificationType.WEEKLY_SUMMARY:
      return prefs.weeklySummaries;
    case NotificationType.COACH_FOLLOWUP:
      return prefs.coachFollowups;
    default:
      return true;
  }
}

@Injectable()
export class PushNotificationService {
  private readonly logger = new Logger(PushNotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_TRANSPORT) private readonly pushTransport: PushTransport,
  ) {}

  async deliverNotification(
    notification: Pick<
      Notification,
      | 'id'
      | 'userId'
      | 'channel'
      | 'title'
      | 'body'
      | 'deepLink'
      | 'retryCount'
      | 'maxRetries'
    > & { type?: NotificationType },
  ): Promise<{
    outcome: 'SENT' | 'RETRY_SCHEDULED' | 'FAILED' | 'CANCELLED' | 'DEFERRED';
  }> {
    const now = new Date();

    const prefs = this.prisma.notificationPreference?.findUnique
      ? await this.prisma.notificationPreference.findUnique({
          where: { userId: notification.userId },
        })
      : null;

    if (prefs) {
      if (!isCategoryEnabledForPrefs(notification.type, prefs)) {
        await this.prisma.notification.update({
          where: { id: notification.id },
          data: {
            status: NotificationStatus.CANCELLED,
            nextRetryAt: null,
          },
        });
        return { outcome: 'CANCELLED' };
      }

      if (!prefs.pushEnabled && !prefs.inAppEnabled) {
        await this.prisma.notification.update({
          where: { id: notification.id },
          data: {
            status: NotificationStatus.CANCELLED,
            nextRetryAt: null,
          },
        });
        return { outcome: 'CANCELLED' };
      }

      if (!prefs.pushEnabled) {
        if (notification.channel === NotificationChannel.PUSH) {
          await this.prisma.notification.update({
            where: { id: notification.id },
            data: {
              status: NotificationStatus.CANCELLED,
              nextRetryAt: null,
            },
          });
          return { outcome: 'CANCELLED' };
        }

        await this.prisma.notification.update({
          where: { id: notification.id },
          data: {
            channel: NotificationChannel.IN_APP,
            status: NotificationStatus.SENT,
            sentAt: now,
            lastError: null,
            nextRetryAt: null,
          },
        });
        return { outcome: 'SENT' };
      }

      if (notification.channel !== NotificationChannel.IN_APP) {
        try {
          const local = getZonedDateTimeParts(
            now,
            prefs.timezone || 'Asia/Kolkata',
          );
          if (
            isWithinQuietHours(
              local.minutesOfDay,
              prefs.quietHoursStart,
              prefs.quietHoursEnd,
            )
          ) {
            await this.prisma.notification.update({
              where: { id: notification.id },
              data: {
                status: NotificationStatus.PENDING,
                scheduledFor: new Date(now.getTime() + QUIET_HOURS_DEFER_MS),
              },
            });
            return { outcome: 'DEFERRED' };
          }
        } catch {
          // Ignore malformed timezone and proceed safely
        }
      }
    }

    if (notification.channel === NotificationChannel.IN_APP) {
      await this.prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: NotificationStatus.SENT,
          sentAt: now,
          lastError: null,
          nextRetryAt: null,
        },
      });
      return { outcome: 'SENT' };
    }

    const activeDevices = await this.prisma.deviceToken.findMany({
      where: { userId: notification.userId, isActive: true },
      select: { id: true, token: true },
    });

    if (activeDevices.length === 0) {
      if (notification.channel === NotificationChannel.BOTH) {
        await this.prisma.notification.update({
          where: { id: notification.id },
          data: {
            status: NotificationStatus.SENT,
            sentAt: now,
            lastError: null,
            nextRetryAt: null,
          },
        });
        return { outcome: 'SENT' };
      }

      await this.prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: NotificationStatus.FAILED,
          lastError: 'no_active_devices',
          nextRetryAt: null,
        },
      });
      return { outcome: 'FAILED' };
    }

    const deepLinkData =
      notification.deepLink &&
      typeof notification.deepLink === 'object' &&
      !Array.isArray(notification.deepLink)
        ? (notification.deepLink as Record<string, unknown>)
        : undefined;

    const messages: ExpoPushMessage[] = activeDevices.map((device) => ({
      to: device.token,
      title: notification.title,
      body: notification.body,
      ...(deepLinkData ? { data: deepLinkData } : {}),
      sound: 'default',
    }));

    let tickets: ExpoPushTicket[];
    try {
      tickets = await this.pushTransport.sendBatch(messages);
    } catch (error) {
      const isRetryable =
        error instanceof RetryablePushTransportError ||
        !(error instanceof PermanentPushTransportError);
      const errMsg =
        error instanceof Error ? error.message.slice(0, 200) : 'transport_error';

      await this.prisma.notificationDeliveryAttempt.create({
        data: {
          notificationId: notification.id,
          provider: 'EXPO',
          status: 'TRANSPORT_ERROR',
          errorCode: isRetryable ? 'RETRYABLE_TRANSPORT' : 'PERMANENT_TRANSPORT',
          errorMessage: errMsg,
        },
      });

      return this.handleFailure(notification, errMsg, isRetryable, now);
    }

    let firstOkTicketId: string | null = null;
    let hasRetryableError = false;
    let lastErrorCode: string | null = null;

    for (let i = 0; i < activeDevices.length; i += 1) {
      const device = activeDevices[i];
      const ticket = tickets[i];

      if (!ticket) continue;

      if (ticket.status === 'ok' && ticket.id) {
        if (!firstOkTicketId) firstOkTicketId = ticket.id;
        await this.prisma.notificationDeliveryAttempt.create({
          data: {
            notificationId: notification.id,
            deviceTokenId: device.id,
            provider: 'EXPO',
            status: 'TICKET_OK',
            ticketId: ticket.id,
          },
        });
      } else {
        const errorCode = ticket.details?.error ?? 'TICKET_ERROR';
        lastErrorCode = errorCode;

        await this.prisma.notificationDeliveryAttempt.create({
          data: {
            notificationId: notification.id,
            deviceTokenId: device.id,
            provider: 'EXPO',
            status: 'TICKET_ERROR',
            errorCode,
            errorMessage: ticket.message?.slice(0, 200) ?? null,
          },
        });

        if (errorCode === 'DeviceNotRegistered') {
          await this.prisma.deviceToken.update({
            where: { id: device.id },
            data: { isActive: false },
          });
        } else if (RETRYABLE_EXPO_ERRORS.has(errorCode)) {
          hasRetryableError = true;
        }
      }
    }

    if (firstOkTicketId) {
      await this.prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: NotificationStatus.SENT,
          sentAt: now,
          expoTicketId: firstOkTicketId,
          lastError: null,
          nextRetryAt: null,
        },
      });
      return { outcome: 'SENT' };
    }

    return this.handleFailure(
      notification,
      lastErrorCode ?? 'expo_ticket_error',
      hasRetryableError,
      now,
    );
  }

  private async handleFailure(
    notification: Pick<Notification, 'id' | 'retryCount' | 'maxRetries'>,
    errorCode: string,
    isRetryable: boolean,
    now: Date,
  ): Promise<{ outcome: 'RETRY_SCHEDULED' | 'FAILED' }> {
    const nextAttempt = notification.retryCount + 1;
    const canRetry = isRetryable && nextAttempt < notification.maxRetries;

    await this.prisma.notification.update({
      where: { id: notification.id },
      data: {
        status: NotificationStatus.FAILED,
        retryCount: nextAttempt,
        lastError: errorCode,
        nextRetryAt: canRetry ? computeNextRetryAt(notification.retryCount, now) : null,
      },
    });

    return { outcome: canRetry ? 'RETRY_SCHEDULED' : 'FAILED' };
  }

  async processPendingReceipts(limit = 100): Promise<{ checked: number }> {
    const pending = await this.prisma.notification.findMany({
      where: {
        status: NotificationStatus.SENT,
        expoTicketId: { not: null },
        receiptCheckedAt: null,
      },
      orderBy: { sentAt: 'asc' },
      take: limit,
      select: {
        id: true,
        expoTicketId: true,
      },
    });

    const ticketIds = pending
      .map((n) => n.expoTicketId)
      .filter((id): id is string => Boolean(id));

    if (ticketIds.length === 0) {
      return { checked: 0 };
    }

    let receipts: Record<
      string,
      { status: 'ok' | 'error'; message?: string; details?: { error?: string } }
    >;
    try {
      receipts = await this.pushTransport.getReceipts(ticketIds);
    } catch (error) {
      this.logger.warn(
        `Receipt check deferred due to transport error: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
      return { checked: 0 };
    }

    const now = new Date();
    let checked = 0;

    for (const notif of pending) {
      const ticketId = notif.expoTicketId;
      if (!ticketId) continue;

      const receipt = receipts[ticketId];
      if (!receipt) continue;

      checked += 1;
      const receiptErrorCode =
        receipt.status === 'error'
          ? (receipt.details?.error ?? 'RECEIPT_ERROR')
          : null;

      await this.prisma.notificationDeliveryAttempt.create({
        data: {
          notificationId: notif.id,
          provider: 'EXPO',
          status: receipt.status === 'ok' ? 'RECEIPT_OK' : 'RECEIPT_ERROR',
          ticketId,
          errorCode: receiptErrorCode,
          errorMessage: receipt.message?.slice(0, 200) ?? null,
        },
      });

      await this.prisma.notification.update({
        where: { id: notif.id },
        data: {
          expoReceiptStatus: receipt.status === 'ok' ? 'OK' : receiptErrorCode,
          receiptCheckedAt: now,
          ...(receiptErrorCode ? { lastError: receiptErrorCode } : {}),
        },
      });

      if (receiptErrorCode === 'DeviceNotRegistered') {
        const attempt = await this.prisma.notificationDeliveryAttempt.findFirst({
          where: {
            notificationId: notif.id,
            ticketId,
            deviceTokenId: { not: null },
          },
          select: { deviceTokenId: true },
        });
        if (attempt?.deviceTokenId) {
          await this.prisma.deviceToken.updateMany({
            where: { id: attempt.deviceTokenId },
            data: { isActive: false },
          });
        }
      }
    }

    return { checked };
  }
}
