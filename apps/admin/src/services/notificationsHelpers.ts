export type AdminFailureFilter = 'ALL' | 'RETRY_ELIGIBLE' | 'RETRY_EXHAUSTED';

export interface NotificationStatusBucket {
  total: number;
  sent: number;
  failed: number;
  pending: number;
  processing: number;
  cancelled: number;
}

export interface NotificationTypeBucket extends NotificationStatusBucket {
  type: string;
}

export interface NotificationChannelBucket extends NotificationStatusBucket {
  channel: string;
}

export interface NotificationMetricsResponse {
  totals: NotificationStatusBucket;
  engagement: {
    readCount: number;
    unreadCount: number;
    readRatePercent: number;
  };
  delivery: {
    totalAttempts: number;
    failedAttempts: number;
    last24hSent: number;
    last24hFailed: number;
    deliverySuccessRatePercent: number;
  };
  devices: {
    total: number;
    active: number;
    inactive: number;
  };
  byType: NotificationTypeBucket[];
  byChannel: NotificationChannelBucket[];
  generatedAt: string;
}

export interface NotificationFailureAttempt {
  provider: string;
  status: string;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface NotificationFailureItem {
  id: string;
  type: string;
  channel: string;
  status: string;
  retryCount: number;
  maxRetries: number;
  eligibleForRetry: boolean;
  scheduledFor: string;
  nextRetryAt: string | null;
  lastError: string | null;
  expoReceiptStatus: string | null;
  receiptCheckedAt: string | null;
  createdAt: string;
  updatedAt: string;
  latestAttempt: NotificationFailureAttempt | null;
}

export interface NotificationFailuresResponse {
  data: NotificationFailureItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    filter: AdminFailureFilter;
  };
}

export interface RetryFailedResponse {
  requeuedCount: number;
  skippedCount: number;
  notificationIds: string[];
  executedAt: string;
}

export function buildFailuresQueryParams(input: {
  page?: number;
  limit?: number;
  filter?: AdminFailureFilter;
}) {
  return {
    page: Math.max(1, input.page ?? 1),
    limit: Math.min(100, Math.max(1, input.limit ?? 20)),
    filter: input.filter ?? 'ALL',
  };
}

export function formatNotificationLabel(value: string): string {
  return value
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function formatPercent(value: number | null | undefined): string {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return '0%';
  }
  const rounded = Math.round(value * 10) / 10;
  return `${rounded}%`;
}

export function getFailureBadge(item: Pick<NotificationFailureItem, 'eligibleForRetry'>): {
  label: string;
  className: string;
} {
  return item.eligibleForRetry
    ? { label: 'Retry Eligible', className: 'hj-badge hj-badge-warn' }
    : { label: 'Retry Exhausted', className: 'hj-badge hj-badge-danger' };
}

export function sanitizeDisplayError(value: string | null | undefined): string {
  if (!value || !value.trim()) {
    return 'No error details recorded';
  }
  return value
    .replace(/ExponentPushToken\[[^\]]*\]/gi, '[REDACTED_DEVICE_TOKEN]')
    .replace(/ExpoPushToken\[[^\]]*\]/gi, '[REDACTED_DEVICE_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .trim();
}

export function extractNotificationApiError(
  error: unknown,
  fallback: string,
): { statusCode?: number; message: string } {
  const err = error as {
    response?: { status?: number; data?: { message?: string | string[] } };
  };
  const statusCode = err?.response?.status;
  if (statusCode === 401) {
    return {
      statusCode,
      message: 'Your session expired. Please sign in again.',
    };
  }
  if (statusCode === 403) {
    return {
      statusCode,
      message: 'Administrator privileges are required to view notification monitoring.',
    };
  }
  const apiMessage = err?.response?.data?.message;
  if (Array.isArray(apiMessage) && apiMessage.length > 0) {
    return { statusCode, message: apiMessage.join(', ') };
  }
  if (typeof apiMessage === 'string' && apiMessage.trim()) {
    return { statusCode, message: apiMessage.trim() };
  }
  return { statusCode, message: fallback };
}
