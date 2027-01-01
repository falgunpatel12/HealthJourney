import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  acceptCarePlanAdjustment,
  analyzeCarePlanAdjustments,
  ApiError,
  completeCarePlanActivity,
  generateCarePlan,
  generateCarePlanRecommendations,
  getCarePlanProgress,
  getCarePlanSchedule,
  getTodayCarePlanActivities,
  listCarePlanAdjustments,
  listCarePlanRecommendations,
  listCarePlans,
  rejectCarePlanAdjustment,
  rescheduleCarePlanActivity,
  skipCarePlanActivity,
  submitCarePlanActivityFeedback,
} from '../services/api';
import type {
  CarePlanActivityItem,
  CarePlanAdjustmentItem,
  CarePlanFeedbackType,
  CarePlanItem,
  CarePlanProgressResponse,
  CarePlanRecommendationItem,
  CarePlanScheduleResponse,
} from '../types/api';
import { NotificationPreferencesScreen } from './NotificationPreferencesScreen';
import { RemindersScreen } from './RemindersScreen';

interface DailyCarePlanScreenProps {
  token: string;
  onLogout: () => void;
  initialViewMode?: ViewMode;
  onOpenNotifications?: () => void;
  unreadNotificationsCount?: number;
}

type ViewMode =
  | 'today'
  | 'schedule'
  | 'progress'
  | 'adapt'
  | 'recs'
  | 'reminders'
  | 'prefs';

const FEEDBACK_OPTIONS: Array<{ type: CarePlanFeedbackType; label: string }> = [
  { type: 'HELPFUL', label: 'Helpful' },
  { type: 'TOO_EASY', label: 'Too Easy' },
  { type: 'TOO_DIFFICULT', label: 'Too Difficult' },
  { type: 'NOT_RELEVANT', label: 'Not Relevant' },
];

function formatCategoryLabel(category: string): string {
  return category
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function addOneDayIso(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + 1, 0, 0, 0));
  return utc.toISOString();
}

