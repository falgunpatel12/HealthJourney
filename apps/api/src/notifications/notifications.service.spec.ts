import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DevicePlatform } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { DeviceTokenService } from './device-token.service';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationsService } from './notifications.service';

describe('Notifications Foundation Services', () => {
  const prismaMock = {
    deviceToken: {
      upsert: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    notificationPreference: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    notification: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };

  let deviceService: DeviceTokenService;
  let preferencesService: NotificationPreferencesService;
  let notificationsService: NotificationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    const prisma = prismaMock as unknown as PrismaService;
    deviceService = new DeviceTokenService(prisma);
    preferencesService = new NotificationPreferencesService(prisma);
    notificationsService = new NotificationsService(prisma);
  });

  describe('DeviceTokenService', () => {
    it('upserts device token for authenticated user without duplicates', async () => {
      prismaMock.deviceToken.upsert.mockResolvedValueOnce({
        id: 'dev-1',
        platform: DevicePlatform.ANDROID,
        deviceName: 'Pixel 8',
        isActive: true,
      });

      const res = await deviceService.registerDevice('user-1', {
        token: '  ExponentPushToken[abc123]  ',
        platform: DevicePlatform.ANDROID,
        deviceName: 'Pixel 8',
      });

      expect(res.id).toBe('dev-1');
      expect(prismaMock.deviceToken.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { token: 'ExponentPushToken[abc123]' },
          create: expect.objectContaining({ userId: 'user-1', isActive: true }),
          update: expect.objectContaining({ userId: 'user-1', isActive: true }),
        }),
      );
    });

    it('throws NotFoundException when deactivating missing or foreign device', async () => {
      prismaMock.deviceToken.findFirst.mockResolvedValueOnce(null);

      await expect(
        deviceService.deactivateDevice('dev-foreign', 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('deactivates owned active device token', async () => {
      prismaMock.deviceToken.findFirst.mockResolvedValueOnce({
        id: 'dev-1',
        isActive: true,
      });
      prismaMock.deviceToken.update.mockResolvedValueOnce({
        id: 'dev-1',
        isActive: false,
      });

      const res = await deviceService.deactivateDevice('dev-1', 'user-1');
      expect(res?.isActive).toBe(false);
    });
  });

  describe('NotificationPreferencesService', () => {
    it('creates or returns default preferences for user', async () => {
      prismaMock.notificationPreference.upsert.mockResolvedValueOnce({
        id: 'pref-1',
        pushEnabled: true,
        timezone: 'Asia/Kolkata',
      });

      const prefs = await preferencesService.getPreferences('user-1');
      expect(prefs.timezone).toBe('Asia/Kolkata');
    });

    it('rejects invalid IANA timezone on update', async () => {
      await expect(
        preferencesService.updatePreferences('user-1', {
          timezone: 'Mars/Olympus_Mons',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updates valid preferences and quiet hours', async () => {
      prismaMock.notificationPreference.upsert.mockResolvedValueOnce({
        id: 'pref-1',
        pushEnabled: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
        timezone: 'UTC',
      });

      const updated = await preferencesService.updatePreferences('user-1', {
        pushEnabled: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
        timezone: 'UTC',
      });

      expect(updated.pushEnabled).toBe(false);
      expect(updated.timezone).toBe('UTC');
    });

    it('rejects unpaired quietHoursStart without quietHoursEnd and allows clearing both to null', async () => {
      prismaMock.notificationPreference.findUnique.mockResolvedValueOnce({
        quietHoursStart: null,
        quietHoursEnd: null,
      });

      await expect(
        preferencesService.updatePreferences('user-1', {
          quietHoursStart: '22:00',
        }),
      ).rejects.toThrow(BadRequestException);

      prismaMock.notificationPreference.findUnique.mockResolvedValueOnce({
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      });
      prismaMock.notificationPreference.upsert.mockResolvedValueOnce({
        id: 'pref-1',
        quietHoursStart: null,
        quietHoursEnd: null,
      });

      const cleared = await preferencesService.updatePreferences('user-1', {
        quietHoursStart: null,
        quietHoursEnd: null,
      });
      expect(cleared.quietHoursStart).toBeNull();
      expect(cleared.quietHoursEnd).toBeNull();
    });
  });

  describe('NotificationsService', () => {
    it('returns paginated notification history and unreadCount using safe public select', async () => {
      prismaMock.notification.findMany.mockResolvedValueOnce([
        {
          id: 'notif-1',
          title: 'Daily wellness reminder',
          body: 'Time for your scheduled wellness activity.',
          readAt: null,
        },
      ]);
      prismaMock.notification.count
        .mockResolvedValueOnce(11)
        .mockResolvedValueOnce(4);

      const res = await notificationsService.listNotifications('user-1', {
        page: 2,
        limit: 5,
        unreadOnly: true,
      });

      expect(res.data).toHaveLength(1);
      expect(res.unreadCount).toBe(4);
      expect(res.meta).toEqual({
        page: 2,
        limit: 5,
        total: 11,
        totalPages: 3,
      });
      const callArgs = prismaMock.notification.findMany.mock.calls[0][0];
      expect(callArgs.select.lastError).toBeUndefined();
      expect(callArgs.select.expoTicketId).toBeUndefined();
      expect(callArgs.skip).toBe(5);
      expect(callArgs.take).toBe(5);
    });
  });
});
