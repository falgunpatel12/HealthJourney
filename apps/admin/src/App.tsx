import { useEffect, useState, type ReactNode } from 'react';
import Login from './components/Login';
import Customers from './components/Customers';
import Brands from './components/Brands';
import {
  ActivityIcon,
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
  completedRoutineTasks: number;
  routineCompletionRate: number;
}

type Page = 'dashboard' | 'customers' | 'brands';

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(
    Boolean(localStorage.getItem('adminToken')),
  );

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activePage, setActivePage] = useState<Page>('dashboard');

  useEffect(() => {
    const handleUnauthorized = () => {
      setStats(null);
      setActivePage('dashboard');
      setIsLoggedIn(false);
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
    };
  }, []);

  useEffect(() => {
    if (!isLoggedIn) return;

    const fetchDashboard = async () => {
      setLoading(true);
      setError('');

      try {
        const response = await api.get<DashboardStats>(
          '/analytics/admin-dashboard',
        );
        setStats(response.data);
      } catch {
        setError('Unable to load dashboard. Please sign in again.');
        localStorage.removeItem('adminToken');
        setIsLoggedIn(false);
      } finally {
        setLoading(false);
      }
    };

    void fetchDashboard();
  }, [isLoggedIn, activePage]);

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    setStats(null);
    setActivePage('dashboard');
    setIsLoggedIn(false);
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
            className={`sidebar-link ${activePage === 'brands' ? 'active' : ''}`}
            onClick={() => setActivePage('brands')}
          >
            <BrandsIcon />
            Brands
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
                  : 'Brand Management'}
            </h1>
          </div>

          <div className="topbar-actions">
            <div className="topbar-status">
              <span className="status-dot" />
              API Connected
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
                  plans, and track daily routine adherence in real time.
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
            {error && <p className="error-message">{error}</p>}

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
                    description="Scheduled across active plans"
                    icon={<CheckCircleIcon />}
                  />

                  <StatCard
                    title="Tasks With Completions"
                    value={stats.completedRoutineTasks}
                    description="Active tasks logged by customers"
                    icon={<ActivityIcon />}
                  />

                  <StatCard
                    title="Routine Completion Rate"
                    value={`${stats.routineCompletionRate}%`}
                    description="Overall active task adherence"
                    icon={<LeafBrandIcon size={18} />}
                  />
                </section>

                <section className="adherence-panel">
                  <div className="adherence-panel-header">
                    <div>
                      <h3>Platform Routine Adherence</h3>
                      <p>
                        {stats.completedRoutineTasks} of{' '}
                        {stats.activeRoutineTasks} active routine tasks have
                        recorded completions.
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

        {activePage === 'brands' && (
          <div className="page-content">
            <Brands />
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
