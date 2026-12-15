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
import { getTodayAdherence, getWeeklyAdherence } from '../services/api';
import type {
  AdherenceSummary,
  WeeklyAdherenceResponse,
} from '../types/api';

interface WeeklyProgressScreenProps {
  token: string;
  onLogout: () => void;
}

export function WeeklyProgressScreen({
  token,
  onLogout,
}: WeeklyProgressScreenProps) {
  const [todaySummary, setTodaySummary] = useState<AdherenceSummary | null>(
    null,
  );
  const [weekly, setWeekly] = useState<WeeklyAdherenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadProgress = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      try {
        const [todayRes, weeklyRes] = await Promise.all([
          getTodayAdherence(token),
          getWeeklyAdherence(token),
        ]);
        setTodaySummary(todayRes);
        setWeekly(weeklyRes);
        setError('');
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load weekly progress.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.mutedText}>Loading weekly adherence...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadProgress(true)}
        />
      }
    >
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <View style={styles.metricsRow}>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Today</Text>
          <Text style={styles.metricValue}>
            {todaySummary?.adherenceRate ?? 0}%
          </Text>
          <Text style={styles.metricSub}>
            {todaySummary?.completedTasks ?? 0}/{todaySummary?.totalTasks ?? 0}{' '}
            tasks
          </Text>
        </View>

        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Last 7 Days</Text>
          <Text style={styles.metricValue}>{weekly?.adherenceRate ?? 0}%</Text>
          <Text style={styles.metricSub}>
            {weekly?.completedTasks ?? 0}/{weekly?.totalTasks ?? 0} tasks
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>7-Day Adherence Breakdown</Text>
        {weekly ? (
          <>
            <Text style={styles.cardSub}>
              {weekly.startDate} to {weekly.endDate}
            </Text>
            {weekly.dailyProgress.map((day) => (
              <View key={day.date} style={styles.dayRow}>
                <Text style={styles.dayDate}>{day.date.slice(5)}</Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      { width: `${day.adherenceRate}%` },
                    ]}
                  />
                </View>
                <Text style={styles.dayPercent}>
                  {day.totalTasks === 0
                    ? '—'
                    : `${day.completedTasks}/${day.totalTasks}`}
                </Text>
              </View>
            ))}
          </>
        ) : (
          <Text style={styles.mutedText}>No weekly data available.</Text>
        )}
      </View>

      <Pressable style={styles.logoutButton} onPress={onLogout}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </Pressable>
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
  },
  errorText: {
    color: '#dc2626',
    marginBottom: 12,
    fontSize: 13,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  metricCard: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748b',
  },
  metricValue: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0f172a',
    marginTop: 6,
  },
  metricSub: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 4,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0f172a',
  },
  cardSub: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 4,
    marginBottom: 14,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  dayDate: {
    width: 44,
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  barTrack: {
    flex: 1,
    height: 10,
    backgroundColor: '#e2e8f0',
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: '#2563eb',
    borderRadius: 999,
  },
  dayPercent: {
    width: 40,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  logoutButton: {
    marginTop: 20,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutText: {
    color: '#dc2626',
    fontWeight: '700',
    fontSize: 14,
  },
});
