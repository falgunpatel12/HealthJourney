import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { completeRoutineTask } from '../services/api';
import type { RoutineTaskItem } from '../types/api';

interface TaskCompletionScreenProps {
  task: RoutineTaskItem;
  token: string;
  onBack: () => void;
  onCompleted: () => Promise<void>;
}

export function TaskCompletionScreen({
  task,
  token,
  onBack,
  onCompleted,
}: TaskCompletionScreenProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [justCompleted, setJustCompleted] = useState(
    task.completions.some((c) => c.isCompleted),
  );

  const handleComplete = async () => {
    setError('');
    setSubmitting(true);

    try {
      await completeRoutineTask(task.id, token);
      setJustCompleted(true);
      await onCompleted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete this task.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Pressable onPress={onBack} style={styles.backButton}>
        <Text style={styles.backButtonText}>← Back to Today&apos;s Tasks</Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.eyebrow}>
          {task.timeOfDay} · DAY {task.dayNumber}
        </Text>
        <Text style={styles.title}>{task.title}</Text>
        <Text style={styles.meta}>
          {task.carePlan.brand.name} — {task.carePlan.title}
        </Text>

        <View style={styles.divider} />

        <Text style={styles.sectionLabel}>Instructions</Text>
        <Text style={styles.description}>
          {task.description ||
            'Follow your care plan instructions and tap below once finished.'}
        </Text>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {justCompleted ? (
          <View style={styles.completedBanner}>
            <Text style={styles.completedBannerText}>
              ✓ Completed for today
            </Text>
          </View>
        ) : (
          <Pressable
            style={[styles.completeButton, submitting && styles.buttonDisabled]}
            onPress={() => void handleComplete()}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.completeButtonText}>
                Tap to Complete Task
              </Text>
            )}
          </Pressable>
        )}
      </View>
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
  },
  backButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    marginBottom: 14,
  },
  backButtonText: {
    color: '#334155',
    fontWeight: '600',
    fontSize: 13,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563eb',
    letterSpacing: 1,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0f172a',
    marginTop: 6,
  },
  meta: {
    fontSize: 13,
    color: '#64748b',
    marginTop: 4,
  },
  divider: {
    height: 1,
    backgroundColor: '#e2e8f0',
    marginVertical: 16,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  description: {
    fontSize: 15,
    color: '#1e293b',
    lineHeight: 22,
    marginBottom: 20,
  },
  errorText: {
    color: '#dc2626',
    fontSize: 13,
    marginBottom: 12,
  },
  completeButton: {
    backgroundColor: '#16a34a',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  completeButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  completedBanner: {
    backgroundColor: '#dcfce7',
    borderColor: '#86efac',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  completedBannerText: {
    color: '#15803d',
    fontSize: 15,
    fontWeight: '700',
  },
});
