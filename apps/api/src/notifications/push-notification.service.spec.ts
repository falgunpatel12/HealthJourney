import type { ConfigService } from '@nestjs/config';
import { NotificationChannel, NotificationStatus } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import {
  PermanentPushTransportError,
  RetryablePushTransportError,
} from './expo-push.transport';
import { FakePushTransport } from './fake-push.transport';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { PushNotificationService } from './push-notification.service';

describe('PushNotificationService & NotificationDispatcherService', () => {
  const prismaMock = {
    deviceToken: {
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    notification: {
      update: jest.fn(),
      findMany: jest.fn(),
    },
    notificationPreference: {
      findUnique: jest.fn(),
    },
    notificationDeliveryAttempt: {
      create: jest.fn(),
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const configMock = {
    get: jest.fn(),
  };

  let fakeTransport: FakePushTransport;
  let pushService: PushNotificationService;
  let dispatcher: NotificationDispatcherService;

  beforeEach(() => {
    jest.clearAllMocks();
    fakeTransport = new FakePushTransport();
    configMock.get.mockImplementation((key: string, fallback?: unknown) => {
      if (key === 'NOTIFICATIONS_ENABLED') return 'true';
      if (key === 'NOTIFICATIONS_BATCH_SIZE') return '25';
      return fallback;
    });

    pushService = new PushNotificationService(
      prismaMock as unknown as PrismaService,
      fakeTransport,
    );
    dispatcher = new NotificationDispatcherService(
      prismaMock as unknown as PrismaService,
      configMock as unknown as ConfigService,
      pushService,
    );
  });

  it('delivers to multiple active devices, stores expoTicketId, and marks SENT', async () => {
    prismaMock.deviceToken.findMany.mockResolvedValueOnce([
      { id: 'dev-1', token: 'ExponentPushToken[1]' },
      { id: 'dev-2', token: 'ExponentPushToken[2]' },
    ]);

    const res = await pushService.deliverNotification({
      id: 'notif-1',
      userId: 'user-1',
      channel: NotificationChannel.BOTH,
      title: 'Daily reminder',
      body: 'Time for your scheduled wellness activity.',
      deepLink: { tab: 'careplan' },
      retryCount: 0,
      maxRetries: 3,
    });

    expect(res.outcome).toBe('SENT');
    expect(fakeTransport.sentMessages).toHaveLength(2);
    expect(prismaMock.notificationDeliveryAttempt.create).toHaveBeenCalledTimes(2);
    expect(prismaMock.notification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'notif-1' },
        data: expect.objectContaining({
          status: NotificationStatus.SENT,
          expoTicketId: 'fake-ticket-1',
        }),
      }),
    );
  });

  it('deactivates device token when Expo ticket returns DeviceNotRegistered', async () => {
    prismaMock.deviceToken.findMany.mockResolvedValueOnce([
      { id: 'dev-dead', token: 'ExponentPushToken[dead]' },
    ]);
    fakeTransport.nextTicketOverrides.set('ExponentPushToken[dead]', {
      status: 'error',
      message: 'Not registered',
      details: { error: 'DeviceNotRegistered' },
    });

    const res = await pushService.deliverNotification({
      id: 'notif-2',
      userId: 'user-1',
      channel: NotificationChannel.PUSH,
      title: 'Reminder',
      body: 'Body',
      deepLink: null,
      retryCount: 0,
      maxRetries: 3,
    });

    expect(res.outcome).toBe('FAILED');
    expect(prismaMock.deviceToken.update).toHaveBeenCalledWith({
      where: { id: 'dev-dead' },
      data: { isActive: false },
    });
    expect(prismaMock.notification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: NotificationStatus.FAILED,
          nextRetryAt: null,
        }),
      }),
    );
  });

  it('schedules exponential backoff retry on retryable transport errors and stops on permanent errors', async () => {
    prismaMock.deviceToken.findMany.mockResolvedValue([
      { id: 'dev-1', token: 'ExponentPushToken[1]' },
    ]);
    fakeTransport.nextSendError = new RetryablePushTransportError('429');

    const retryRes = await pushService.deliverNotification({
      id: 'notif-retry',
      userId: 'user-1',
      channel: NotificationChannel.PUSH,
      title: 'Reminder',
      body: 'Body',
      deepLink: null,
      retryCount: 1,
      maxRetries: 3,
    });

    expect(retryRes.outcome).toBe('RETRY_SCHEDULED');
    const retryUpdate = prismaMock.notification.update.mock.calls[0][0];
    expect(retryUpdate.data.retryCount).toBe(2);
    expect(retryUpdate.data.nextRetryAt).toBeInstanceOf(Date);

    fakeTransport.nextSendError = new PermanentPushTransportError('400');
    const permRes = await pushService.deliverNotification({
      id: 'notif-perm',
      userId: 'user-1',
      channel: NotificationChannel.PUSH,
      title: 'Reminder',
      body: 'Body',
      deepLink: null,
      retryCount: 0,
      maxRetries: 3,
    });
    expect(permRes.outcome).toBe('FAILED');
    const permUpdate = prismaMock.notification.update.mock.calls[1][0];
    expect(permUpdate.data.nextRetryAt).toBeNull();
  });

  it('processes pending Expo receipts and deactivates DeviceNotRegistered tokens', async () => {
    prismaMock.notification.findMany.mockResolvedValueOnce([
      { id: 'notif-1', expoTicketId: 'ticket-dead' },
    ]);
    fakeTransport.receiptsByTicketId.set('ticket-dead', {
      status: 'error',
      message: 'Device unregistered',
      details: { error: 'DeviceNotRegistered' },
    });
    prismaMock.notificationDeliveryAttempt.findFirst.mockResolvedValueOnce({
      deviceTokenId: 'dev-dead',
    });

    const res = await pushService.processPendingReceipts(50);

    expect(res.checked).toBe(1);
    expect(prismaMock.notification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'notif-1' },
        data: expect.objectContaining({
          expoReceiptStatus: 'DeviceNotRegistered',
          receiptCheckedAt: expect.any(Date),
        }),
      }),
    );
    expect(prismaMock.deviceToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'dev-dead' },
      data: { isActive: false },
    });
  });

  it('skips dispatch and receipt checks when NOTIFICATIONS_ENABLED is false', async () => {
    configMock.get.mockImplementation((key: string, fallback?: unknown) => {
      if (key === 'NOTIFICATIONS_ENABLED') return 'false';
      return fallback;
    });

    const dispatchRes = await dispatcher.dispatchDueNotifications();
    const receiptRes = await dispatcher.checkPendingReceipts();

    expect(dispatchRes.skipped).toBe(true);
    expect(receiptRes.skipped).toBe(true);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('cancels notification at dispatch when category is opted out and preserves in-app when pushEnabled is false', async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValueOnce({
      pushEnabled: true,
      inAppEnabled: true,
      activityReminders: false,
      adaptiveSuggestions: true,
      streakMilestones: true,
      weeklySummaries: true,
      coachFollowups: true,
      quietHoursStart: null,
      quietHoursEnd: null,
      timezone: 'Asia/Kolkata',
    });

    const catCancelled = await pushService.deliverNotification({
      id: 'notif-optout',
      userId: 'user-1',
      type: 'ACTIVITY_REMINDER',
      channel: NotificationChannel.BOTH,
      title: 'Reminder',
      body: 'Body',
      deepLink: null,
      retryCount: 0,
      maxRetries: 3,
    });
    expect(catCancelled.outcome).toBe('CANCELLED');
    expect(fakeTransport.sentMessages).toHaveLength(0);

    prismaMock.notificationPreference.findUnique.mockResolvedValueOnce({
      pushEnabled: false,
      inAppEnabled: true,
      activityReminders: true,
      adaptiveSuggestions: true,
      streakMilestones: true,
      weeklySummaries: true,
      coachFollowups: true,
      quietHoursStart: null,
      quietHoursEnd: null,
      timezone: 'Asia/Kolkata',
    });

    const pushDisabled = await pushService.deliverNotification({
      id: 'notif-inapp-only',
      userId: 'user-1',
      type: 'STREAK_MILESTONE',
      channel: NotificationChannel.BOTH,
      title: '3-day streak',
      body: 'Nice work!',
      deepLink: null,
      retryCount: 0,
      maxRetries: 3,
    });
    expect(pushDisabled.outcome).toBe('SENT');
    expect(fakeTransport.sentMessages).toHaveLength(0);
    expect(prismaMock.notification.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          channel: NotificationChannel.IN_APP,
          status: NotificationStatus.SENT,
        }),
      }),
    );
  });
});
