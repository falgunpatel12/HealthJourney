import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ApiError,
  createReminderSchedule,
  deleteReminderSchedule,
  getSuggestedReminderTimes,
  listReminderSchedules,
  pauseReminderSchedule,
  resumeReminderSchedule,
  updateReminderSchedule,
} from '../services/api';
import type {
  CarePlanActivityCategory,
  ReminderFrequency,
  ReminderScheduleItem,
  SuggestedReminderTimeItem,
} from '../types/api';

interface RemindersScreenProps {
  token: string;
  onLogout: () => void;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const CATEGORY_OPTIONS: Array<{
  value: CarePlanActivityCategory;
  label: string;
}> = [
  { value: 'GENERAL_WELLNESS', label: 'Wellness' },
  { value: 'HYDRATION', label: 'Hydration' },
  { value: 'MINDFULNESS', label: 'Mindfulness' },
  { value: 'FITNESS', label: 'Movement' },
  { value: 'SLEEP', label: 'Sleep' },
];

export function RemindersScreen({ token, onLogout }: RemindersScreenProps) {
  const [schedules, setSchedules] = useState<ReminderScheduleItem[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestedReminderTimeItem[]>(
    [],
  );
  const [timezoneLabel, setTimezoneLabel] = useState('Asia/Kolkata');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Create form state
  const [title, setTitle] = useState('');
  const [reminderTime, setReminderTime] = useState('08:30');
  const [category, setCategory] =
    useState<CarePlanActivityCategory>('GENERAL_WELLNESS');
  const [frequency, setFrequency] = useState<ReminderFrequency>('DAILY');
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 3, 5]);

