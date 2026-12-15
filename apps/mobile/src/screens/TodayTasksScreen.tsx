import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { RoutineTaskItem } from '../types/api';

interface TodayTasksScreenProps {
  tasks: RoutineTaskItem[];
  loading: boolean;
  refreshing: boolean;
  error: string;
  onRefresh: () => void;
  onSelectTask: (task: RoutineTaskItem) => void;
}

export function TodayTasksScreen({
  tasks,
  loading,
  refreshing,
  error,
  onRefresh,
  onSelectTask,
}: TodayTasksScreenProps) {
  const completedCount = tasks.filter((task) =>
    task.completions.some((c) => c.isCompleted),
  ).length;
  const totalCount = tasks.length;
  const percent =
    totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.mutedText}>Loading today&apos;s routine...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
      }
    >
      <View style={styles.summaryCard}>
        <Text style={styles.summaryEyebrow}>TODAY&apos;S ROUTINE</Text>
        <Text style={styles.summaryTitle}>
          {completedCount} of {totalCount} Tasks Completed
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${percent}%` }]} />
        </View>
        <Text style={styles.summaryCaption}>
          {totalCount === 0
            ? 'No tasks scheduled for today.'
            : `${percent}% daily adherence · Tap any task to view & complete`}
        </Text>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {tasks.length === 0 && !error ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>All clear for today</Text>
          <Text style={styles.mutedText}>
            Once an administrator assigns an active care plan for today, your
            daily morning, afternoon, and evening tasks will appear here.
          </Text>
        </View>
      ) : (
        tasks.map((task) => {
          const isDone = task.completions.some((c) => c.isCompleted);
          return (
            <Pressable
              key={task.id}
              style={[styles.taskCard, isDone && styles.taskCardDone]}
              onPress={() => onSelectTask(task)}
            >
              <View style={styles.taskHeader}>
                <View style={styles.timeBadge}>
                  <Text style={styles.timeBadgeText}>{task.timeOfDay}</Text>
                </View>
                <View
                  style={[
                    styles.statusPill,
                    isDone ? styles.statusDone : styles.statusPending,
                  ]}
                >
                  <Text
                    style={
                      isDone ? styles.statusDoneText : styles.statusPendingText
                    }
                  >
                    {isDone ? '✓ Completed' : 'Pending'}
                  </Text>
                </View>
              </View>

              <Text style={styles.taskTitle}>{task.title}</Text>
              <Text style={styles.taskMeta}>
                {task.carePlan.brand.name} · {task.carePlan.title} · Day{' '}
                {task.dayNumber}
              </Text>
              {task.description ? (
                <Text style={styles.taskDescription} numberOfLines={2}>
                  {task.description}
                </Text>
              ) : null}
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#f1f5f9',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#f1f5f9',
  },
  mutedText: {
    color: '#64748b',
    fontSize: 14,
    lineHeight: 20,
  },
  summaryCard: {
    backgroundColor: '#1e3a8a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  summaryEyebrow: {
    color: '#93c5fd',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  summaryTitle: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '800',
    marginTop: 6,
  },
  progressTrack: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 999,
    marginTop: 14,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#34d399',
    borderRadius: 999,
  },
  summaryCaption: {
    color: '#dbeafe',
    fontSize: 12,
    marginTop: 10,
  },
  errorText: {
    color: '#dc2626',
    marginBottom: 12,
    fontSize: 13,
  },
  emptyCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 6,
  },
  taskCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  taskCardDone: {
    borderColor: '#bbf7d0',
    backgroundColor: '#f0fdf4',
  },
  taskHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  timeBadge: {
    backgroundColor: '#eff6ff',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  timeBadgeText: {
    color: '#1d4ed8',
    fontSize: 11,
    fontWeight: '700',
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusDone: {
    backgroundColor: '#dcfce7',
  },
  statusPending: {
    backgroundColor: '#fef3c7',
  },
  statusDoneText: {
    color: '#15803d',
    fontSize: 11,
    fontWeight: '700',
  },
  statusPendingText: {
    color: '#b45309',
    fontSize: 11,
    fontWeight: '700',
  },
  taskTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0f172a',
  },
  taskMeta: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 4,
  },
  taskDescription: {
    fontSize: 13,
    color: '#334155',
    marginTop: 8,
    lineHeight: 19,
  },
});
