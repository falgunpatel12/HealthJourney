import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';
import {
  buildFailuresQueryParams,
  extractNotificationApiError,
  formatNotificationLabel,
  formatPercent,
  getFailureBadge,
  sanitizeDisplayError,
  type AdminFailureFilter,
  type NotificationFailuresResponse,
  type NotificationMetricsResponse,
  type RetryFailedResponse,
} from '../services/notificationsHelpers';

export default function NotificationsMonitoring() {
  const [metrics, setMetrics] = useState<NotificationMetricsResponse | null>(null);
  const [failures, setFailures] = useState<NotificationFailuresResponse | null>(null);
  const [filter, setFilter] = useState<AdminFailureFilter>('ALL');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [metricsRes, failuresRes] = await Promise.all([
        api.get<NotificationMetricsResponse>('/notifications/admin/metrics'),
        api.get<NotificationFailuresResponse>('/notifications/admin/failures', {
          params: buildFailuresQueryParams({ page, limit: 20, filter }),
        }),
      ]);
      setMetrics(metricsRes.data);
      setFailures(failuresRes.data);
    } catch (err) {
      setError(
        extractNotificationApiError(
          err,
          'Unable to load notification monitoring data. Please retry.',
        ).message,
      );
    } finally {
      setLoading(false);
    }
  }, [page, filter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRetryEligible = async () => {
    setRetrying(true);
    setError('');
    setFeedback('');
    try {
      const res = await api.post<RetryFailedResponse>(
        '/notifications/admin/retry-failed',
        { limit: 50, includeExhausted: false },
      );
      setFeedback(
        res.data.requeuedCount > 0
          ? `Re-queued ${res.data.requeuedCount} failed notification(s) for retry.`
          : 'No retry-eligible failed notifications found.',
      );
      await loadData();
    } catch (err) {
      setError(
        extractNotificationApiError(
          err,
          'Unable to re-queue failed notifications. Please retry.',
        ).message,
      );
    } finally {
      setRetrying(false);
    }
  };

  const handleRetrySingle = async (id: string, includeExhausted: boolean) => {
    setRetryingId(id);
    setError('');
    setFeedback('');
    try {
      const res = await api.post<RetryFailedResponse>(
        '/notifications/admin/retry-failed',
        { notificationIds: [id], includeExhausted },
      );
      setFeedback(
        res.data.requeuedCount > 0
          ? 'Notification re-queued for asynchronous delivery.'
          : 'Notification was not eligible for retry.',
      );
      await loadData();
    } catch (err) {
      setError(
        extractNotificationApiError(
          err,
          'Unable to retry this notification.',
        ).message,
      );
    } finally {
      setRetryingId(null);
    }
  };

  if (loading && !metrics) {
    return <p>Loading notification monitoring...</p>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h2 style={{ margin: 0 }}>Notification Delivery Monitoring</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--hj-text-muted)' }}>
            Aggregate health metrics, active device counts, and privacy-safe failure diagnostics.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            className="hj-btn-secondary"
            onClick={() => void loadData()}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            className="hj-btn-primary"
            onClick={() => void handleRetryEligible()}
            disabled={retrying || (metrics?.totals.failed ?? 0) === 0}
          >
            {retrying ? 'Re-queueing...' : 'Retry Eligible Failed'}
          </button>
        </div>
      </div>

      {error && (
        <div
          className="error-message"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <span>{error}</span>
          <button className="hj-btn-secondary" onClick={() => void loadData()}>
            Retry
          </button>
        </div>
      )}

      {feedback && (
        <div
          className="adherence-panel"
          style={{ padding: '12px 16px', margin: 0 }}
        >
          <span className="hj-badge hj-badge-success">Status</span>{' '}
          <span>{feedback}</span>
        </div>
      )}

      {metrics && (
        <>
          <section className="stats-grid">
            <article className="stat-card">
              <div className="stat-card-top">
                <p>Total Notifications</p>
              </div>
              <h2>{metrics.totals.total}</h2>
              <span className="stat-description">
                {metrics.totals.sent} sent • {metrics.totals.pending} pending •{' '}
                {metrics.totals.processing} processing
              </span>
            </article>

            <article className="stat-card">
              <div className="stat-card-top">
                <p>Delivery Success Rate</p>
              </div>
              <h2>{formatPercent(metrics.delivery.deliverySuccessRatePercent)}</h2>
              <span className="stat-description">
                {metrics.delivery.last24hSent} sent / {metrics.delivery.last24hFailed} failed (24h)
              </span>
            </article>

            <article className="stat-card">
              <div className="stat-card-top">
                <p>Failed Deliveries</p>
              </div>
              <h2>{metrics.totals.failed}</h2>
              <span className="stat-description">
                {metrics.delivery.failedAttempts} failed attempts of{' '}
                {metrics.delivery.totalAttempts} total
              </span>
            </article>

            <article className="stat-card">
              <div className="stat-card-top">
                <p>Read Rate</p>
              </div>
              <h2>{formatPercent(metrics.engagement.readRatePercent)}</h2>
              <span className="stat-description">
                {metrics.engagement.readCount} read • {metrics.engagement.unreadCount} unread
              </span>
            </article>

            <article className="stat-card">
              <div className="stat-card-top">
                <p>Active Devices</p>
              </div>
              <h2>{metrics.devices.active}</h2>
              <span className="stat-description">
                {metrics.devices.total} registered • {metrics.devices.inactive} inactive
              </span>
            </article>

            <article className="stat-card">
              <div className="stat-card-top">
                <p>Cancelled</p>
              </div>
              <h2>{metrics.totals.cancelled}</h2>
              <span className="stat-description">
                Suppressed by opt-out, edits, or pause
              </span>
            </article>
          </section>

          <section className="adherence-panel">
            <div className="adherence-panel-header">
              <div>
                <h3>Breakdown by Channel &amp; Type</h3>
                <p>
                  Last updated {new Date(metrics.generatedAt).toLocaleString()}.
                </p>
              </div>
            </div>

            {metrics.byChannel.length === 0 && metrics.byType.length === 0 ? (
              <p style={{ color: 'var(--hj-text-muted)', margin: 0 }}>
                No notifications have been recorded yet.
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="hj-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Segment</th>
                      <th>Total</th>
                      <th>Sent</th>
                      <th>Pending</th>
                      <th>Failed</th>
                      <th>Cancelled</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.byChannel.map((row) => (
                      <tr key={`channel-${row.channel}`}>
                        <td>
                          <strong>Channel:</strong> {formatNotificationLabel(row.channel)}
                        </td>
                        <td>{row.total}</td>
                        <td>{row.sent}</td>
                        <td>{row.pending}</td>
                        <td>{row.failed}</td>
                        <td>{row.cancelled}</td>
                      </tr>
                    ))}
                    {metrics.byType.map((row) => (
                      <tr key={`type-${row.type}`}>
                        <td>{formatNotificationLabel(row.type)}</td>
                        <td>{row.total}</td>
                        <td>{row.sent}</td>
                        <td>{row.pending}</td>
                        <td>{row.failed}</td>
                        <td>{row.cancelled}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <section className="adherence-panel">
        <div
          className="adherence-panel-header"
          style={{ flexWrap: 'wrap', gap: '12px' }}
        >
          <div>
            <h3>Failed Delivery Diagnostics</h3>
            <p>
              Diagnostics exclude notification contents, device tokens, and personal health details.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {(['ALL', 'RETRY_ELIGIBLE', 'RETRY_EXHAUSTED'] as const).map(
              (value) => (
                <button
                  key={value}
                  className={
                    filter === value ? 'hj-btn-primary' : 'hj-btn-secondary'
                  }
                  onClick={() => {
                    setPage(1);
                    setFilter(value);
                  }}
                >
                  {value === 'ALL'
                    ? 'All Failed'
                    : value === 'RETRY_ELIGIBLE'
                      ? 'Retry Eligible'
                      : 'Retry Exhausted'}
                </button>
              ),
            )}
          </div>
        </div>

        {!failures || failures.data.length === 0 ? (
          <p style={{ color: 'var(--hj-text-muted)', margin: 0 }}>
            No failed notifications match the selected filter.
          </p>
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table className="hj-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Channel</th>
                    <th>Retries</th>
                    <th>Status</th>
                    <th>Sanitized Error</th>
                    <th>Updated</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {failures.data.map((item) => {
                    const badge = getFailureBadge(item);
                    const errorText = sanitizeDisplayError(
                      item.lastError ?? item.latestAttempt?.errorMessage,
                    );
                    return (
                      <tr key={item.id}>
                        <td>{formatNotificationLabel(item.type)}</td>
                        <td>{formatNotificationLabel(item.channel)}</td>
                        <td>
                          {item.retryCount} / {item.maxRetries}
                        </td>
                        <td>
                          <span className={badge.className}>{badge.label}</span>
                        </td>
                        <td style={{ maxWidth: '320px', wordBreak: 'break-word' }}>
                          {errorText}
                        </td>
                        <td>{new Date(item.updatedAt).toLocaleString()}</td>
                        <td>
                          <button
                            className="hj-btn-secondary"
                            disabled={retryingId === item.id}
                            onClick={() =>
                              void handleRetrySingle(
                                item.id,
                                !item.eligibleForRetry,
                              )
                            }
                          >
                            {retryingId === item.id
                              ? 'Retrying...'
                              : item.eligibleForRetry
                                ? 'Retry'
                                : 'Retry Once'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {failures.meta.totalPages > 1 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: '12px',
                  marginTop: '12px',
                }}
              >
                <button
                  className="hj-btn-secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span>
                  Page {failures.meta.page} of {failures.meta.totalPages}
                </span>
                <button
                  className="hj-btn-secondary"
                  disabled={page >= failures.meta.totalPages}
                  onClick={() =>
                    setPage((p) => Math.min(failures.meta.totalPages, p + 1))
                  }
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