  const loadReminders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [items, sugRes] = await Promise.all([
        listReminderSchedules(token),
        getSuggestedReminderTimes(token),
      ]);
      setSchedules(items);
      setSuggestions(sugRes.suggestions);
      setTimezoneLabel(sugRes.timezone);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load reminder schedules.',
      );
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    void loadReminders();
  }, [loadReminders]);

  const toggleDay = (dayIndex: number) => {
    setSelectedDays((prev) =>
      prev.includes(dayIndex)
        ? prev.filter((d) => d !== dayIndex)
        : [...prev, dayIndex].sort((a, b) => a - b),
    );
  };

  const handleCreate = async () => {
    if (busy) return;
    if (!title.trim()) {
      setError('Please enter a reminder title.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      await createReminderSchedule(token, {
        title: title.trim(),
        category,
        frequency,
        reminderTime: reminderTime.trim(),
        ...(frequency !== 'DAILY' ? { daysOfWeek: selectedDays } : {}),
      });
      setTitle('');
      setSuccessMsg('Reminder schedule saved.');
      await loadReminders();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Could not create reminder.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePause = async (item: ReminderScheduleItem) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      if (item.isPaused) {
        await resumeReminderSchedule(token, item.id);
        setSuccessMsg('Reminder resumed.');
      } else {
        await pauseReminderSchedule(token, item.id);
        setSuccessMsg('Reminder paused.');
      }
      await loadReminders();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Could not update reminder.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleShiftPlusOneHour = async (item: ReminderScheduleItem) => {
    if (busy) return;
    const [hh, mm] = item.reminderTime.split(':').map(Number);
    const nextHour = String((hh + 1) % 24).padStart(2, '0');
    const nextTime = `${nextHour}:${String(mm).padStart(2, '0')}`;
    setBusy(true);
    setError('');
    try {
      await updateReminderSchedule(token, item.id, { reminderTime: nextTime });
      setSuccessMsg(`Updated time to ${nextTime}.`);
      await loadReminders();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(err instanceof Error ? err.message : 'Could not edit reminder.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      await deleteReminderSchedule(token, id);
      setSuccessMsg('Reminder deleted.');
      await loadReminders();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Could not delete reminder.',
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading && schedules.length === 0) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#0f766e" />
        <Text style={styles.mutedText}>Loading reminder schedules...</Text>
      </View>
    );
  }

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
        <Text style={styles.cardTitle}>
          Suggested Times ({timezoneLabel})
        </Text>
        <Text style={styles.mutedLeft}>
          Suggested open slots outside your quiet hours and scheduled
          activities (tap to pre-fill):
        </Text>
        <View style={styles.chipRow}>
          {suggestions.length === 0 ? (
            <Text style={styles.mutedLeft}>No open suggestions right now.</Text>
          ) : (
            suggestions.map((sug) => (
              <Pressable
                key={sug.time}
                style={styles.suggestionChip}
                onPress={() => setReminderTime(sug.time)}
                accessibilityRole="button"
                accessibilityLabel={`Use suggested time ${sug.time}`}
              >
                <Text style={styles.suggestionText}>
                  {sug.time} • {sug.label}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>New Custom Reminder</Text>
        <TextInput
          style={styles.input}
          placeholder="Reminder title (e.g. Evening Water Break)"
          placeholderTextColor="#7a8c88"
          value={title}
          onChangeText={setTitle}
          maxLength={100}
        />
        <TextInput
          style={styles.input}
          placeholder="Time (HH:MM, e.g. 08:30)"
          placeholderTextColor="#7a8c88"
          value={reminderTime}
          onChangeText={setReminderTime}
          maxLength={5}
        />

        <View style={styles.chipRow}>
          {CATEGORY_OPTIONS.map((cat) => (
            <Pressable
              key={cat.value}
              style={[
                styles.chip,
                category === cat.value && styles.chipActive,
              ]}
              onPress={() => setCategory(cat.value)}
            >
              <Text
                style={[
                  styles.chipText,
                  category === cat.value && styles.chipTextActive,
                ]}
              >
                {cat.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.chipRow}>
          {(['DAILY', 'WEEKLY', 'CUSTOM_DAYS'] as const).map((freq) => (
            <Pressable
              key={freq}
              style={[styles.chip, frequency === freq && styles.chipActive]}
              onPress={() => setFrequency(freq)}
            >
              <Text
                style={[
                  styles.chipText,
                  frequency === freq && styles.chipTextActive,
                ]}
              >
                {freq.replace('_', ' ')}
              </Text>
            </Pressable>
          ))}
        </View>

        {frequency !== 'DAILY' ? (
          <View style={styles.chipRow}>
            {DAY_LABELS.map((label, idx) => {
              const selected = selectedDays.includes(idx);
              return (
                <Pressable
                  key={label}
                  style={[styles.chip, selected && styles.chipActive]}
                  onPress={() => toggleDay(idx)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selected && styles.chipTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <Pressable
          style={[styles.primaryBtn, busy && styles.disabled]}
          onPress={() => void handleCreate()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Save custom reminder schedule"
        >
          <Text style={styles.primaryBtnText}>
            {busy ? 'Saving...' : 'Add Reminder'}
          </Text>
        </Pressable>
      </View>

      {schedules.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.cardTitle}>No Custom Reminders</Text>
          <Text style={styles.mutedText}>
            Create your first custom wellness reminder above.
          </Text>
        </View>
      ) : (
        schedules.map((item) => (
          <View key={item.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text
                style={[
                  styles.statusBadge,
                  item.isPaused ? styles.badgePaused : styles.badgeActive,
                ]}
              >
                {item.isPaused ? 'PAUSED' : 'ACTIVE'}
              </Text>
            </View>
            <Text style={styles.mutedLeft}>
              {item.reminderTime} ({item.timezone}) • {item.frequency}
              {item.daysOfWeek.length > 0
                ? ` (${item.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ')})`
                : ''}
            </Text>
            <View style={styles.rowGap}>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => void handleTogglePause(item)}
                disabled={busy}
              >
                <Text style={styles.secondaryBtnText}>
                  {item.isPaused ? 'Resume' : 'Pause'}
                </Text>
              </Pressable>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => void handleShiftPlusOneHour(item)}
                disabled={busy}
              >
                <Text style={styles.secondaryBtnText}>+1 hr</Text>
              </Pressable>
              <Pressable
                style={styles.deleteBtn}
                onPress={() => void handleDelete(item.id)}
                disabled={busy}
              >
                <Text style={styles.deleteBtnText}>Delete</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { gap: 12, paddingBottom: 24 },
  centered: { padding: 24, alignItems: 'center', gap: 8 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8e5',
    gap: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#102a27' },
  mutedText: { fontSize: 13, color: '#5b706c', textAlign: 'center' },
  mutedLeft: { fontSize: 12, color: '#5b706c' },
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
  suggestionChip: {
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#99f6e4',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  suggestionText: { fontSize: 11, fontWeight: '700', color: '#0f766e' },
  primaryBtn: {
    backgroundColor: '#0f766e',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  secondaryBtnText: { color: '#334155', fontWeight: '700', fontSize: 12 },
  deleteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    alignItems: 'center',
  },
  deleteBtnText: { color: '#b91c1c', fontWeight: '700', fontSize: 12 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowGap: { flexDirection: 'row', gap: 8 },
  statusBadge: {
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeActive: { backgroundColor: '#d1fae5', color: '#065f46' },
  badgePaused: { backgroundColor: '#f1f5f9', color: '#475569' },
  emptyBox: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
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
