
import { useState, type FormEvent } from 'react';
import api from '../services/api';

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
    <div style={{
      minHeight: '100vh',
      display: 'grid',
      placeItems: 'center',
      background: '#f4f7fb',
      fontFamily: 'Arial, sans-serif',
    }}>
      <form onSubmit={handleLogin} style={{
        width: '340px',
        padding: '32px',
        background: '#fff',
        borderRadius: '16px',
        boxShadow: '0 8px 30px rgba(0,0,0,0.07)',
      }}>
        <h1 style={{ color: '#173b63' }}>HealthJourney</h1>
        <p style={{ color: '#64748b' }}>Admin Portal</p>

        <label>Email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          style={{
            display: 'block',
            width: '100%',
            padding: '12px',
            margin: '8px 0 18px',
            boxSizing: 'border-box',
          }}
        />

        <label>Password</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          style={{
            display: 'block',
            width: '100%',
            padding: '12px',
            margin: '8px 0 18px',
            boxSizing: 'border-box',
          }}
        />

        {error && <p style={{ color: 'red' }}>{error}</p>}

        <button
          type="submit"
          disabled={loading}
          style={{
            width: '100%',
            padding: '13px',
            border: 'none',
            borderRadius: '8px',
            background: '#2563eb',
            color: 'white',
            cursor: 'pointer',
          }}
        >
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

export default Login;
