import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AssessmentScreen } from './src/screens/AssessmentScreen';
import { CareCoachScreen } from './src/screens/CareCoachScreen';
import { DailyCarePlanScreen } from './src/screens/DailyCarePlanScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { NotificationCentreScreen } from './src/screens/NotificationCentreScreen';
import { TodayTasksScreen } from './src/screens/TodayTasksScreen';
import { TaskCompletionScreen } from './src/screens/TaskCompletionScreen';
import { WeeklyProgressScreen } from './src/screens/WeeklyProgressScreen';
import {
  ApiError,
  getTodayRoutines,
  getUnreadNotificationCount,
} from './src/services/api';
import {
  type CarePlanViewTarget,
  formatUnreadBadgeText,
  resolveNotificationDeepLinkTab,
} from './src/services/notifications-helpers';
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from './src/services/token-storage';
import type { NotificationDeepLink, RoutineTaskItem } from './src/types/api';

type ActiveTab = 'today' | 'careplan' | 'assessment' | 'coach' | 'progress';

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [hydratingToken, setHydratingToken] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const [carePlanInitialView, setCarePlanInitialView] =
    useState<CarePlanViewTarget>('today');
  const [showNotifications, setShowNotifications] = useState(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [selectedTask, setSelectedTask] = useState<RoutineTaskItem | null>(
    null,
  );
  const [tasks, setTasks] = useState<RoutineTaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [refreshingTasks, setRefreshingTasks] = useState(false);
  const [tasksError, setTasksError] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      const saved = await getStoredToken();
      if (active) {
        if (saved) setToken(saved);
        setHydratingToken(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = useCallback(async (jwt: string) => {
    await setStoredToken(jwt);
    setToken(jwt);
  }, []);

  const handleLogout = useCallback(() => {
    void clearStoredToken();
    setToken(null);
    setSelectedTask(null);
    setShowNotifications(false);
    setUnreadNotificationsCount(0);
    setTasks([]);
    setActiveTab('today');
  }, []);

  const loadUnreadCount = useCallback(
    async (authToken: string) => {
      try {
        const res = await getUnreadNotificationCount(authToken);
        setUnreadNotificationsCount(res.unreadCount);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleLogout();
        }
      }
    },
    [handleLogout],
  );

  const loadTasks = useCallback(
    async (authToken: string, isRefresh = false) => {
      if (isRefresh) {
        setRefreshingTasks(true);
      } else {
        setLoadingTasks(true);
      }

      try {
        const result = await getTodayRoutines(authToken);
        setTasks(result);
        setTasksError('');
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleLogout();
          return;
        }
        setTasksError(
          err instanceof Error
            ? err.message
            : 'Unable to load routine tasks.',
        );
      } finally {
        setLoadingTasks(false);
        setRefreshingTasks(false);
      }
    },
    [handleLogout],
  );

  useEffect(() => {
    if (token) {
      void loadTasks(token);
      void loadUnreadCount(token);
    }
  }, [token, loadTasks, loadUnreadCount]);

  const handleNavigateDeepLink = useCallback(
    (deepLink: NotificationDeepLink) => {
      const target = resolveNotificationDeepLinkTab(deepLink);
      setShowNotifications(false);
      setSelectedTask(null);
      if (!target) return;
      if (target.tab === 'careplan' && target.carePlanView) {
        setCarePlanInitialView(target.carePlanView);
      }
      setActiveTab(target.tab);
    },
    [],
  );

  if (hydratingToken) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color="#0f766e" />
        <StatusBar style="dark" />
      </SafeAreaView>
    );
  }

  if (!token) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <LoginScreen
          onAuthenticated={(jwt) => void handleAuthenticated(jwt)}
        />
        <StatusBar style="dark" />
      </SafeAreaView>
    );
  }

  const subtitle = showNotifications
    ? 'In-App Notification Centre'
    : selectedTask
      ? 'Task Details'
      : activeTab === 'today'
        ? 'Daily Care Routine'
        : activeTab === 'careplan'
          ? 'Care Plan Schedule'
          : activeTab === 'assessment'
            ? 'Lifestyle Assessment'
            : activeTab === 'coach'
              ? 'Wellness Care Coach'
              : 'Weekly Adherence';

  const badgeText = formatUnreadBadgeText(unreadNotificationsCount);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>HealthJourney</Text>
          <Text style={styles.headerSubtitle}>{subtitle}</Text>
        </View>

        <Pressable
          style={[
            styles.inboxButton,
            showNotifications && styles.inboxButtonActive,
          ]}
          onPress={() => {
            setShowNotifications((prev) => !prev);
            if (token) void loadUnreadCount(token);
          }}
          accessibilityRole="button"
          accessibilityLabel={
            badgeText
              ? `Open notifications, ${badgeText} unread`
              : 'Open notifications'
          }
        >
          <Text
            style={[
              styles.inboxButtonText,
              showNotifications && styles.inboxButtonTextActive,
            ]}
          >
            Inbox
          </Text>
          {badgeText ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badgeText}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <View style={styles.body}>
        {showNotifications ? (
          <NotificationCentreScreen
            token={token}
            onLogout={handleLogout}
            onUnreadCountChange={setUnreadNotificationsCount}
            onNavigateDeepLink={handleNavigateDeepLink}
            onClose={() => setShowNotifications(false)}
          />
        ) : selectedTask ? (
          <TaskCompletionScreen
            task={selectedTask}
            token={token}
            onBack={() => setSelectedTask(null)}
            onCompleted={async () => {
              await loadTasks(token, true);
            }}
          />
        ) : activeTab === 'today' ? (
          <TodayTasksScreen
            tasks={tasks}
            loading={loadingTasks}
            refreshing={refreshingTasks}
            error={tasksError}
            onRefresh={() => void loadTasks(token, true)}
            onSelectTask={(task) => setSelectedTask(task)}
          />
        ) : activeTab === 'careplan' ? (
          <DailyCarePlanScreen
            token={token}
            onLogout={handleLogout}
            initialViewMode={carePlanInitialView}
            onOpenNotifications={() => setShowNotifications(true)}
            unreadNotificationsCount={unreadNotificationsCount}
          />
        ) : activeTab === 'assessment' ? (
          <AssessmentScreen token={token} />
        ) : activeTab === 'coach' ? (
          <CareCoachScreen token={token} onLogout={handleLogout} />
        ) : (
          <WeeklyProgressScreen token={token} onLogout={handleLogout} />
        )}
      </View>

      {!selectedTask && !showNotifications && (
        <View style={styles.tabBar}>
          {(
            [
              { id: 'today', label: 'Today' },
              { id: 'careplan', label: 'Plan' },
              { id: 'assessment', label: 'Assess' },
              { id: 'coach', label: 'Coach' },
              { id: 'progress', label: 'Progress' },
            ] as const
          ).map((tab) => (
            <Pressable
              key={tab.id}
              style={[
                styles.tabButton,
                activeTab === tab.id && styles.tabButtonActive,
              ]}
              onPress={() => {
                setActiveTab(tab.id);
                if (token) void loadUnreadCount(token);
              }}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === tab.id && styles.tabTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      <StatusBar style="dark" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f4f7f6',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8e5',
    backgroundColor: '#ffffff',
    gap: 12,
  },
  headerLeft: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#102a27',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#5b706c',
    marginTop: 2,
  },
  inboxButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#99f6e4',
  },
  inboxButtonActive: {
    backgroundColor: '#0f766e',
    borderColor: '#0f766e',
  },
  inboxButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0f766e',
  },
  inboxButtonTextActive: {
    color: '#ffffff',
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#dc2626',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#ffffff',
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#e2e8e5',
    backgroundColor: '#ffffff',
    padding: 8,
    gap: 6,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  tabButtonActive: {
    backgroundColor: '#ecfdf5',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#5b706c',
  },
  tabTextActive: {
    color: '#0f766e',
  },
});
