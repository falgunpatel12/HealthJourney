import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ApiError,
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../services/api';
import type { NotificationPreferencesItem } from '../types/api';

interface NotificationPreferencesScreenProps {
  token: string;
  onLogout: () => void;
}

const TIMEZONE_PRESETS = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'Europe/London',
  'Asia/Singapore',
] as const;

export function NotificationPreferencesScreen({
  token,
  onLogout,
}: NotificationPreferencesScreenProps) {
  const [prefs, setPrefs] = useState<NotificationPreferencesItem | null>(null);
  const [quietEnabled, setQuietEnabled] = useState(false);
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('07:00');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadPrefs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getNotificationPreferences(token);
      setPrefs(data);
      const hasQuiet = Boolean(data.quietHoursStart && data.quietHoursEnd);
      setQuietEnabled(hasQuiet);
      setQuietStart(data.quietHoursStart || '22:00');
      setQuietEnd(data.quietHoursEnd || '07:00');
      setTimezone(data.timezone || 'Asia/Kolkata');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load notification preferences.',
      );
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    void loadPrefs();
  }, [loadPrefs]);

  const handleSave = async () => {
    if (!prefs || saving) return;
    setSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      const updated = await updateNotificationPreferences(token, {
        pushEnabled: prefs.pushEnabled,
        inAppEnabled: prefs.inAppEnabled,
        activityReminders: prefs.activityReminders,
        adaptiveSuggestions: prefs.adaptiveSuggestions,
        streakMilestones: prefs.streakMilestones,
        weeklySummaries: prefs.weeklySummaries,
        coachFollowups: prefs.coachFollowups,
        quietHoursStart: quietEnabled ? quietStart.trim() : null,
        quietHoursEnd: quietEnabled ? quietEnd.trim() : null,
        timezone: timezone.trim(),
      });
      setPrefs(updated);
      setSuccessMsg('Notification preferences saved.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Could not save preferences.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading && !prefs) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0f766e" />
        <Text style={styles.mutedText}>Loading notification preferences...</Text>
      </View>
    );
  }

  if (!prefs) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>
          {error || 'Preferences unavailable.'}
        </Text>
        <Pressable
          style={styles.primaryBtn}
          onPress={() => void loadPrefs()}
          accessibilityRole="button"
        >
          <Text style={styles.primaryBtnText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const renderToggleRow = (
    label: string,
    description: string,
    value: boolean,
    onChange: (next: boolean) => void,
  ) => (
    <View style={styles.toggleRow}>
      <View style={styles.toggleCopy}>
        <Text style={styles.rowTitle}>{label}</Text>
        <Text style={styles.rowDesc}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: '#cbd5e1', true: '#0f766e' }}
        accessibilityLabel={label}
      />
    </View>
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      {error ? <Text style={styles.errorBanner}>{error}</Text> : null}
      {successMsg ? (
        <Text style={styles.successBanner}>{successMsg}</Text>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Delivery Channels</Text>
        {renderToggleRow(
          'Push Notifications',
          'Master toggle for mobile push alerts. Disabling preserves your in-app history.',
          prefs.pushEnabled,
          (val) => setPrefs((p) => (p ? { ...p, pushEnabled: val } : p)),
        )}
        {renderToggleRow(
          'In-App Notification Centre',
          'Keep notifications visible inside your HealthJourney inbox.',
          prefs.inAppEnabled,
          (val) => setPrefs((p) => (p ? { ...p, inAppEnabled: val } : p)),
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Reminder Categories</Text>
        {renderToggleRow(
          'Activity, Missed & Custom Reminders',
          'Upcoming care-plan tasks, gentle missed check-ins, and custom schedules.',
          prefs.activityReminders,
          (val) => setPrefs((p) => (p ? { ...p, activityReminders: val } : p)),
        )}
        {renderToggleRow(
          'Streak Milestones',
          'Celebrate 3, 7, 14, and 30-day care-plan consistency milestones.',
          prefs.streakMilestones,
          (val) => setPrefs((p) => (p ? { ...p, streakMilestones: val } : p)),
        )}
        {renderToggleRow(
          'Adaptive Plan Suggestions',
          'Notifies you when feedback patterns suggest adjusting your plan.',
          prefs.adaptiveSuggestions,
          (val) =>
            setPrefs((p) => (p ? { ...p, adaptiveSuggestions: val } : p)),
        )}
        {renderToggleRow(
          'Weekly Progress Summaries',
          'Weekly 7-day adherence highlights.',
          prefs.weeklySummaries,
          (val) => setPrefs((p) => (p ? { ...p, weeklySummaries: val } : p)),
        )}
        {renderToggleRow(
          'AI Care Coach Follow-ups',
          'Optional follow-up nudges from Care Coach.',
          prefs.coachFollowups,
          (val) => setPrefs((p) => (p ? { ...p, coachFollowups: val } : p)),
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Quiet Hours & Timezone</Text>
        <Text style={styles.rowDesc}>
          Push notifications during quiet hours are deferred until quiet hours
          end. Device OS notification permissions are managed separately in your
          phone settings.
        </Text>
        {renderToggleRow(
          'Enable Quiet Hours',
          'Pause push alerts overnight or during focus windows.',
          quietEnabled,
          setQuietEnabled,
        )}

        {quietEnabled ? (
          <View style={styles.timeRow}>
            <View style={styles.timeCol}>
              <Text style={styles.inputLabel}>Start (HH:MM)</Text>
              <TextInput
                style={styles.input}
                value={quietStart}
                onChangeText={setQuietStart}
                placeholder="22:00"
                maxLength={5}
              />
            </View>
            <View style={styles.timeCol}>
              <Text style={styles.inputLabel}>End (HH:MM)</Text>
              <TextInput
                style={styles.input}
                value={quietEnd}
                onChangeText={setQuietEnd}
                placeholder="07:00"
                maxLength={5}
              />
            </View>
          </View>
        ) : null}

        <Text style={styles.inputLabel}>Timezone (IANA)</Text>
        <TextInput
          style={styles.input}
          value={timezone}
          onChangeText={setTimezone}
          placeholder="Asia/Kolkata"
          maxLength={64}
        />
        <View style={styles.chipRow}>
          {TIMEZONE_PRESETS.map((tz) => (
            <Pressable
              key={tz}
              style={[styles.chip, timezone === tz && styles.chipActive]}
              onPress={() => setTimezone(tz)}
            >
              <Text
                style={[
                  styles.chipText,
                  timezone === tz && styles.chipTextActive,
                ]}
              >
                {tz}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Pressable
        style={[styles.primaryBtn, saving && styles.disabled]}
        onPress={() => void handleSave()}
        disabled={saving}
        accessibilityRole="button"
        accessibilityLabel="Save notification preferences"
      >
        <Text style={styles.primaryBtnText}>
          {saving ? 'Saving...' : 'Save Preferences'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { gap: 12, paddingBottom: 24 },
  centered: { padding: 24, alignItems: 'center', gap: 10 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    gap: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#102a27' },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  toggleCopy: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 13, fontWeight: '700', color: '#102a27' },
  rowDesc: { fontSize: 12, color: '#5b706c', lineHeight: 16 },
  timeRow: { flexDirection: 'row', gap: 10 },
  timeCol: { flex: 1, gap: 4 },
  inputLabel: { fontSize: 12, fontWeight: '600', color: '#334155' },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#102a27',
    backgroundColor: '#f8fafc',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#f8fafc',
  },
  chipActive: { backgroundColor: '#0f766e', borderColor: '#0f766e' },
  chipText: { fontSize: 11, fontWeight: '600', color: '#334155' },
  chipTextActive: { color: '#ffffff' },
  primaryBtn: {
    backgroundColor: '#0f766e',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  mutedText: { fontSize: 13, color: '#5b706c' },
  errorText: { fontSize: 13, color: '#b91c1c', textAlign: 'center' },
  errorBanner: {
    backgroundColor: '#fee2e2',
    color: '#991b1b',
    padding: 10,
    borderRadius: 8,
    fontSize: 13,
  },
  successBanner: {
    backgroundColor: '#d1fae5',
    color: '#065f46',
    padding: 10,
    borderRadius: 8,
    fontSize: 13,
  },
  disabled: { opacity: 0.5 },
});
