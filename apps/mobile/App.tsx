import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { LoginScreen } from './src/screens/LoginScreen';
import { TodayTasksScreen } from './src/screens/TodayTasksScreen';
import { TaskCompletionScreen } from './src/screens/TaskCompletionScreen';
import { WeeklyProgressScreen } from './src/screens/WeeklyProgressScreen';
import { ApiError, getTodayRoutines } from './src/services/api';
import type { RoutineTaskItem } from './src/types/api';

type ActiveTab = 'today' | 'progress';

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const [selectedTask, setSelectedTask] = useState<RoutineTaskItem | null>(
    null,
  );
  const [tasks, setTasks] = useState<RoutineTaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [refreshingTasks, setRefreshingTasks] = useState(false);
  const [tasksError, setTasksError] = useState('');

  const handleLogout = useCallback(() => {
    setToken(null);
    setSelectedTask(null);
    setTasks([]);
    setActiveTab('today');
  }, []);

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
    }
  }, [token, loadTasks]);

  if (!token) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <LoginScreen onAuthenticated={(jwt) => setToken(jwt)} />
        <StatusBar style="dark" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>HealthJourney</Text>
        <Text style={styles.headerSubtitle}>
          {selectedTask
            ? 'Task Details'
            : activeTab === 'today'
              ? 'Daily Care Routine'
              : 'Weekly Adherence'}
        </Text>
      </View>

      <View style={styles.body}>
        {selectedTask ? (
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
        ) : (
          <WeeklyProgressScreen token={token} onLogout={handleLogout} />
        )}
      </View>

      {!selectedTask && (
        <View style={styles.tabBar}>
          <Pressable
            style={[
              styles.tabButton,
              activeTab === 'today' && styles.tabButtonActive,
            ]}
            onPress={() => setActiveTab('today')}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === 'today' && styles.tabTextActive,
              ]}
            >
              Today&apos;s Tasks
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.tabButton,
              activeTab === 'progress' && styles.tabButtonActive,
            ]}
            onPress={() => setActiveTab('progress')}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === 'progress' && styles.tabTextActive,
              ]}
            >
              Weekly Progress
            </Text>
          </Pressable>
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
  header: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    backgroundColor: '#ffffff',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0f172a',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    backgroundColor: '#ffffff',
    padding: 8,
    gap: 8,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  tabButtonActive: {
    backgroundColor: '#eff6ff',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  tabTextActive: {
    color: '#2563eb',
  },
});
