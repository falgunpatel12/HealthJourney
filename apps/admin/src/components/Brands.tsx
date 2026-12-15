import { useCallback, useEffect, useState, type FormEvent } from 'react';
import axios from 'axios';
import api from '../services/api';

interface Brand {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
}

function toSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function Brands() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  const refreshBrands = useCallback(async () => {
    const response = await api.get<Brand[]>('/brands');
    setBrands(response.data);
  }, []);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const response = await api.get<Brand[]>('/brands');
        if (active) {
          setBrands(response.data);
          setError('');
        }
      } catch {
        if (active) {
          setError('Unable to load brands.');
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
  }, []);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) {
      setSlug(toSlug(value));
    }
  };

  const handleCreateBrand = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    setFormSuccess('');
    setSubmitting(true);

    try {
      await api.post('/brands', {
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        description: description.trim() || undefined,
      });

      setName('');
      setSlug('');
      setSlugTouched(false);
      setDescription('');
      setFormSuccess('Brand created successfully.');
      await refreshBrands();
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        const msg = (err.response?.data as { message?: string | string[] })
          ?.message;
        setFormError(
          Array.isArray(msg)
            ? msg.join(', ')
            : msg || 'Failed to create brand.',
        );
      } else {
        setFormError('Failed to create brand.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section>
      <h2>Healthcare Brands</h2>
      <p>Create and view active healthcare brands on the platform.</p>

      <form onSubmit={handleCreateBrand} style={cardStyle}>
        <h3 style={{ marginTop: 0 }}>Create New Brand</h3>

        <div style={fieldRowStyle}>
          <div style={fieldColStyle}>
            <label style={labelStyle}>Brand Name</label>
            <input
              type="text"
              placeholder="e.g. Vitality Care"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              required
              style={inputStyle}
            />
          </div>

          <div style={fieldColStyle}>
            <label style={labelStyle}>Slug</label>
            <input
              type="text"
              placeholder="e.g. vitality-care"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              required
              pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
              style={inputStyle}
            />
          </div>
        </div>

        <label style={labelStyle}>Description (optional)</label>
        <input
          type="text"
          placeholder="Short description of the care brand"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          style={inputStyle}
        />

        {formError && <p className="error-message">{formError}</p>}
        {formSuccess && <p style={successStyle}>{formSuccess}</p>}

        <button type="submit" disabled={submitting} style={primaryButtonStyle}>
          {submitting ? 'Creating...' : 'Create Brand'}
        </button>
      </form>

      <div style={cardStyle}>
        <h3 style={{ marginTop: 0 }}>Active Brands ({brands.length})</h3>
        {loading && <p>Loading brands...</p>}
        {error && <p className="error-message">{error}</p>}

        {!loading && !error && brands.length === 0 && (
          <p>No active brands yet. Create one above.</p>
        )}

        {!loading && !error && brands.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={cellStyle}>Name</th>
                  <th style={cellStyle}>Slug</th>
                  <th style={cellStyle}>Description</th>
                  <th style={cellStyle}>Created</th>
                </tr>
              </thead>
              <tbody>
                {brands.map((brand) => (
                  <tr key={brand.id}>
                    <td style={cellStyle}>
                      <strong>{brand.name}</strong>
                    </td>
                    <td style={cellStyle}>
                      <code>{brand.slug}</code>
                    </td>
                    <td style={cellStyle}>{brand.description || '—'}</td>
                    <td style={cellStyle}>
                      {new Date(brand.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

const cardStyle: React.CSSProperties = {
  background: 'white',
  padding: '24px',
  borderRadius: '14px',
  marginTop: '20px',
  border: '1px solid #e5eaf1',
};

const fieldRowStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: '14px',
};

const fieldColStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '12px',
  fontWeight: 600,
  color: '#475569',
  marginBottom: '6px',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  marginBottom: '14px',
  border: '1px solid #dbe2ea',
  borderRadius: '8px',
};

const primaryButtonStyle: React.CSSProperties = {
  padding: '10px 16px',
  border: 'none',
  borderRadius: '8px',
  background: '#2563eb',
  color: 'white',
  fontWeight: 600,
};

const successStyle: React.CSSProperties = {
  padding: '10px 14px',
  color: '#15803d',
  background: '#f0fdf4',
  border: '1px solid #bbf7d0',
  borderRadius: '8px',
};

const cellStyle: React.CSSProperties = {
  padding: '12px',
  textAlign: 'left',
  borderBottom: '1px solid #e5eaf1',
};

export default Brands;
