import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  dismissNotification,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../src/services/api.ts';
import {
  applyDismissNotification,
  applyMarkAllNotificationsRead,
  applyMarkNotificationRead,
  countUnreadNotifications,
  formatNotificationTimestamp,
  formatNotificationTypeLabel,
  formatUnreadBadgeText,
  isNotificationUnread,
  resolveNotificationDeepLinkTab,
} from '../src/services/notifications-helpers.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockJsonResponse(status, body) {
  return new Response(body === undefined ? '' : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeNotification(overrides = {}) {
  return {
    id: 'notif-1',
    type: 'ACTIVITY_REMINDER',
    channel: 'BOTH',
    status: 'SENT',
    title: 'Morning Hydration',
    body: 'Time for your scheduled hydration activity.',
    deepLink: { tab: 'careplan', view: 'today' },
    scheduledFor: '2026-12-31T08:00:00.000Z',
    sentAt: '2026-12-31T08:00:05.000Z',
    readAt: null,
    dismissedAt: null,
    createdAt: '2026-12-31T08:00:00.000Z',
    updatedAt: '2026-12-31T08:00:05.000Z',
    ...overrides,
  };
}

describe('notifications-helpers', () => {
  it('formats notification type labels and unread badge text', () => {
    assert.equal(formatNotificationTypeLabel('ACTIVITY_REMINDER'), 'Activity Reminder');
    assert.equal(formatNotificationTypeLabel('STREAK_MILESTONE'), 'Streak Milestone');
    assert.equal(formatNotificationTypeLabel('COACH_FOLLOWUP'), 'Care Coach');
    assert.equal(formatNotificationTypeLabel('CUSTOM_ALERT'), 'Custom Alert');

    assert.equal(formatUnreadBadgeText(0), null);
    assert.equal(formatUnreadBadgeText(-2), null);
    assert.equal(formatUnreadBadgeText(5), '5');
    assert.equal(formatUnreadBadgeText(120), '99+');
  });

  it('formats relative notification timestamps accurately', () => {
    const now = new Date('2026-12-31T10:00:00.000Z');
    assert.equal(formatNotificationTimestamp('2026-12-31T09:59:40.000Z', now), 'Just now');
    assert.equal(formatNotificationTimestamp('2026-12-31T09:45:00.000Z', now), '15m ago');
    assert.equal(formatNotificationTimestamp('2026-12-31T07:00:00.000Z', now), '3h ago');
    assert.equal(formatNotificationTimestamp('invalid-date', now), '');
  });

  it('tracks read/unread state and applies mark-read and mark-all-read immutably', () => {
    const n1 = makeNotification({ id: 'n1', readAt: null });
    const n2 = makeNotification({ id: 'n2', readAt: null });
    const n3 = makeNotification({ id: 'n3', readAt: '2026-12-31T07:00:00.000Z' });

    assert.equal(isNotificationUnread(n1), true);
    assert.equal(isNotificationUnread(n3), false);
    assert.equal(countUnreadNotifications([n1, n2, n3]), 2);

    const afterOne = applyMarkNotificationRead([n1, n2, n3], 'n1', '2026-12-31T09:00:00.000Z');
    assert.equal(afterOne[0].readAt, '2026-12-31T09:00:00.000Z');
    assert.equal(afterOne[1].readAt, null);
    assert.equal(countUnreadNotifications(afterOne), 1);

    const afterAll = applyMarkAllNotificationsRead(afterOne, '2026-12-31T09:30:00.000Z');
    assert.equal(countUnreadNotifications(afterAll), 0);
    assert.equal(afterAll[2].readAt, '2026-12-31T07:00:00.000Z');
  });

  it('handles dismissal state and excludes dismissed items from unread counts', () => {
    const n1 = makeNotification({ id: 'n1', readAt: null, dismissedAt: null });
    const n2 = makeNotification({
      id: 'n2',
      readAt: null,
      dismissedAt: '2026-12-31T09:00:00.000Z',
    });

    assert.equal(countUnreadNotifications([n1, n2]), 1);
    const remaining = applyDismissNotification([n1, n2], 'n1');
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, 'n2');
  });

  it('resolves valid notification deep links safely', () => {
    assert.deepEqual(resolveNotificationDeepLinkTab({ tab: 'careplan', view: 'reminders' }), {
      tab: 'careplan',
      carePlanView: 'reminders',
    });
    assert.deepEqual(resolveNotificationDeepLinkTab({ tab: 'coach' }), { tab: 'coach' });
    assert.equal(resolveNotificationDeepLinkTab({ tab: 'unknown' }), null);
    assert.equal(resolveNotificationDeepLinkTab(null), null);
  });
});

describe('notifications inbox API client', () => {
  it('calls listNotifications, getUnreadNotificationCount, markNotificationRead, markAllNotificationsRead, and dismissNotification', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), method: init?.method ?? 'GET' });
      if (String(url).includes('/unread-count')) {
        return mockJsonResponse(200, { unreadCount: 2 });
      }
      if (String(url).includes('/read-all')) {
        return mockJsonResponse(200, { updatedCount: 2, unreadCount: 0 });
      }
      if (String(url).endsWith('/read')) {
        return mockJsonResponse(200, makeNotification({ readAt: '2026-12-31T10:00:00.000Z' }));
      }
      if (init?.method === 'DELETE') {
        return mockJsonResponse(200, {
          dismissed: true,
          id: 'notif-1',
          dismissedAt: '2026-12-31T10:00:00.000Z',
        });
      }
      return mockJsonResponse(200, {
        data: [makeNotification()],
        unreadCount: 1,
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    };

    const listRes = await listNotifications('jwt-1', { page: 1, limit: 20, unreadOnly: true });
    assert.equal(listRes.unreadCount, 1);

    const countRes = await getUnreadNotificationCount('jwt-1');
    assert.equal(countRes.unreadCount, 2);

    const readRes = await markNotificationRead('jwt-1', 'notif-1');
    assert.ok(readRes.readAt);

    const readAllRes = await markAllNotificationsRead('jwt-1');
    assert.equal(readAllRes.unreadCount, 0);

    const dismissRes = await dismissNotification('jwt-1', 'notif-1');
    assert.equal(dismissRes.dismissed, true);

    assert.equal(calls.length, 5);
    assert.ok(calls[0].url.includes('/notifications?page=1&limit=20&unreadOnly=true'));
    assert.equal(calls[2].method, 'PATCH');
    assert.equal(calls[3].method, 'PATCH');
    assert.equal(calls[4].method, 'DELETE');
  });
});
