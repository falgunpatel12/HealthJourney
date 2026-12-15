
import { useEffect, useState } from 'react';
import Login from './components/Login';
import Customers from './components/Customers';
import Brands from './components/Brands';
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
        const response = await api.get('/analytics/admin-dashboard');
        setStats(response.data);
      } catch {
        setError('Unable to load dashboard. Please sign in again.');
        localStorage.removeItem('adminToken');
        setIsLoggedIn(false);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, [isLoggedIn]);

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
          <div className="brand-icon">H</div>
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
            <span className="nav-icon">▦</span>
            Dashboard
          </button>

          <button
            className={`sidebar-link ${activePage === 'customers' ? 'active' : ''}`}
            onClick={() => setActivePage('customers')}
          >
            <span className="nav-icon">♙</span>
            Customers
          </button>

          <button
            className={`sidebar-link ${activePage === 'brands' ? 'active' : ''}`}
            onClick={() => setActivePage('brands')}
          >
            <span className="nav-icon">◈</span>
            Brands
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="admin-profile">
            <div className="admin-avatar">A</div>
            <div className="admin-profile-info">
              <strong>Administrator</strong>
              <span>Platform Admin</span>
            </div>
          </div>

          <button className="sidebar-logout" onClick={handleLogout}>
            <span>↪</span>
            Logout
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="topbar-label">HEALTHJOURNEY / ADMIN</p>
            <h1>
              {activePage === 'dashboard'
                ? 'Dashboard Overview'
                : activePage === 'customers'
                  ? 'Customer Management'
                  : 'Brand Management'}
            </h1>
          </div>

          <div className="topbar-status">
            <span className="status-dot"></span>
            System Connected
          </div>
        </header>

        {activePage === 'dashboard' && (
          <div className="page-content">
            <section className="welcome-section">
              <h2>Welcome back, Administrator 👋</h2>
              <p>
                Here's what's happening across your healthcare platform.
              </p>
            </section>

            {loading && <p>Loading dashboard statistics...</p>}

            {error && <p className="error-message">{error}</p>}

            {stats && (
              <>
                <section className="stats-grid">
                  <StatCard
                    title="Total Customers"
                    value={stats.totalCustomers}
                    description="Registered customers"
                    icon="♙"
                  />

                  <StatCard
                    title="Active Care Plans"
                    value={stats.activeCarePlans}
                    description="Currently active plans"
                    icon="♡"
                  />

                  <StatCard
                    title="Submitted Assessments"
                    value={stats.submittedAssessments}
                    description="Completed assessments"
                    icon="▤"
                  />

                  <StatCard
                    title="Active Routine Tasks"
                    value={stats.activeRoutineTasks}
                    description="Assigned routine tasks"
                    icon="✓"
                  />

                  <StatCard
                    title="Completed Routine Records"
                    value={stats.completedRoutineTasks}
                    description="Recorded completions"
                    icon="◷"
                  />

                  <StatCard
                    title="Routine Completion Rate"
                    value={`${stats.routineCompletionRate}%`}
                    description="Platform completion metric"
                    icon="%"
                  />
                </section>

                <section className="dashboard-info">
                  <div>
                    <h3>Platform Summary</h3>
                    <p>
                      Your dashboard is connected to the HealthJourney
                      backend and displaying live database metrics.
                    </p>
                  </div>
                  <span className="summary-indicator">LIVE DATA</span>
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
  icon: string;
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
