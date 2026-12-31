import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Login from './components/Login';
import Customers from './components/Customers';
import Brands from './components/Brands';
import CarePlansOverview from './components/CarePlansOverview';
import KnowledgeManagement from './components/KnowledgeManagement';
import NotificationsMonitoring from './components/NotificationsMonitoring';
import {
  ActivityIcon,
  BellIcon,
  BookKnowledgeIcon,
  BrandsIcon,
  CheckCircleIcon,
  ClipboardIcon,
  DashboardIcon,
  HeartPlanIcon,
  LeafBrandIcon,
  LogoutIcon,
  UsersIcon,
} from './components/Icons';
import api from './services/api';
import './App.css';

interface DashboardStats {
  totalCustomers: number;
  activeCarePlans: number;
  submittedAssessments: number;
  activeRoutineTasks: number;
  dueRoutineTasks: number;
  completedRoutineTasks: number;
  routineCompletionRate: number;
  period: string;
}

type Page =
  | 'dashboard'
  | 'customers'
  | 'careplans'
  | 'brands'
  | 'knowledge'
  | 'notifications';
type ConnectionStatus = 'checking' | 'connected' | 'error';

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(
    Boolean(localStorage.getItem('adminToken')),
  );

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('checking');
  const [activePage, setActivePage] = useState<Page>('dashboard');

  useEffect(() => {
    const handleUnauthorized = () => {
      setStats(null);
      setActivePage('dashboard');
      setIsLoggedIn(false);
      setConnectionStatus('checking');
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
    };
  }, []);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    setConnectionStatus('checking');

    try {
      const response = await api.get<DashboardStats>(
        '/analytics/admin-dashboard',
      );
      setStats(response.data);
      setConnectionStatus('connected');
    } catch {
      // 401 is handled by the Axios response interceptor in services/api.ts.
      // For network errors or 5xx responses, keep the session and let the admin retry.
      setConnectionStatus('error');
      setError('Unable to reach the server. Please check your connection and retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoggedIn) return;
    let active = true;

    const load = async () => {
      try {
        const response = await api.get<DashboardStats>(
          '/analytics/admin-dashboard',
        );
        if (active) {
          setStats(response.data);
          setConnectionStatus('connected');
          setError('');
        }
      } catch {
        if (active) {
          setConnectionStatus('error');
          setError(
            'Unable to reach the server. Please check your connection and retry.',
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [isLoggedIn, activePage]);

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    setStats(null);
    setActivePage('dashboard');
    setIsLoggedIn(false);
    setConnectionStatus('checking');
  };

  if (!isLoggedIn) {
    return <Login onLogin={() => setIsLoggedIn(true)} />;
  }

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-icon">
            <LeafBrandIcon size={20} />
          </div>
          <div>
            <h2>HealthJourney</h2>
            <span>CARE MANAGEMENT</span>
          </div>
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>

        <nav className="sidebar-nav">
          <button
            className={`sidebar-link ${activePage === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActivePage('dashboard')}
          >
            <DashboardIcon />
            Dashboard
          </button>

          <button
            className={`sidebar-link ${activePage === 'customers' ? 'active' : ''}`}
            onClick={() => setActivePage('customers')}
          >
            <UsersIcon />
            Customers
          </button>

          <button
            className={`sidebar-link ${activePage === 'careplans' ? 'active' : ''}`}
            onClick={() => setActivePage('careplans')}
          >
            <HeartPlanIcon />
            Care Plans
          </button>

          <button
            className={`sidebar-link ${activePage === 'brands' ? 'active' : ''}`}
            onClick={() => setActivePage('brands')}
          >
            <BrandsIcon />
            Brands
          </button>

          <button
            className={`sidebar-link ${activePage === 'knowledge' ? 'active' : ''}`}
            onClick={() => setActivePage('knowledge')}
          >
            <BookKnowledgeIcon />
            Knowledge Base
          </button>

          <button
            className={`sidebar-link ${activePage === 'notifications' ? 'active' : ''}`}
            onClick={() => setActivePage('notifications')}
          >
            <BellIcon />
            Notifications
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="admin-profile">
            <div className="admin-avatar">A</div>
            <div className="admin-profile-info">
              <strong>Administrator</strong>
              <span>Care Operations</span>
            </div>
          </div>

          <button className="sidebar-logout" onClick={handleLogout}>
            <LogoutIcon />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="topbar-label">HEALTHJOURNEY / CARE CONSOLE</p>
            <h1>
              {activePage === 'dashboard'
                ? 'Dashboard Overview'
                : activePage === 'customers'
                  ? 'Customer Management'
                  : activePage === 'careplans'
                    ? 'Intelligent Care Plans'
                    : activePage === 'brands'
                      ? 'Brand Management'
                      : activePage === 'knowledge'
                        ? 'Knowledge Base Management'
                        : 'Notification Monitoring'}
            </h1>
          </div>

          <div className="topbar-actions">
            <div
              className="topbar-status"
              style={
                connectionStatus === 'error'
                  ? {
                      color: 'var(--hj-danger-text)',
                      background: 'var(--hj-danger-bg)',
                    }
                  : connectionStatus === 'checking'
                    ? {
                        color: 'var(--hj-warn-text)',
                        background: 'var(--hj-warn-bg)',
                      }
                    : undefined
              }
            >
              <span
                className="status-dot"
                style={{
                  background:
                    connectionStatus === 'error'
                      ? '#e11d48'
                      : connectionStatus === 'checking'
                        ? '#d97706'
                        : '#22c55e',
                }}
              />
              {connectionStatus === 'connected'
                ? 'API Connected'
                : connectionStatus === 'checking'
                  ? 'Checking...'
                  : 'Connection Error'}
            </div>

            <button className="mobile-logout-btn" onClick={handleLogout}>
              <LogoutIcon />
              Sign Out
            </button>
          </div>
        </header>

        {activePage === 'dashboard' && (
          <div className="page-content">
            <section className="hero-banner">
              <div>
                <h2>Personalized Care Operations</h2>
                <p>
                  Review customer lifestyle assessments, assign tailored care
                  plans, and track 7-day routine adherence in real time.
                </p>
              </div>
              <div className="hero-actions">
                <button
                  className="hero-btn-primary"
                  onClick={() => setActivePage('customers')}
                >
                  Review Customers →
                </button>
                <button
                  className="hero-btn-ghost"
                  onClick={() => setActivePage('brands')}
                >
                  Manage Brands
                </button>
              </div>
            </section>

            {loading && !stats && <p>Loading dashboard statistics...</p>}
            {error && (
              <div
                className="error-message"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                  marginTop: '18px',
                }}
              >
                <span>{error}</span>
                <button
                  className="hj-btn-secondary"
                  onClick={() => void fetchDashboard()}
                >
                  Retry
                </button>
              </div>
            )}

            {stats && (
              <>
                <section className="stats-grid">
                  <StatCard
                    title="Total Customers"
                    value={stats.totalCustomers}
                    description="Registered care-journey profiles"
                    icon={<UsersIcon />}
                  />

                  <StatCard
                    title="Active Care Plans"
                    value={stats.activeCarePlans}
                    description="Currently ongoing programs"
                    icon={<HeartPlanIcon />}
                  />

                  <StatCard
                    title="Submitted Assessments"
                    value={stats.submittedAssessments}
                    description="Scored root-cause evaluations"
                    icon={<ClipboardIcon />}
                  />

                  <StatCard
                    title="Active Routine Tasks"
                    value={stats.activeRoutineTasks}
                    description="Configured across active plans"
                    icon={<CheckCircleIcon />}
                  />

                  <StatCard
                    title="7-Day Due / Completed"
                    value={`${stats.completedRoutineTasks} / ${stats.dueRoutineTasks}`}
                    description="Task occurrences in the last 7 days"
                    icon={<ActivityIcon />}
                  />

                  <StatCard
                    title="7-Day Adherence Rate"
                    value={`${stats.routineCompletionRate}%`}
                    description="Completed ÷ due (last 7 days)"
                    icon={<LeafBrandIcon size={18} />}
                  />
                </section>

                <section className="adherence-panel">
                  <div className="adherence-panel-header">
                    <div>
                      <h3>Platform 7-Day Routine Adherence</h3>
                      <p>
                        {stats.completedRoutineTasks} of {stats.dueRoutineTasks}{' '}
                        due routine occurrences completed over the last 7 days.
                      </p>
                    </div>
                    <span className="hj-badge hj-badge-success">
                      {stats.routineCompletionRate}% ADHERENCE
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${stats.routineCompletionRate}%` }}
                    />
                  </div>
                </section>
              </>
            )}
          </div>
        )}

        {activePage === 'customers' && (
          <div className="page-content">
            <Customers />
          </div>
        )}

        {activePage === 'careplans' && (
          <div className="page-content">
            <CarePlansOverview />
          </div>
        )}

        {activePage === 'brands' && (
          <div className="page-content">
            <Brands />
          </div>
        )}

        {activePage === 'knowledge' && (
          <div className="page-content">
            <KnowledgeManagement />
          </div>
        )}

        {activePage === 'notifications' && (
          <div className="page-content">
            <NotificationsMonitoring />
          </div>
        )}
      </main>
    </div>
  );
}

interface StatCardProps {
  title: string;
  value: string | number;
  description: string;
  icon: ReactNode;
}

function StatCard({ title, value, description, icon }: StatCardProps) {
  return (
    <article className="stat-card">
      <div className="stat-card-top">
        <p>{title}</p>
        <span className="stat-icon">{icon}</span>
      </div>
      <h2>{value}</h2>
      <span className="stat-description">{description}</span>
    </article>
  );
}

export default App;
