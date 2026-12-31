import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildFailuresQueryParams,
  extractNotificationApiError,
  formatNotificationLabel,
  formatPercent,
  getFailureBadge,
  sanitizeDisplayError,
} from '../src/services/notificationsHelpers.ts';

describe('Admin Notification Monitoring helpers', () => {
  it('normalizes failure pagination and filter query parameters', () => {
    assert.deepEqual(
      buildFailuresQueryParams({ page: 0, limit: 250, filter: 'RETRY_ELIGIBLE' }),
      { page: 1, limit: 100, filter: 'RETRY_ELIGIBLE' },
    );
    assert.deepEqual(buildFailuresQueryParams({}), {
      page: 1,
      limit: 20,
      filter: 'ALL',
    });
  });

  it('formats labels, percentages, and retry badges cleanly', () => {
    assert.equal(formatNotificationLabel('ACTIVITY_REMINDER'), 'Activity Reminder');
    assert.equal(formatPercent(83.34), '83.3%');
    assert.equal(formatPercent(undefined), '0%');
    assert.equal(formatPercent(Number.NaN), '0%');
    assert.equal(getFailureBadge({ eligibleForRetry: true }).label, 'Retry Eligible');
    assert.equal(getFailureBadge({ eligibleForRetry: false }).label, 'Retry Exhausted');
  });

  it('redacts sensitive tokens and emails from displayed errors', () => {
    const output = sanitizeDisplayError(
      'ExponentPushToken[xyz] failed for user@domain.com with Bearer tok.123',
    );
    assert.ok(!output.includes('ExponentPushToken[xyz]'));
    assert.ok(!output.includes('user@domain.com'));
    assert.ok(!output.includes('tok.123'));
    assert.match(output, /REDACTED_DEVICE_TOKEN/);
    assert.match(output, /REDACTED_EMAIL/);
    assert.match(output, /Bearer \[REDACTED\]/);
    assert.equal(sanitizeDisplayError(null), 'No error details recorded');
  });

  it('maps 401, 403, and validation array errors to friendly messages', () => {
    const unauth = extractNotificationApiError({ response: { status: 401 } }, 'Fallback');
    assert.equal(unauth.statusCode, 401);
    assert.match(unauth.message, /session expired/i);

    const forbidden = extractNotificationApiError({ response: { status: 403 } }, 'Fallback');
    assert.equal(forbidden.statusCode, 403);
    assert.match(forbidden.message, /administrator/i);

    const validation = extractNotificationApiError(
      { response: { status: 400, data: { message: ['limit must not be greater than 100'] } } },
      'Fallback',
    );
    assert.equal(validation.message, 'limit must not be greater than 100');
  });
});