export function DailyCarePlanScreen({
  token,
  onLogout,
  initialViewMode = 'today',
  onOpenNotifications,
  unreadNotificationsCount = 0,
}: DailyCarePlanScreenProps) {
  const [plans, setPlans] = useState<CarePlanItem[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [todayDate, setTodayDate] = useState<string>('');
  const [todayActivities, setTodayActivities] = useState<CarePlanActivityItem[]>(
    [],
  );
  const [schedule, setSchedule] = useState<CarePlanScheduleResponse | null>(
    null,
  );
  const [progress, setProgress] = useState<CarePlanProgressResponse | null>(
    null,
  );
  const [adjustments, setAdjustments] = useState<CarePlanAdjustmentItem[]>([]);
  const [recommendations, setRecommendations] = useState<
    CarePlanRecommendationItem[]
  >([]);
  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [safetyAlertMsg, setSafetyAlertMsg] = useState('');
  const [busyActivityId, setBusyActivityId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [noteByActivity, setNoteByActivity] = useState<Record<string, string>>(
    {},
  );

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);

  const selectedPlan = useMemo(
    () =>
      plans.find((plan) => plan.id === selectedPlanId) ??
      plans.find((plan) => plan.status === 'ACTIVE') ??
      plans[0] ??
      null,
    [plans, selectedPlanId],
  );

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      setActionError('');

      try {
        const [fetchedPlans, recsRes] = await Promise.all([
          listCarePlans(token),
          listCarePlanRecommendations(token).catch(() => ({
            recommendations: [] as CarePlanRecommendationItem[],
          })),
        ]);
        setPlans(fetchedPlans);
        setRecommendations(recsRes.recommendations ?? []);

        const activeOrFirst =
          fetchedPlans.find((plan) => plan.id === selectedPlanId) ??
          fetchedPlans.find((plan) => plan.status === 'ACTIVE') ??
          fetchedPlans[0] ??
          null;

        if (!activeOrFirst) {
          setSelectedPlanId(null);
          setTodayActivities([]);
          setSchedule(null);
          setProgress(null);
          setAdjustments([]);
          return;
        }

        setSelectedPlanId(activeOrFirst.id);

        const [todayRes, scheduleRes, progressRes, adjustmentsRes] =
          await Promise.all([
            getTodayCarePlanActivities(token, activeOrFirst.id),
            getCarePlanSchedule(token, activeOrFirst.id),
            getCarePlanProgress(token, activeOrFirst.id),
            listCarePlanAdjustments(token, activeOrFirst.id),
          ]);

        setTodayDate(todayRes.date);
        setTodayActivities(todayRes.activities);
        setSchedule(scheduleRes);
        setProgress(progressRes);
        setAdjustments(adjustmentsRes);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load daily care plan.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, selectedPlanId, onLogout],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const handleGeneratePlan = useCallback(async () => {
    if (busyAction) return;
    setBusyAction(true);
    setActionError('');
    try {
      await generateCarePlan(token, {
        goal: 'Build consistent daily sleep, stress, and wellness habits',
        durationDays: 14,
      });
      await loadData(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setActionError(
        err instanceof Error ? err.message : 'Unable to generate care plan.',
      );
    } finally {
      setBusyAction(false);
    }
  }, [busyAction, token, loadData, onLogout]);

  const handleComplete = useCallback(
    async (activity: CarePlanActivityItem) => {
      if (busyActivityId) return;
      setBusyActivityId(activity.id);
      setActionError('');
      try {
        const note = noteByActivity[activity.id];
        await completeCarePlanActivity(token, activity.id, note);
        await loadData(true);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setActionError(
          err instanceof Error ? err.message : 'Could not complete activity.',
        );
      } finally {
        setBusyActivityId(null);
      }
    },
    [busyActivityId, noteByActivity, token, loadData, onLogout],
  );

  const handleSkip = useCallback(
    async (activity: CarePlanActivityItem) => {
      if (busyActivityId) return;
      setBusyActivityId(activity.id);
      setActionError('');
      try {
        const note = noteByActivity[activity.id];
        await skipCarePlanActivity(token, activity.id, note);
        await loadData(true);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setActionError(
          err instanceof Error ? err.message : 'Could not skip activity.',
        );
      } finally {
        setBusyActivityId(null);
      }
    },
    [busyActivityId, noteByActivity, token, loadData, onLogout],
  );

  const handleRescheduleNextDay = useCallback(
    async (activity: CarePlanActivityItem) => {
      if (busyActivityId) return;
      const baseKey =
        activity.scheduledDateKey ?? activity.scheduledDate.slice(0, 10);
      setBusyActivityId(activity.id);
      setActionError('');
      try {
        await rescheduleCarePlanActivity(token, activity.id, {
          scheduledDate: addOneDayIso(baseKey),
          scheduledTime: activity.scheduledTime ?? undefined,
          feedback:
            noteByActivity[activity.id]?.trim() || 'Rescheduled +1 day',
        });
        await loadData(true);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setActionError(
          err instanceof Error
            ? err.message
            : 'Could not reschedule activity.',
        );
      } finally {
        setBusyActivityId(null);
      }
    },
    [busyActivityId, noteByActivity, token, loadData, onLogout],
  );

  const handleFeedback = useCallback(
    async (
      activity: CarePlanActivityItem,
      feedbackType: CarePlanFeedbackType,
    ) => {
      if (busyActivityId) return;
      setBusyActivityId(activity.id);
      setActionError('');
      setSafetyAlertMsg('');
      try {
        const res = await submitCarePlanActivityFeedback(
          token,
          activity.id,
          feedbackType,
          noteByActivity[activity.id],
        );
        if (res.safetyAlert?.triggered && res.safetyAlert.message) {
          setSafetyAlertMsg(res.safetyAlert.message);
        }
        await loadData(true);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setActionError(
          err instanceof Error ? err.message : 'Could not save feedback.',
        );
      } finally {
        setBusyActivityId(null);
      }
    },
    [busyActivityId, noteByActivity, token, loadData, onLogout],
  );

  const handleAnalyzeAdjustments = useCallback(async () => {
    if (!selectedPlan || busyAction) return;
    setBusyAction(true);
    setActionError('');
    setSafetyAlertMsg('');
    try {
      const res = await analyzeCarePlanAdjustments(token, selectedPlan.id);
      if (res.safetyAlert?.triggered && res.safetyAlert.message) {
        setSafetyAlertMsg(res.safetyAlert.message);
      }
      await loadData(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not analyze care plan adjustments.',
      );
    } finally {
      setBusyAction(false);
    }
  }, [selectedPlan, busyAction, token, loadData, onLogout]);

  const handleDecision = useCallback(
    async (adjustmentId: string, accept: boolean) => {
      if (busyAction) return;
      setBusyAction(true);
      setActionError('');
      try {
        if (accept) {
          await acceptCarePlanAdjustment(token, adjustmentId);
        } else {
          await rejectCarePlanAdjustment(token, adjustmentId);
        }
        await loadData(true);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setActionError(
          err instanceof Error
            ? err.message
            : 'Could not record adjustment decision.',
        );
      } finally {
        setBusyAction(false);
      }
    },
    [busyAction, token, loadData, onLogout],
  );

  const handleRefreshRecommendations = useCallback(async () => {
    if (busyAction) return;
    setBusyAction(true);
    setActionError('');
    try {
      await generateCarePlanRecommendations(token, {
        goals: [selectedPlan?.goal || 'Improve sleep, stress, and consistency'],
      });
      await loadData(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not refresh recommendations.',
      );
    } finally {
      setBusyAction(false);
    }
  }, [busyAction, token, selectedPlan, loadData, onLogout]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0f766e" />
        <Text style={styles.mutedText}>Loading your daily care plan...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable
          style={styles.retryButton}
          onPress={() => void loadData(false)}
          accessibilityRole="button"
          accessibilityLabel="Retry loading daily care plan"
        >
          <Text style={styles.retryButtonText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (!selectedPlan) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyTitle}>No Care Plan Yet</Text>
        <Text style={styles.mutedText}>
          Generate a personalized AI wellness care plan based on your
          assessment and goals.
        </Text>
        {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}
        <Pressable
          style={[styles.retryButton, busyAction && styles.btnDisabled]}
          onPress={() => void handleGeneratePlan()}
          disabled={busyAction}
          accessibilityRole="button"
          accessibilityLabel="Generate personalized AI care plan"
        >
          <Text style={styles.retryButtonText}>
            {busyAction ? 'Generating...' : 'Generate AI Care Plan'}
          </Text>
        </Pressable>
      </View>
    );
  }

  const renderActivityCard = (activity: CarePlanActivityItem) => {
    const isPending = activity.status === 'PENDING';
    const isBusy = busyActivityId === activity.id;
    const statusStyle =
      activity.status === 'COMPLETED'
        ? styles.badgeCompleted
        : activity.status === 'SKIPPED'
          ? styles.badgeSkipped
          : styles.badgePending;

    return (
      <View key={activity.id} style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.categoryBadge}>
            {formatCategoryLabel(activity.category)}
          </Text>
          <Text style={[styles.statusBadge, statusStyle]}>
            {activity.status}
          </Text>
        </View>

        <Text style={styles.cardTitle}>{activity.title}</Text>
        {activity.description ? (
          <Text style={styles.cardDesc}>{activity.description}</Text>
        ) : null}

        <View style={styles.metaRow}>
          <Text style={styles.metaText}>
            {activity.scheduledTime
              ? `Time: ${activity.scheduledTime}`
              : 'Flexible time'}
          </Text>
          <Text style={styles.metaText}>
            {activity.estimatedDuration} min
          </Text>
        </View>

        {activity.feedback ? (
          <Text style={styles.feedbackPreview}>Note: {activity.feedback}</Text>
        ) : null}

        <TextInput
          style={styles.noteInput}
          placeholder="Optional note or feedback..."
          placeholderTextColor="#7a8c88"
          value={noteByActivity[activity.id] ?? ''}
          onChangeText={(text) =>
            setNoteByActivity((prev) => ({
              ...prev,
              [activity.id]: text,
            }))
          }
          maxLength={300}
          editable={!isBusy}
          accessibilityLabel={`Note for ${activity.title}`}
        />

        {isPending ? (
          <View style={styles.actionRow}>
            <Pressable
              style={[styles.btnComplete, isBusy && styles.btnDisabled]}
              onPress={() => void handleComplete(activity)}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel={`Complete ${activity.title}`}
            >
              <Text style={styles.btnCompleteText}>Complete</Text>
            </Pressable>
            <Pressable
              style={[styles.btnSkip, isBusy && styles.btnDisabled]}
              onPress={() => void handleSkip(activity)}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel={`Skip ${activity.title}`}
            >
              <Text style={styles.btnSkipText}>Skip</Text>
            </Pressable>
            <Pressable
              style={[styles.btnReschedule, isBusy && styles.btnDisabled]}
              onPress={() => void handleRescheduleNextDay(activity)}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel={`Move ${activity.title} to tomorrow`}
            >
              <Text style={styles.btnRescheduleText}>+1 Day</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.feedbackRow}>
          {FEEDBACK_OPTIONS.map((opt) => (
            <Pressable
              key={opt.type}
              style={[styles.feedbackChip, isBusy && styles.btnDisabled]}
              onPress={() => void handleFeedback(activity, opt.type)}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel={`Mark ${activity.title} as ${opt.label}`}
            >
              <Text style={styles.feedbackChipText}>{opt.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadData(true)}
        />
      }
    >
      <View style={styles.planBanner}>
        <View style={styles.planBannerHeader}>
          <Text style={styles.planTitle}>{selectedPlan.title}</Text>
          {onOpenNotifications ? (
            <Pressable
              style={styles.planInboxButton}
              onPress={onOpenNotifications}
              accessibilityRole="button"
              accessibilityLabel="Open Notification Centre"
            >
              <Text style={styles.planInboxButtonText}>
                {unreadNotificationsCount > 0
                  ? `Inbox (${unreadNotificationsCount})`
                  : 'Inbox'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {selectedPlan.goal ? (
          <Text style={styles.planGoal}>{selectedPlan.goal}</Text>
        ) : null}
        {schedule ? (
          <Text style={styles.planSummary}>
            {schedule.summary.completed}/{schedule.summary.total} completed •{' '}
            {schedule.summary.pending} pending • {schedule.summary.skipped}{' '}
            skipped
          </Text>
        ) : null}
      </View>

      <View style={styles.toggleRow}>
        {(
          [
            { id: 'today', label: 'Today' },
            { id: 'schedule', label: 'Schedule' },
            { id: 'progress', label: 'Progress' },
            { id: 'adapt', label: 'Adapt' },
            { id: 'recs', label: 'Recs' },
            { id: 'reminders', label: 'Remind' },
            { id: 'prefs', label: 'Prefs' },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.id}
            style={[
              styles.toggleButton,
              viewMode === item.id && styles.toggleButtonActive,
            ]}
            onPress={() => setViewMode(item.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: viewMode === item.id }}
          >
            <Text
              style={[
                styles.toggleText,
                viewMode === item.id && styles.toggleTextActive,
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {safetyAlertMsg ? (
        <View style={styles.safetyBanner} accessibilityRole="alert">
          <Text style={styles.safetyBannerTitle}>Important Safety Guidance</Text>
          <Text style={styles.safetyBannerText}>{safetyAlertMsg}</Text>
        </View>
      ) : null}

      {actionError ? <Text style={styles.errorBanner}>{actionError}</Text> : null}

      {viewMode === 'prefs' ? (
        <NotificationPreferencesScreen token={token} onLogout={onLogout} />
      ) : viewMode === 'reminders' ? (
        <RemindersScreen token={token} onLogout={onLogout} />
      ) : viewMode === 'progress' ? (
        progress ? (
          <View style={styles.dayGroup}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Adherence & Streaks</Text>
              <View style={styles.metaRow}>
                <Text style={styles.metaText}>
                  Current Streak: {progress.streaks.currentStreak}d
                </Text>
                <Text style={styles.metaText}>
                  Best Streak: {progress.streaks.bestStreak}d
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaText}>
                  Today: {progress.daily.completionRate}% (
                  {progress.daily.completed}/{progress.daily.total})
                </Text>
                <Text style={styles.metaText}>
                  7-Day: {progress.weekly.completionRate}% (
                  {progress.weekly.completed}/{progress.weekly.total})
                </Text>
              </View>
              <Text style={styles.metaText}>
                30-Day: {progress.monthly.completionRate}% (
                {progress.monthly.completed}/{progress.monthly.total})
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Category Breakdown</Text>
              {progress.byCategory.length === 0 ? (
                <Text style={styles.mutedText}>
                  No category activity data yet.
                </Text>
              ) : (
                progress.byCategory.map((cat) => (
                  <View key={cat.category} style={styles.metaRow}>
                    <Text style={styles.metaText}>
                      {formatCategoryLabel(cat.category)}
                    </Text>
                    <Text style={styles.metaText}>
                      {cat.completed}/{cat.total} ({cat.completionRate}%)
                    </Text>
                  </View>
                ))
              )}
            </View>
          </View>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.mutedText}>Progress data unavailable.</Text>
          </View>
        )
      ) : viewMode === 'adapt' ? (
        <View style={styles.dayGroup}>
          <Pressable
            style={[styles.btnComplete, busyAction && styles.btnDisabled]}
            onPress={() => void handleAnalyzeAdjustments()}
            disabled={busyAction}
            accessibilityRole="button"
            accessibilityLabel="Analyze feedback and suggest plan adjustments"
          >
            <Text style={styles.btnCompleteText}>
              {busyAction
                ? 'Analyzing...'
                : 'Analyze Feedback & Suggest Adjustments'}
            </Text>
          </Pressable>

          {adjustments.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No Adjustments Suggested</Text>
              <Text style={styles.mutedText}>
                Mark activities with feedback (Too Easy, Too Difficult, Not
                Relevant) and tap Analyze to get tailored pacing suggestions.
              </Text>
            </View>
          ) : (
            adjustments.map((adj) => (
              <View key={adj.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.categoryBadge}>{adj.triggerPattern}</Text>
                  <Text
                    style={[
                      styles.statusBadge,
                      adj.status === 'ACCEPTED'
                        ? styles.badgeCompleted
                        : adj.status === 'REJECTED'
                          ? styles.badgeSkipped
                          : styles.badgePending,
                    ]}
                  >
                    {adj.status}
                  </Text>
                </View>
                <Text style={styles.cardTitle}>{adj.title}</Text>
                <Text style={styles.cardDesc}>{adj.rationale}</Text>
                {adj.status === 'PENDING' ? (
                  <View style={styles.actionRow}>
                    <Pressable
                      style={[
                        styles.btnComplete,
                        busyAction && styles.btnDisabled,
                      ]}
                      onPress={() => void handleDecision(adj.id, true)}
                      disabled={busyAction}
                      accessibilityRole="button"
                      accessibilityLabel={`Accept adjustment ${adj.title}`}
                    >
                      <Text style={styles.btnCompleteText}>Accept</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.btnSkip, busyAction && styles.btnDisabled]}
                      onPress={() => void handleDecision(adj.id, false)}
                      disabled={busyAction}
                      accessibilityRole="button"
                      accessibilityLabel={`Reject adjustment ${adj.title}`}
                    >
                      <Text style={styles.btnSkipText}>Reject</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))
          )}
        </View>
      ) : viewMode === 'recs' ? (
        <View style={styles.dayGroup}>
          <Pressable
            style={[styles.btnComplete, busyAction && styles.btnDisabled]}
            onPress={() => void handleRefreshRecommendations()}
            disabled={busyAction}
            accessibilityRole="button"
            accessibilityLabel="Refresh personalized wellness recommendations"
          >
            <Text style={styles.btnCompleteText}>
              {busyAction
                ? 'Updating...'
                : 'Generate Personalized Recommendations'}
            </Text>
          </Pressable>

          {recommendations.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No Recommendations Yet</Text>
              <Text style={styles.mutedText}>
                Tap Generate above to view assessment-informed wellness guidance.
              </Text>
            </View>
          ) : (
            recommendations.map((rec) => (
              <View key={rec.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.categoryBadge}>
                    {formatCategoryLabel(rec.category)}
                  </Text>
                  {rec.suggestedDuration ? (
                    <Text style={styles.metaText}>{rec.suggestedDuration}</Text>
                  ) : null}
                </View>
                <Text style={styles.cardTitle}>{rec.title}</Text>
                <Text style={styles.cardDesc}>{rec.description}</Text>
                <Text style={styles.feedbackPreview}>Why: {rec.reason}</Text>
              </View>
            ))
          )}
        </View>
      ) : viewMode === 'today' ? (
        todayActivities.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              Nothing Scheduled Today ({todayDate || 'IST'})
            </Text>
            <Text style={styles.mutedText}>
              Check the Schedule tab to view upcoming activities.
            </Text>
          </View>
        ) : (
          todayActivities.map(renderActivityCard)
        )
      ) : !schedule || schedule.days.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No Activities Scheduled</Text>
          <Text style={styles.mutedText}>
            Activities added to this care plan will appear here chronologically.
          </Text>
        </View>
      ) : (
        schedule.days.map((day) => (
          <View key={day.date} style={styles.dayGroup}>
            <Text style={styles.dayHeader}>{day.date}</Text>
            {day.activities.map(renderActivityCard)}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  content: { padding: 16, gap: 12, paddingBottom: 28 },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#f4f7f6',
    gap: 10,
  },
  planBanner: {
    backgroundColor: '#0f766e',
    borderRadius: 14,
    padding: 16,
    gap: 4,
  },
  planBannerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  planInboxButton: {
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  planInboxButtonText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0f766e',
  },
  planTitle: { fontSize: 18, fontWeight: '800', color: '#ffffff', flex: 1 },
  planGoal: { fontSize: 13, color: '#d1fae5' },
  planSummary: {
    fontSize: 12,
    color: '#ecfdf5',
    marginTop: 4,
    fontWeight: '600',
  },
  toggleRow: { flexDirection: 'row', gap: 6 },
  toggleButton: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#e2e8e5',
    alignItems: 'center',
  },
  toggleButtonActive: { backgroundColor: '#102a27' },
  toggleText: { fontSize: 12, fontWeight: '700', color: '#334e49' },
  toggleTextActive: { color: '#ffffff' },
  dayGroup: { gap: 8 },
  dayHeader: {
    fontSize: 14,
    fontWeight: '800',
    color: '#102a27',
    marginTop: 4,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0f766e',
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadge: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgePending: { backgroundColor: '#fef3c7', color: '#92400e' },
  badgeCompleted: { backgroundColor: '#d1fae5', color: '#065f46' },
  badgeSkipped: { backgroundColor: '#f1f5f9', color: '#475569' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#102a27' },
  cardDesc: { fontSize: 13, color: '#475569', lineHeight: 18 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  metaText: { fontSize: 12, color: '#5b706c', fontWeight: '600' },
  feedbackPreview: {
    fontSize: 12,
    color: '#334155',
    fontStyle: 'italic',
  },
  noteInput: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#102a27',
    backgroundColor: '#f8fafc',
  },
  actionRow: { flexDirection: 'row', gap: 8 },
  feedbackRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  feedbackChip: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  feedbackChipText: { fontSize: 11, fontWeight: '600', color: '#334155' },
  btnComplete: {
    flex: 1,
    backgroundColor: '#0f766e',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnCompleteText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  btnSkip: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  btnSkipText: { color: '#334155', fontWeight: '700', fontSize: 13 },
  btnReschedule: {
    paddingHorizontal: 12,
    backgroundColor: '#ecfdf5',
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#99f6e4',
  },
  btnRescheduleText: { color: '#0f766e', fontWeight: '700', fontSize: 13 },
  btnDisabled: { opacity: 0.5 },
  safetyBanner: {
    backgroundColor: '#fef2f2',
    borderColor: '#ef4444',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  safetyBannerTitle: { fontSize: 13, fontWeight: '800', color: '#991b1b' },
  safetyBannerText: { fontSize: 12, color: '#7f1d1d', lineHeight: 17 },
  emptyBox: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#102a27' },
  mutedText: { fontSize: 13, color: '#5b706c', textAlign: 'center' },
  errorText: { fontSize: 14, color: '#b91c1c', textAlign: 'center' },
  errorBanner: {
    backgroundColor: '#fee2e2',
    color: '#991b1b',
    padding: 10,
    borderRadius: 8,
    fontSize: 13,
  },
  retryButton: {
    backgroundColor: '#0f766e',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryButtonText: { color: '#ffffff', fontWeight: '700' },
});
