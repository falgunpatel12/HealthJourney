import assert from 'node:assert/strict';
import test from 'node:test';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function buildPreferencesPayload(state) {
  return {
    pushEnabled: Boolean(state.pushEnabled),
    inAppEnabled: Boolean(state.inAppEnabled),
    activityReminders: Boolean(state.activityReminders),
    adaptiveSuggestions: Boolean(state.adaptiveSuggestions),
    streakMilestones: Boolean(state.streakMilestones),
    weeklySummaries: Boolean(state.weeklySummaries),
    coachFollowups: Boolean(state.coachFollowups),
    quietHoursStart: state.quietEnabled ? state.quietStart.trim() : null,
    quietHoursEnd: state.quietEnabled ? state.quietEnd.trim() : null,
    timezone: state.timezone.trim(),
  };
}

function validateQuietHours(quietEnabled, start, end) {
  if (!quietEnabled) return true;
  return TIME_PATTERN.test(start.trim()) && TIME_PATTERN.test(end.trim());
}

test('NotificationPreferencesScreen payload builder', async (t) => {
  await t.test('clears quietHoursStart and quietHoursEnd to null when quiet hours disabled', () => {
    const payload = buildPreferencesPayload({
      pushEnabled: false,
      inAppEnabled: true,
      activityReminders: true,
      adaptiveSuggestions: true,
      streakMilestones: false,
      weeklySummaries: true,
      coachFollowups: true,
      quietEnabled: false,
      quietStart: '22:00',
      quietEnd: '07:00',
      timezone: 'Asia/Kolkata',
    });

    assert.equal(payload.pushEnabled, false);
    assert.equal(payload.streakMilestones, false);
    assert.equal(payload.quietHoursStart, null);
    assert.equal(payload.quietHoursEnd, null);
    assert.equal(payload.timezone, 'Asia/Kolkata');
  });

  await t.test('preserves HH:MM quiet hours when enabled and validates format', () => {
    assert.equal(validateQuietHours(true, '22:30', '06:30'), true);
    assert.equal(validateQuietHours(true, '25:00', '07:00'), false);
    assert.equal(validateQuietHours(false, 'invalid', 'invalid'), true);
  });
});
