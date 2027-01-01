import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { CarePlanReminderService } from '../src/notifications/care-plan-reminder.service';
import { FakePushTransport } from '../src/notifications/fake-push.transport';
import { NotificationDispatcherService } from '../src/notifications/notification-dispatcher.service';
import { PushNotificationService } from '../src/notifications/push-notification.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Phase 5 Notifications Foundation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let userAToken = '';
  let userBToken = '';
  let adminToken = '';
  let userAId = '';
  let userBId = '';
  let adminUserId = '';

  const runId = Date.now();
  const userAEmail = `phase5-a-${runId}@example.com`;
  const userBEmail = `phase5-b-${runId}@example.com`;
  const adminEmail = `phase5-admin-${runId}@example.com`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);

    const regA = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Phase5 User A',
        email: userAEmail,
        password: 'Password123!',
      })
      .expect(201);

    const loginA = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: userAEmail, password: 'Password123!' })
      .expect(201);
    const bodyA = loginA.body as {
      accessToken: string;
      user?: { id: string };
    };
    userAToken = bodyA.accessToken;
    userAId =
      bodyA.user?.id ??
      (regA.body as { id?: string; user?: { id: string } }).user?.id ??
      (regA.body as { id?: string }).id ??
      '';

    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Phase5 User B',
        email: userBEmail,
        password: 'Password123!',
      })
      .expect(201);

    const loginB = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: userBEmail, password: 'Password123!' })
      .expect(201);
    const bodyB = loginB.body as {
      accessToken: string;
      user?: { id: string };
    };
    userBToken = bodyB.accessToken;
    userBId =
      bodyB.user?.id ??
      (regB.body as { id?: string; user?: { id: string } }).user?.id ??
      (regB.body as { id?: string }).id ??
      '';

    const regAdmin = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Phase5 Admin',
        email: adminEmail,
        password: 'Password123!',
      })
      .expect(201);
    adminUserId =
      (regAdmin.body as { id?: string; user?: { id: string } }).user?.id ??
      (regAdmin.body as { id?: string }).id ??
      '';
    await prisma.user.update({
      where: { id: adminUserId },
      data: { role: 'ADMIN' },
    });
    const loginAdmin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: adminEmail, password: 'Password123!' })
      .expect(201);
    adminToken = (loginAdmin.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    if (prisma) {
      const userIds = [userAId, userBId, adminUserId].filter(Boolean);
      await prisma.carePlan.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: userIds } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated requests with 401', async () => {
    await request(app.getHttpServer()).get('/notifications').expect(401);
    await request(app.getHttpServer())
      .get('/notifications/preferences')
      .expect(401);
    await request(app.getHttpServer())
      .post('/notifications/devices')
      .send({ token: 'ExponentPushToken[unauth]', platform: 'IOS' })
      .expect(401);
  });

  it('registers, deduplicates, enforces ownership on, and deactivates device tokens', async () => {
    const pushToken = `ExponentPushToken[phase5-${runId}]`;

    // Invalid payload rejected
    await request(app.getHttpServer())
      .post('/notifications/devices')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ token: '', platform: 'INVALID_OS' })
      .expect(400);

    // Register for User A
    const regRes = await request(app.getHttpServer())
      .post('/notifications/devices')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        token: pushToken,
        platform: 'ANDROID',
        deviceName: 'Pixel Test',
      })
      .expect(201);
    const deviceId = (regRes.body as { id: string; isActive: boolean }).id;
    expect((regRes.body as { isActive: boolean }).isActive).toBe(true);

    // Duplicate registration by same user updates cleanly without 409/500
    const dupRes = await request(app.getHttpServer())
      .post('/notifications/devices')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        token: pushToken,
        platform: 'ANDROID',
        deviceName: 'Pixel Updated',
      })
      .expect(201);
    expect((dupRes.body as { id: string }).id).toBe(deviceId);
    expect((dupRes.body as { deviceName: string }).deviceName).toBe(
      'Pixel Updated',
    );

    // User B cannot deactivate User A's device token
    await request(app.getHttpServer())
      .delete(`/notifications/devices/${deviceId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    // User A deactivates their own device token
    const delRes = await request(app.getHttpServer())
      .delete(`/notifications/devices/${deviceId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((delRes.body as { isActive: boolean }).isActive).toBe(false);
  });

  it('initializes default preferences, validates updates, and paginates notification history without exposing internal errors', async () => {
    // Auto-init defaults
    const prefRes = await request(app.getHttpServer())
      .get('/notifications/preferences')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((prefRes.body as { pushEnabled: boolean }).pushEnabled).toBe(true);
    expect((prefRes.body as { timezone: string }).timezone).toBe(
      'Asia/Kolkata',
    );

    // Invalid quietHours / timezone rejected
    await request(app.getHttpServer())
      .patch('/notifications/preferences')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ quietHoursStart: '25:99' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/notifications/preferences')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ timezone: 'Not/A_Real_Zone' })
      .expect(400);

    // Valid update
    const updatedPref = await request(app.getHttpServer())
      .patch('/notifications/preferences')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        activityReminders: false,
        quietHoursStart: '22:30',
        quietHoursEnd: '06:30',
        timezone: 'Asia/Kolkata',
      })
      .expect(200);
    expect(
      (updatedPref.body as { activityReminders: boolean }).activityReminders,
    ).toBe(false);

    // Seed 3 notifications for User A (1 with internal lastError) & 1 for User B
    await prisma.notification.createMany({
      data: [
        {
          userId: userAId,
          type: 'ACTIVITY_REMINDER',
          title: 'Morning activity reminder',
          body: 'Time for your scheduled wellness activity.',
          idempotencyKey: `e2e-p5-a-1-${runId}`,
          lastError: 'INTERNAL_SECRET_DIAGNOSTIC',
        },
        {
          userId: userAId,
          type: 'STREAK_MILESTONE',
          title: '3-day streak reached',
          body: 'Keep up your daily consistency!',
          idempotencyKey: `e2e-p5-a-2-${runId}`,
          readAt: new Date(),
        },
        {
          userId: userAId,
          type: 'WEEKLY_SUMMARY',
          title: 'Weekly summary ready',
          body: 'View your 7-day wellness progress.',
          idempotencyKey: `e2e-p5-a-3-${runId}`,
        },
        {
          userId: userBId,
          type: 'ACTIVITY_REMINDER',
          title: 'User B private reminder',
          body: 'Should never appear for User A',
          idempotencyKey: `e2e-p5-b-1-${runId}`,
        },
      ],
    });

    const page1 = await request(app.getHttpServer())
      .get('/notifications?page=1&limit=2')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    const body1 = page1.body as {
      data: Array<Record<string, unknown>>;
      unreadCount: number;
      meta: { page: number; limit: number; total: number; totalPages: number };
    };
    expect(body1.data).toHaveLength(2);
    expect(body1.unreadCount).toBe(2);
    expect(body1.meta).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    for (const item of body1.data) {
      expect(item.lastError).toBeUndefined();
      expect(item.idempotencyKey).toBeUndefined();
      expect(String(item.title)).not.toContain('User B');
    }

    const unreadRes = await request(app.getHttpServer())
      .get('/notifications?unreadOnly=true')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((unreadRes.body as { data: unknown[] }).data).toHaveLength(2);
  });

  it('atomically claims due notifications without duplicate dispatch and processes receipts', async () => {
    const dispatcher = app.get(NotificationDispatcherService);
    const pushService = app.get(PushNotificationService);
    const fakeTransport = app.get(FakePushTransport);
    fakeTransport.reset();

    await prisma.deviceToken.create({
      data: {
        userId: userAId,
        token: `ExponentPushToken[concurrent-${runId}]`,
        platform: 'IOS',
        isActive: true,
      },
    });

    const [claim1, claim2] = await Promise.all([
      dispatcher.claimDueNotifications(10),
      dispatcher.claimDueNotifications(10),
    ]);

    const ids1 = new Set(claim1.map((n) => n.id));
    const overlap = claim2.filter((n) => ids1.has(n.id));
    expect(overlap).toHaveLength(0);

    const allClaimed = [...claim1, ...claim2].filter(
      (n) => n.userId === userAId,
    );
    expect(allClaimed.length).toBeGreaterThanOrEqual(1);

    for (const notif of allClaimed) {
      await pushService.deliverNotification(notif);
    }

    const receiptRes = await pushService.processPendingReceipts(50);
    expect(receiptRes.checked).toBeGreaterThanOrEqual(1);

    const secondReceiptCheck = await pushService.processPendingReceipts(50);
    expect(secondReceiptCheck.checked).toBe(0);
  });

  it('plans upcoming care-plan activity reminders idempotently and cancels them when completed', async () => {
    const reminderService = app.get(CarePlanReminderService);

    const plan = await prisma.carePlan.create({
      data: {
        userId: userAId,
        title: `Reminder Plan ${runId}`,
        status: 'ACTIVE',
        durationDays: 7,
        startDate: new Date('2026-12-31T00:00:00.000Z'),
      },
    });

    const activity = await prisma.carePlanActivity.create({
      data: {
        carePlanId: plan.id,
        title: `Morning Hydration ${runId}`,
        category: 'HYDRATION',
        scheduledDate: new Date('2026-12-31T00:00:00.000Z'),
        scheduledTime: '08:00',
        status: 'PENDING',
      },
    });

    // Ensure userA has activityReminders enabled
    await prisma.notificationPreference.update({
      where: { userId: userAId },
      data: {
        activityReminders: true,
        quietHoursStart: null,
        quietHoursEnd: null,
        timezone: 'Asia/Kolkata',
      },
    });

    // 07:50 IST = 02:20 UTC
    const refDate = new Date('2026-12-31T02:20:00.000Z');
    const first = await reminderService.planUpcomingActivityReminders(refDate);
    expect(first.created).toBeGreaterThanOrEqual(1);

    const second = await reminderService.planUpcomingActivityReminders(refDate);
    expect(second.created).toBe(0);

    const cancelled = await reminderService.cancelPendingRemindersForActivity(
      activity.id,
      userAId,
    );
    expect(cancelled).toBe(1);
  });

  it('supports custom reminder schedules CRUD, pause/resume, suggestions, and ownership isolation', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/notifications/reminders')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        title: 'Afternoon Water Break',
        category: 'HYDRATION',
        frequency: 'WEEKLY',
        reminderTime: '15:30',
        daysOfWeek: [1, 3, 5],
      })
      .expect(201);
    const scheduleId = (createRes.body as { id: string }).id;

    // Invalid weekly without daysOfWeek rejected
    await request(app.getHttpServer())
      .post('/notifications/reminders')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        title: 'Bad Weekly',
        frequency: 'WEEKLY',
        reminderTime: '10:00',
        daysOfWeek: [],
      })
      .expect(400);

    const listRes = await request(app.getHttpServer())
      .get('/notifications/reminders')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((listRes.body as Array<{ id: string }>).some((s) => s.id === scheduleId)).toBe(true);

    const sugRes = await request(app.getHttpServer())
      .get('/notifications/reminders/suggestions')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(Array.isArray((sugRes.body as { suggestions: unknown[] }).suggestions)).toBe(true);

    // User B cannot pause, update, or delete User A's reminder
    await request(app.getHttpServer())
      .patch(`/notifications/reminders/${scheduleId}/pause`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    const pauseRes = await request(app.getHttpServer())
      .patch(`/notifications/reminders/${scheduleId}/pause`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((pauseRes.body as { isPaused: boolean }).isPaused).toBe(true);

    const resumeRes = await request(app.getHttpServer())
      .patch(`/notifications/reminders/${scheduleId}/resume`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((resumeRes.body as { isPaused: boolean }).isPaused).toBe(false);

    const patchRes = await request(app.getHttpServer())
      .patch(`/notifications/reminders/${scheduleId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ reminderTime: '16:00' })
      .expect(200);
    expect((patchRes.body as { reminderTime: string }).reminderTime).toBe('16:00');

    await request(app.getHttpServer())
      .delete(`/notifications/reminders/${scheduleId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
  });

  it('supports disabling quiet hours with null and toggling pushEnabled without deleting history', async () => {
    const clearRes = await request(app.getHttpServer())
      .patch('/notifications/preferences')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        pushEnabled: false,
        quietHoursStart: null,
        quietHoursEnd: null,
      })
      .expect(200);
    expect((clearRes.body as { pushEnabled: boolean }).pushEnabled).toBe(false);
    expect((clearRes.body as { quietHoursStart: string | null }).quietHoursStart).toBeNull();

    // Unpaired quietHoursStart without quietHoursEnd is rejected
    await request(app.getHttpServer())
      .patch('/notifications/preferences')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ quietHoursStart: '22:00' })
      .expect(400);

    // Re-enable pushEnabled
    const reenableRes = await request(app.getHttpServer())
      .patch('/notifications/preferences')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ pushEnabled: true })
      .expect(200);
    expect((reenableRes.body as { pushEnabled: boolean }).pushEnabled).toBe(true);
  });

  it('enforces ADMIN RBAC, sanitizes failures, and retries eligible failed notifications (M8)', async () => {
    // Unauthenticated -> 401
    await request(app.getHttpServer())
      .get('/notifications/admin/metrics')
      .expect(401);
    await request(app.getHttpServer())
      .get('/notifications/admin/failures')
      .expect(401);
    await request(app.getHttpServer())
      .post('/notifications/admin/retry-failed')
      .send({})
      .expect(401);

    // Customer token -> 403
    await request(app.getHttpServer())
      .get('/notifications/admin/metrics')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/notifications/admin/failures')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post('/notifications/admin/retry-failed')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({})
      .expect(403);

    // Seed a failed notification containing sensitive text in lastError
    const failedNotif = await prisma.notification.create({
      data: {
        userId: userAId,
        type: 'ACTIVITY_REMINDER',
        channel: 'PUSH',
        status: 'FAILED',
        title: 'Private Title Should Not Leak',
        body: 'Private Body Should Not Leak',
        idempotencyKey: `m8-admin-fail-${runId}`,
        retryCount: 1,
        maxRetries: 3,
        lastError: `Push error for ExponentPushToken[secret-${runId}] (${userAEmail})`,
      },
    });

    // Admin metrics -> 200
    const metricsRes = await request(app.getHttpServer())
      .get('/notifications/admin/metrics')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const metrics = metricsRes.body as {
      totals: { total: number; failed: number };
      engagement: { readRatePercent: number };
      delivery: { deliverySuccessRatePercent: number };
      devices: { total: number; active: number };
      generatedAt: string;
    };
    expect(metrics.totals.total).toBeGreaterThanOrEqual(1);
    expect(metrics.totals.failed).toBeGreaterThanOrEqual(1);
    expect(typeof metrics.engagement.readRatePercent).toBe('number');
    expect(typeof metrics.delivery.deliverySuccessRatePercent).toBe('number');
    expect(metrics.generatedAt).toBeDefined();

    // Admin failures -> 200 & strictly sanitized
    const failuresRes = await request(app.getHttpServer())
      .get('/notifications/admin/failures?filter=RETRY_ELIGIBLE')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const failuresBody = failuresRes.body as {
      data: Array<{
        id: string;
        lastError: string | null;
        eligibleForRetry: boolean;
      }>;
    };
    const match = failuresBody.data.find((item) => item.id === failedNotif.id);
    expect(match).toBeDefined();
    expect(match?.eligibleForRetry).toBe(true);
    expect(match?.lastError).not.toContain(`secret-${runId}`);
    expect(match?.lastError).not.toContain(userAEmail);
    expect(match).not.toHaveProperty('title');
    expect(match).not.toHaveProperty('body');
    expect(match).not.toHaveProperty('userId');

    // Admin retry-failed -> 201 (re-queues eligible failed row)
    const retryRes = await request(app.getHttpServer())
      .post('/notifications/admin/retry-failed')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notificationIds: [failedNotif.id] })
      .expect(201);
    const retryBody = retryRes.body as {
      requeuedCount: number;
      notificationIds: string[];
    };
    expect(retryBody.requeuedCount).toBe(1);
    expect(retryBody.notificationIds).toEqual([failedNotif.id]);

    const updated = await prisma.notification.findUnique({
      where: { id: failedNotif.id },
    });
    expect(updated?.status).toBe('PENDING');
    expect(updated?.lastError).toBeNull();
  });

  it('supports in-app notification centre: unread count, mark read, read-all, soft dismissal, and ownership isolation (M7)', async () => {
    await request(app.getHttpServer())
      .get('/notifications/unread-count')
      .expect(401);
    await request(app.getHttpServer())
      .patch('/notifications/read-all')
      .expect(401);

    const n1 = await prisma.notification.create({
      data: {
        userId: userAId,
        type: 'ACTIVITY_REMINDER',
        title: `M7 Unread 1 ${runId}`,
        body: 'First unread notification',
        idempotencyKey: `m7-a-1-${runId}`,
      },
    });
    const n2 = await prisma.notification.create({
      data: {
        userId: userAId,
        type: 'STREAK_MILESTONE',
        title: `M7 Unread 2 ${runId}`,
        body: 'Second unread notification',
        idempotencyKey: `m7-a-2-${runId}`,
      },
    });
    const nB = await prisma.notification.create({
      data: {
        userId: userBId,
        type: 'ACTIVITY_REMINDER',
        title: `M7 User B ${runId}`,
        body: 'User B notification',
        idempotencyKey: `m7-b-1-${runId}`,
      },
    });

    const unreadBefore = await request(app.getHttpServer())
      .get('/notifications/unread-count')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((unreadBefore.body as { unreadCount: number }).unreadCount).toBeGreaterThanOrEqual(2);

    // User B cannot mark User A's notification as read or dismiss it
    await request(app.getHttpServer())
      .patch(`/notifications/${n1.id}/read`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/notifications/${n1.id}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    // Mark n1 as read, then repeat safely
    const read1 = await request(app.getHttpServer())
      .patch(`/notifications/${n1.id}/read`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((read1.body as { readAt: string | null }).readAt).not.toBeNull();

    const read1Repeat = await request(app.getHttpServer())
      .patch(`/notifications/${n1.id}/read`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((read1Repeat.body as { readAt: string | null }).readAt).toBe(
      (read1.body as { readAt: string | null }).readAt,
    );

    // Mark all as read for User A (does not affect User B)
    const readAllRes = await request(app.getHttpServer())
      .patch('/notifications/read-all')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((readAllRes.body as { unreadCount: number }).unreadCount).toBe(0);
    expect((readAllRes.body as { updatedCount: number }).updatedCount).toBeGreaterThanOrEqual(1);

    const userBUnread = await request(app.getHttpServer())
      .get('/notifications/unread-count')
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect((userBUnread.body as { unreadCount: number }).unreadCount).toBeGreaterThanOrEqual(1);

    // Soft-dismiss n2 and verify repeated dismissal is safe
    const dismissRes = await request(app.getHttpServer())
      .delete(`/notifications/${n2.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((dismissRes.body as { dismissed: boolean; id: string }).dismissed).toBe(true);
    expect((dismissRes.body as { id: string }).id).toBe(n2.id);

    const dismissRepeat = await request(app.getHttpServer())
      .delete(`/notifications/${n2.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect((dismissRepeat.body as { dismissed: boolean }).dismissed).toBe(true);

    // Dismissed row still exists in DB (soft dismissal) but is excluded from inbox
    const persisted = await prisma.notification.findUnique({ where: { id: n2.id } });
    expect(persisted?.dismissedAt).not.toBeNull();

    const inboxAfter = await request(app.getHttpServer())
      .get('/notifications?page=1&limit=50')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    const inboxIds = (inboxAfter.body as { data: Array<{ id: string }> }).data.map(
      (item) => item.id,
    );
    expect(inboxIds).not.toContain(n2.id);
    expect(inboxIds).toContain(n1.id);
    expect(inboxIds).not.toContain(nB.id);

    // Marking dismissed notification as read returns 404
    await request(app.getHttpServer())
      .patch(`/notifications/${n2.id}/read`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(404);
  });
});
