import type {
  NotificationDeepLink,
  NotificationItem,
  NotificationType,
} from '../types/api';

export type AppTabTarget =
  | 'today'
  | 'careplan'
  | 'assessment'
  | 'coach'
  | 'progress';

export type CarePlanViewTarget =
  | 'today'
  | 'schedule'
  | 'progress'
  | 'adapt'
  | 'recs'
  | 'reminders'
  | 'prefs';

export interface ResolvedDeepLink {
  tab: AppTabTarget;
  carePlanView?: CarePlanViewTarget;
}

const TYPE_LABELS: Record<NotificationType, string> = {
  ACTIVITY_REMINDER: 'Activity Reminder',
  MISSED_ACTIVITY_NUDGE: 'Missed Activity',
  ADAPTIVE_SUGGESTION: 'Plan Suggestion',
  STREAK_MILESTONE: 'Streak Milestone',
  WEEKLY_SUMMARY: 'Weekly Summary',
  COACH_FOLLOWUP: 'Care Coach',
  SYSTEM_ANNOUNCEMENT: 'Announcement',
};

const VALID_APP_TABS = new Set<AppTabTarget>([
  'today',
  'careplan',
  'assessment',
  'coach',
  'progress',
]);

const VALID_CARE_PLAN_VIEWS = new Set<CarePlanViewTarget>([
  'today',
  'schedule',
  'progress',
  'adapt',
  'recs',
  'reminders',
  'prefs',
]);

export function isNotificationUnread(
  notification: Pick<NotificationItem, 'readAt'>,
): boolean {
  return !notification.readAt;
}

export function formatNotificationTypeLabel(
  type: NotificationType | string,
): string {
  if (type in TYPE_LABELS) {
    return TYPE_LABELS[type as NotificationType];
  }
  return type
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function formatNotificationTimestamp(
  iso: string,
  now: Date = new Date(),
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 60_000 && diffMs >= 0) {
    return 'Just now';
  }
  if (diffMs >= 60_000 && diffMs < 3_600_000) {
    const mins = Math.floor(diffMs / 60_000);
    return `${mins}m ago`;
  }
  if (diffMs >= 3_600_000 && diffMs < 86_400_000) {
    const hours = Math.floor(diffMs / 3_600_000);
    return `${hours}h ago`;
  }

  return date.toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatUnreadBadgeText(unreadCount: number): string | null {
  if (!Number.isFinite(unreadCount) || unreadCount <= 0) {
    return null;
  }
  if (unreadCount > 99) {
    return '99+';
  }
  return String(Math.floor(unreadCount));
}

export function countUnreadNotifications(
  items: ReadonlyArray<Pick<NotificationItem, 'readAt' | 'dismissedAt'>>,
): number {
  return items.filter((item) => !item.readAt && !item.dismissedAt).length;
}

export function applyMarkNotificationRead(
  items: ReadonlyArray<NotificationItem>,
  id: string,
  readAt: string = new Date().toISOString(),
): NotificationItem[] {
  return items.map((item) =>
    item.id === id && !item.readAt ? { ...item, readAt } : item,
  );
}

export function applyMarkAllNotificationsRead(
  items: ReadonlyArray<NotificationItem>,
  readAt: string = new Date().toISOString(),
): NotificationItem[] {
  return items.map((item) =>
    !item.readAt && !item.dismissedAt ? { ...item, readAt } : item,
  );
}

export function applyDismissNotification(
  items: ReadonlyArray<NotificationItem>,
  id: string,
): NotificationItem[] {
  return items.filter((item) => item.id !== id);
}

export function resolveNotificationDeepLinkTab(
  deepLink?: NotificationDeepLink | null,
): ResolvedDeepLink | null {
  if (!deepLink || typeof deepLink !== 'object') {
    return null;
  }

  const rawTab = typeof deepLink.tab === 'string' ? deepLink.tab.trim().toLowerCase() : '';
  if (!VALID_APP_TABS.has(rawTab as AppTabTarget)) {
    return null;
  }

  const tab = rawTab as AppTabTarget;
  if (tab === 'careplan' && typeof deepLink.view === 'string') {
    const rawView = deepLink.view.trim().toLowerCase();
    if (VALID_CARE_PLAN_VIEWS.has(rawView as CarePlanViewTarget)) {
      return { tab, carePlanView: rawView as CarePlanViewTarget };
    }
  }

  return { tab };
}
