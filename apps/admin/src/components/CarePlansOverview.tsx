import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';

interface ActivityBucket {
  total: number;
  completed: number;
  skipped: number;
  pending: number;
  completionRate: number;
}

interface CategoryAnalyticsItem extends ActivityBucket {
  category: string;
}

interface CarePlanAnalyticsResponse {
  totalPlans: number;
  activePlans: number;
  completedPlans: number;
  pausedPlans: number;
  aiGeneratedPlans: number;
  activities: ActivityBucket;
  byCategory: CategoryAnalyticsItem[];
}

function formatCategory(cat: string): string {
  return cat
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function CarePlansOverview() {
  const [analytics, setAnalytics] = useState<CarePlanAnalyticsResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get<CarePlanAnalyticsResponse>(
        '/care-plans/admin/analytics',
      );
      setAnalytics(response.data);
    } catch {
      setError('Unable to load care plan analytics. Please retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !analytics) {
    return <p>Loading care plan analytics...</p>;
  }

  if (error) {
    return (
      <div className="error-message" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{error}</span>
        <button className="hj-btn-secondary" onClick={() => void loadAnalytics()}>
          Retry
        </button>
      </div>
    );
  }

  if (!analytics) {
    return <p>No care plan analytics available.</p>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0 }}>Intelligent Care Plans Overview</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--hj-text-muted)' }}>
            Aggregate care-plan adoption, AI-generated programs, and category-level adherence.
          </p>
        </div>
        <button className="hj-btn-secondary" onClick={() => void loadAnalytics()}>
          Refresh
        </button>
      </div>

      <section className="stats-grid">
        <article className="stat-card">
          <div className="stat-card-top">
            <p>Total Care Plans</p>
          </div>
          <h2>{analytics.totalPlans}</h2>
          <span className="stat-description">
            {analytics.activePlans} active • {analytics.completedPlans} completed • {analytics.pausedPlans} paused
          </span>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <p>AI-Generated Plans</p>
          </div>
          <h2>{analytics.aiGeneratedPlans}</h2>
          <span className="stat-description">Personalized plans created via Care Plan Engine</span>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <p>Scheduled Activities</p>
          </div>
          <h2>{analytics.activities.total}</h2>
          <span className="stat-description">
            {analytics.activities.completed} completed • {analytics.activities.pending} pending • {analytics.activities.skipped} skipped
          </span>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <p>Overall Completion Rate</p>
          </div>
          <h2>{analytics.activities.completionRate}%</h2>
          <span className="stat-description">Completed activities across all plans</span>
        </article>
      </section>

      <section className="adherence-panel">
        <div className="adherence-panel-header">
          <div>
            <h3>Activity Completion by Category</h3>
            <p>Aggregated wellness activity completion across all customer care plans.</p>
          </div>
        </div>
        {analytics.byCategory.length === 0 ? (
          <p style={{ color: 'var(--hj-text-muted)' }}>No scheduled care plan activities recorded yet.</p>
        ) : (
          <table className="hj-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '10px 8px' }}>Category</th>
                <th style={{ textAlign: 'right', padding: '10px 8px' }}>Total</th>
                <th style={{ textAlign: 'right', padding: '10px 8px' }}>Completed</th>
                <th style={{ textAlign: 'right', padding: '10px 8px' }}>Skipped</th>
                <th style={{ textAlign: 'right', padding: '10px 8px' }}>Pending</th>
                <th style={{ textAlign: 'right', padding: '10px 8px' }}>Completion %</th>
              </tr>
            </thead>
            <tbody>
              {analytics.byCategory.map((item) => (
                <tr key={item.category} style={{ borderTop: '1px solid var(--hj-border)' }}>
                  <td style={{ padding: '10px 8px', fontWeight: 600 }}>{formatCategory(item.category)}</td>
                  <td style={{ textAlign: 'right', padding: '10px 8px' }}>{item.total}</td>
                  <td style={{ textAlign: 'right', padding: '10px 8px' }}>{item.completed}</td>
                  <td style={{ textAlign: 'right', padding: '10px 8px' }}>{item.skipped}</td>
                  <td style={{ textAlign: 'right', padding: '10px 8px' }}>{item.pending}</td>
                  <td style={{ textAlign: 'right', padding: '10px 8px', fontWeight: 600 }}>{item.completionRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
