import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ApiError,
  dismissNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/api';
import {
  applyDismissNotification,
  applyMarkAllNotificationsRead,
  applyMarkNotificationRead,
  formatNotificationTimestamp,
  formatNotificationTypeLabel,
  isNotificationUnread,
} from '../services/notifications-helpers';
import type {
  NotificationDeepLink,
  NotificationItem,
} from '../types/api';

interface NotificationCentreScreenProps {
  token: string;
  onLogout: () => void;
  onUnreadCountChange?: (unreadCount: number) => void;
  onNavigateDeepLink?: (deepLink: NotificationDeepLink) => void;
  onClose?: () => void;
}

export function NotificationCentreScreen({
  token,
  onLogout,
  onUnreadCountChange,
  onNavigateDeepLink,
  onClose,
}: NotificationCentreScreenProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyAll, setBusyAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const syncUnreadCount = useCallback(
    (nextCount: number) => {
      const normalized = Math.max(0, nextCount);
      setUnreadCount(normalized);
      onUnreadCountChange?.(normalized);
    },
    [onUnreadCountChange],
  );

  const loadInbox = useCallback(
    async (opts: { targetPage?: number; append?: boolean; isRefresh?: boolean } = {}) => {
      const targetPage = opts.targetPage ?? 1;
      if (opts.isRefresh) {
        setRefreshing(true);
      } else if (opts.append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const res = await listNotifications(token, {
          page: targetPage,
          limit: 20,
          unreadOnly,
        });
        setNotifications((prev) =>
          opts.append ? [...prev, ...res.data] : res.data,
        );
        setPage(res.meta.page);
        setTotalPages(res.meta.totalPages);
        syncUnreadCount(res.unreadCount);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load notifications.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [token, unreadOnly, onLogout, syncUnreadCount],
  );

  useEffect(() => {
    void loadInbox({ targetPage: 1 });
  }, [loadInbox]);

  const handleMarkRead = useCallback(
    async (item: NotificationItem) => {
      if (!isNotificationUnread(item) || busyId === item.id) return;
      setBusyId(item.id);
      setError('');
      try {
        const updated = await markNotificationRead(token, item.id);
        setNotifications((prev) =>
          unreadOnly
            ? prev.filter((n) => n.id !== item.id)
            : applyMarkNotificationRead(
                prev,
                item.id,
                updated.readAt ?? new Date().toISOString(),
              ),
        );
        syncUnreadCount(unreadCount - 1);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Could not mark notification as read.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [busyId, token, unreadOnly, unreadCount, onLogout, syncUnreadCount],
  );

  const handleMarkAllRead = useCallback(async () => {
    if (busyAll || unreadCount === 0) return;
    setBusyAll(true);
    setError('');
    try {
      await markAllNotificationsRead(token);
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        unreadOnly ? [] : applyMarkAllNotificationsRead(prev, nowIso),
      );
      syncUnreadCount(0);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Could not mark all notifications as read.',
      );
    } finally {
      setBusyAll(false);
    }
  }, [busyAll, unreadCount, token, unreadOnly, onLogout, syncUnreadCount]);

  const handleDismiss = useCallback(
    async (item: NotificationItem) => {
      if (busyId === item.id) return;
      setBusyId(item.id);
      setError('');
      try {
        await dismissNotification(token, item.id);
        setNotifications((prev) => applyDismissNotification(prev, item.id));
        if (isNotificationUnread(item)) {
          syncUnreadCount(unreadCount - 1);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Could not dismiss notification.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [busyId, token, unreadCount, onLogout, syncUnreadCount],
  );

  const handlePressCard = useCallback(
    async (item: NotificationItem) => {
      if (isNotificationUnread(item)) {
        await handleMarkRead(item);
      }
      if (item.deepLink && onNavigateDeepLink) {
        onNavigateDeepLink(item.deepLink);
      }
    },
    [handleMarkRead, onNavigateDeepLink],
  );

  if (loading && notifications.length === 0) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0f766e" />
        <Text style={styles.mutedText}>Loading notifications...</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.toolbar}>
        <View style={styles.toolbarLeft}>
          {onClose ? (
            <Pressable
              style={styles.backButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Back from notifications"
            >
              <Text style={styles.backButtonText}>Back</Text>
            </Pressable>
          ) : null}
          <View>
            <Text style={styles.title}>Notification Centre</Text>
            <Text style={styles.subtitle}>
              {unreadCount === 0
                ? 'All caught up'
                : `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`}
            </Text>
          </View>
        </View>

        <Pressable
          style={[
            styles.markAllBtn,
            (unreadCount === 0 || busyAll) && styles.btnDisabled,
          ]}
          onPress={() => void handleMarkAllRead()}
          disabled={unreadCount === 0 || busyAll}
          accessibilityRole="button"
          accessibilityLabel="Mark all notifications as read"
        >
          <Text style={styles.markAllBtnText}>
            {busyAll ? 'Saving...' : 'Mark all read'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.filterRow}>
        <Pressable
          style={[styles.filterChip, !unreadOnly && styles.filterChipActive]}
          onPress={() => setUnreadOnly(false)}
          accessibilityRole="tab"
          accessibilityState={{ selected: !unreadOnly }}
        >
          <Text
            style={[
              styles.filterChipText,
              !unreadOnly && styles.filterChipTextActive,
            ]}
          >
            All
          </Text>
        </Pressable>
        <Pressable
          style={[styles.filterChip, unreadOnly && styles.filterChipActive]}
          onPress={() => setUnreadOnly(true)}
          accessibilityRole="tab"
          accessibilityState={{ selected: unreadOnly }}
        >
          <Text
            style={[
              styles.filterChipText,
              unreadOnly && styles.filterChipTextActive,
            ]}
          >
            Unread ({unreadCount})
          </Text>
        </Pressable>
      </View>

      {error ? (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => void loadInbox({ targetPage: 1 })}
            accessibilityRole="button"
            accessibilityLabel="Retry loading notifications"
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadInbox({ targetPage: 1, isRefresh: true })}
          />
        }
      >
        {notifications.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {unreadOnly ? 'No Unread Notifications' : 'No Notifications Yet'}
            </Text>
            <Text style={styles.mutedText}>
              {unreadOnly
                ? 'You have read all your active notifications.'
                : 'Care plan reminders, streak milestones, and wellness updates will appear here.'}
            </Text>
          </View>
        ) : (
          notifications.map((item) => {
            const unread = isNotificationUnread(item);
            const isBusy = busyId === item.id;

            return (
              <Pressable
                key={item.id}
                style={[styles.card, unread && styles.cardUnread]}
                onPress={() => void handlePressCard(item)}
                accessibilityRole="button"
                accessibilityLabel={`${unread ? 'Unread' : 'Read'} notification: ${item.title}`}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.badgeGroup}>
                    {unread ? <View style={styles.unreadDot} /> : null}
                    <Text style={styles.typeBadge}>
                      {formatNotificationTypeLabel(item.type)}
                    </Text>
                    <Text
                      style={[
                        styles.statusPill,
                        unread ? styles.statusUnread : styles.statusRead,
                      ]}
                    >
                      {unread ? 'Unread' : 'Read'}
                    </Text>
                  </View>
                  <Text style={styles.timestamp}>
                    {formatNotificationTimestamp(item.createdAt)}
                  </Text>
                </View>

                <Text
                  style={[styles.cardTitle, unread && styles.cardTitleUnread]}
                >
                  {item.title}
                </Text>
                <Text style={styles.cardBody}>{item.body}</Text>

                <View style={styles.cardActions}>
                  {item.deepLink ? (
                    <Text style={styles.deepLinkHint}>Tap to open</Text>
                  ) : (
                    <View />
                  )}
                  <View style={styles.actionButtons}>
                    {unread ? (
                      <Pressable
                        style={[styles.actionBtn, isBusy && styles.btnDisabled]}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          void handleMarkRead(item);
                        }}
                        disabled={isBusy}
                        accessibilityRole="button"
                        accessibilityLabel={`Mark ${item.title} as read`}
                      >
                        <Text style={styles.actionBtnText}>Mark read</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      style={[
                        styles.dismissBtn,
                        isBusy && styles.btnDisabled,
                      ]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        void handleDismiss(item);
                      }}
                      disabled={isBusy}
                      accessibilityRole="button"
                      accessibilityLabel={`Dismiss ${item.title}`}
                    >
                      <Text style={styles.dismissBtnText}>Dismiss</Text>
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          })
        )}

        {page < totalPages ? (
          <Pressable
            style={[styles.loadMoreBtn, loadingMore && styles.btnDisabled]}
            onPress={() =>
              void loadInbox({ targetPage: page + 1, append: true })
            }
            disabled={loadingMore}
            accessibilityRole="button"
            accessibilityLabel="Load more notifications"
          >
            <Text style={styles.loadMoreText}>
              {loadingMore ? 'Loading more...' : 'Load more'}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f4f7f6' },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#f4f7f6',
    gap: 10,
  },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8e5',
    gap: 10,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  backButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#ecfdf5',
  },
  backButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0f766e',
  },
  title: { fontSize: 16, fontWeight: '800', color: '#102a27' },
  subtitle: { fontSize: 12, color: '#5b706c', marginTop: 1 },
  markAllBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#0f766e',
  },
  markAllBtnText: { fontSize: 12, fontWeight: '700', color: '#ffffff' },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#e2e8e5',
  },
  filterChipActive: { backgroundColor: '#102a27' },
  filterChipText: { fontSize: 12, fontWeight: '700', color: '#334e49' },
  filterChipTextActive: { color: '#ffffff' },
  errorBanner: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  errorText: { fontSize: 13, color: '#b91c1c', flex: 1 },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#dc2626',
  },
  retryBtnText: { fontSize: 12, fontWeight: '700', color: '#ffffff' },
  list: { flex: 1 },
  listContent: { padding: 16, gap: 10, paddingBottom: 28 },
  emptyBox: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 24,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: '#102a27' },
  mutedText: { fontSize: 13, color: '#5b706c', textAlign: 'center' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    gap: 6,
  },
  cardUnread: {
    backgroundColor: '#f0fdfa',
    borderColor: '#99f6e4',
    borderLeftWidth: 4,
    borderLeftColor: '#0f766e',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  badgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0f766e',
  },
  typeBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0f766e',
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusPill: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusUnread: {
    color: '#0f766e',
    backgroundColor: '#ccfbf1',
  },
  statusRead: {
    color: '#5b706c',
    backgroundColor: '#f1f5f9',
  },
  timestamp: { fontSize: 11, color: '#64748b' },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#102a27' },
  cardTitleUnread: { fontWeight: '800' },
  cardBody: { fontSize: 13, color: '#334e49', lineHeight: 18 },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  deepLinkHint: { fontSize: 11, fontWeight: '600', color: '#0f766e' },
  actionButtons: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#0f766e',
  },
  actionBtnText: { fontSize: 12, fontWeight: '700', color: '#ffffff' },
  dismissBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  dismissBtnText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  loadMoreBtn: {
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#e2e8e5',
    alignItems: 'center',
    marginTop: 4,
  },
  loadMoreText: { fontSize: 13, fontWeight: '700', color: '#102a27' },
  btnDisabled: { opacity: 0.45 },
});
