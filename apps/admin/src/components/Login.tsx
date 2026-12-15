import { useState, type FormEvent } from 'react';
import api from '../services/api';
import { LeafBrandIcon } from './Icons';

interface LoginProps {
  onLogin: () => void;
}

function getTokenRole(token: string): string | null {
  try {
    const [, payload] = token.split('.');
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(base64)) as { role?: string };
    return decoded.role ?? null;
  } catch {
    return null;
  }
}

function Login({ onLogin }: LoginProps) {
  const [email, setEmail] = useState('admin@healthjourney.com');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await api.post('/auth/login', {
        email,
        password,
      });

      const token = response.data.accessToken as string;
      if (getTokenRole(token) !== 'ADMIN') {
        setError('Administrator access is required.');
        return;
      }

      localStorage.setItem('adminToken', token);
      onLogin();
    } catch {
      setError('Invalid email or password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="hj-login-page">
      <form onSubmit={handleLogin} className="hj-login-card">
        <div className="hj-login-brand">
          <div className="brand-icon">
            <LeafBrandIcon size={22} />
          </div>
          <div>
            <h1>HealthJourney</h1>
            <span
              style={{
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '1px',
                color: 'var(--hj-primary)',
              }}
            >
              CARE MANAGEMENT ADMIN
            </span>
          </div>
        </div>

        <p className="hj-login-subtitle">
          Sign in to review customer lifestyle assessments, assign personalized
          care plans, and monitor daily routine adherence.
        </p>

        <label className="hj-label" htmlFor="login-email">
          Administrator Email
        </label>
        <input
          id="login-email"
          className="hj-input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <label className="hj-label" htmlFor="login-password">
          Password
        </label>
        <input
          id="login-password"
          className="hj-input"
          type="password"
          placeholder="Enter your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        {error && <p className="error-message">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="hj-btn-primary"
          style={{ width: '100%', padding: '12px 16px', marginTop: '4px' }}
        >
          {loading ? 'Signing in...' : 'Sign in to Dashboard'}
        </button>
      </form>
    </div>
  );
}

export default Login;
