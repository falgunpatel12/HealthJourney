import {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
} from '@prisma/client';
import {
  NotificationsAdminService,
  sanitizeDiagnosticText,
} from './notifications-admin.service';

describe('NotificationsAdminService', () => {
  const createMockPrisma = () => {
    const prisma = {
      notification: {
        groupBy: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
        updateMany: jest.fn(),
      },
      deviceToken: {
        count: jest.fn(),
      },
      notificationDeliveryAttempt: {
        count: jest.fn(),
      },
      $transaction: jest.fn(async (fn: (tx: typeof prisma) => Promise<unknown>) =>
        fn(prisma),
      ),
    };
    return prisma;
  };

  describe('sanitizeDiagnosticText', () => {
    it('redacts push tokens, bearer tokens, and email addresses', () => {
      const raw =
        'Failed for ExponentPushToken[abc123] user alice@example.com with Bearer secret.jwt.token';
      const sanitized = sanitizeDiagnosticText(raw);

      expect(sanitized).not.toContain('ExponentPushToken[abc123]');
      expect(sanitized).not.toContain('alice@example.com');
      expect(sanitized).not.toContain('secret.jwt.token');
      expect(sanitized).toContain('[REDACTED_DEVICE_TOKEN]');
      expect(sanitized).toContain('[REDACTED_EMAIL]');
      expect(sanitized).toContain('Bearer [REDACTED]');
    });

    it('returns null for empty input and truncates very long errors', () => {
      expect(sanitizeDiagnosticText(null)).toBeNull();
      expect(sanitizeDiagnosticText('   ')).toBeNull();
      const long = 'x'.repeat(300);
      const sanitized = sanitizeDiagnosticText(long);
      expect(sanitized).toHaveLength(240);
      expect(sanitized?.endsWith('...')).toBe(true);
    });
  });

  describe('getMetrics', () => {
    it('computes aggregate status counts, read rate, delivery success rate, and breakdowns', async () => {
      const prisma = createMockPrisma();
      prisma.notification.groupBy
        .mockResolvedValueOnce([
          { status: NotificationStatus.SENT, _count: { _all: 8 } },
          { status: NotificationStatus.FAILED, _count: { _all: 2 } },
          { status: NotificationStatus.PENDING, _count: { _all: 3 } },
        ])
        .mockResolvedValueOnce([
          {
            type: NotificationType.ACTIVITY_REMINDER,
            status: NotificationStatus.SENT,
            _count: { _all: 6 },
          },
          {
            type: NotificationType.ACTIVITY_REMINDER,
            status: NotificationStatus.FAILED,
            _count: { _all: 2 },
          },
        ])
        .mockResolvedValueOnce([
          {
            channel: NotificationChannel.BOTH,
            status: NotificationStatus.SENT,
            _count: { _all: 8 },
          },
        ]);

      prisma.notification.count
        .mockResolvedValueOnce(4) // readCount
        .mockResolvedValueOnce(5) // last24hSent
        .mockResolvedValueOnce(1); // last24hFailed

      prisma.deviceToken.count
        .mockResolvedValueOnce(7) // active
        .mockResolvedValueOnce(3); // inactive

      prisma.notificationDeliveryAttempt.count
        .mockResolvedValueOnce(12) // totalAttempts
        .mockResolvedValueOnce(3); // failedAttempts

      const service = new NotificationsAdminService(prisma as never);
      const metrics = await service.getMetrics();

      expect(metrics.totals).toEqual({
        total: 13,
        sent: 8,
        failed: 2,
        pending: 3,
        processing: 0,
        cancelled: 0,
      });
      expect(metrics.engagement).toEqual({
        readCount: 4,
        unreadCount: 4,
        readRatePercent: 50,
      });
      expect(metrics.delivery).toEqual({
        totalAttempts: 12,
        failedAttempts: 3,
        last24hSent: 5,
        last24hFailed: 1,
        deliverySuccessRatePercent: 80,
      });
      expect(metrics.devices).toEqual({
        total: 10,
        active: 7,
        inactive: 3,
      });
      expect(metrics.byType).toHaveLength(1);
      expect(metrics.byChannel).toHaveLength(1);
      expect(metrics.generatedAt).toBeDefined();
    });

    it('handles zero records without NaN or division by zero', async () => {
      const prisma = createMockPrisma();
      prisma.notification.groupBy.mockResolvedValue([]);
      prisma.notification.count.mockResolvedValue(0);
      prisma.deviceToken.count.mockResolvedValue(0);
      prisma.notificationDeliveryAttempt.count.mockResolvedValue(0);

      const service = new NotificationsAdminService(prisma as never);
      const metrics = await service.getMetrics();

      expect(metrics.totals.total).toBe(0);
      expect(metrics.engagement.readRatePercent).toBe(0);
      expect(metrics.delivery.deliverySuccessRatePercent).toBe(0);
    });
  });

  describe('listFailures', () => {
    it('returns sanitized failure diagnostics without user PII or tokens', async () => {
      const prisma = createMockPrisma();
      const now = new Date('2026-12-31T12:00:00Z');
      prisma.notification.findMany.mockResolvedValue([
        {
          id: 'notif-1',
          type: NotificationType.ACTIVITY_REMINDER,
          channel: NotificationChannel.PUSH,
          status: NotificationStatus.FAILED,
          retryCount: 1,
          maxRetries: 3,
          scheduledFor: now,
          nextRetryAt: null,
          lastError: 'DeviceNotRegistered ExponentPushToken[secret-123]',
          expoReceiptStatus: 'error',
          receiptCheckedAt: now,
          createdAt: now,
          updatedAt: now,
          deliveryAttempts: [
            {
              provider: 'EXPO',
              status: 'ERROR',
              errorCode: 'DeviceNotRegistered',
              errorMessage: 'Token ExponentPushToken[secret-123] for test@user.com',
              createdAt: now,
            },
          ],
        },
        {
          id: 'notif-2',
          type: NotificationType.STREAK_MILESTONE,
          channel: NotificationChannel.BOTH,
          status: NotificationStatus.FAILED,
          retryCount: 3,
          maxRetries: 3,
          scheduledFor: now,
          nextRetryAt: null,
          lastError: 'Timeout',
          expoReceiptStatus: null,
          receiptCheckedAt: null,
          createdAt: now,
          updatedAt: now,
          deliveryAttempts: [],
        },
      ]);

      const service = new NotificationsAdminService(prisma as never);
      const all = await service.listFailures({ page: 1, limit: 20, filter: 'ALL' });

      expect(all.meta.total).toBe(2);
      expect(all.data[0].eligibleForRetry).toBe(true);
      expect(all.data[0].lastError).not.toContain('secret-123');
      expect(all.data[0].latestAttempt?.errorMessage).not.toContain('test@user.com');
      expect(all.data[0]).not.toHaveProperty('userId');
      expect(all.data[0]).not.toHaveProperty('title');
      expect(all.data[0]).not.toHaveProperty('body');

      const eligibleOnly = await service.listFailures({
        page: 1,
        limit: 20,
        filter: 'RETRY_ELIGIBLE',
      });
      expect(eligibleOnly.meta.total).toBe(1);
      expect(eligibleOnly.data[0].id).toBe('notif-1');

      const exhaustedOnly = await service.listFailures({
        page: 1,
        limit: 20,
        filter: 'RETRY_EXHAUSTED',
      });
      expect(exhaustedOnly.meta.total).toBe(1);
      expect(exhaustedOnly.data[0].id).toBe('notif-2');
    });
  });

  describe('retryFailed', () => {
    it('re-queues only eligible failed rows by default and skips exhausted rows', async () => {
      const prisma = createMockPrisma();
      prisma.notification.findMany.mockResolvedValue([
        { id: 'n-eligible', retryCount: 1, maxRetries: 3 },
        { id: 'n-exhausted', retryCount: 3, maxRetries: 3 },
      ]);
      prisma.notification.updateMany.mockResolvedValue({ count: 1 });

      const service = new NotificationsAdminService(prisma as never);
      const result = await service.retryFailed({ limit: 50, includeExhausted: false });

      expect(result.requeuedCount).toBe(1);
      expect(result.skippedCount).toBe(1);
      expect(result.notificationIds).toEqual(['n-eligible']);
      expect(prisma.notification.updateMany).toHaveBeenCalledTimes(1);
    });

    it('bumps maxRetries by 1 when includeExhausted is true', async () => {
      const prisma = createMockPrisma();
      prisma.notification.findMany.mockResolvedValue([
        { id: 'n-exhausted', retryCount: 3, maxRetries: 3 },
      ]);
      prisma.notification.updateMany.mockResolvedValue({ count: 1 });

      const service = new NotificationsAdminService(prisma as never);
      const result = await service.retryFailed({
        notificationIds: ['n-exhausted'],
        includeExhausted: true,
      });

      expect(result.requeuedCount).toBe(1);
      expect(result.skippedCount).toBe(0);
      expect(prisma.notification.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'n-exhausted', status: NotificationStatus.FAILED },
          data: expect.objectContaining({
            status: NotificationStatus.PENDING,
            lastError: null,
            maxRetries: 4,
          }),
        }),
      );
    });
  });
});
