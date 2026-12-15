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
      <div className="hj-section-header">
        <div>
          <h2>Healthcare Brands</h2>
          <p>Create and manage active care programs available on the platform.</p>
        </div>
      </div>

      <form onSubmit={handleCreateBrand} className="hj-card">
        <h3 className="hj-card-title">Create New Brand</h3>

        <div className="hj-grid-2">
          <div>
            <label className="hj-label" htmlFor="brand-name">
              Brand Name
            </label>
            <input
              id="brand-name"
              className="hj-input"
              type="text"
              placeholder="e.g. Vitality Care"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="hj-label" htmlFor="brand-slug">
              URL Slug
            </label>
            <input
              id="brand-slug"
              className="hj-input"
              type="text"
              placeholder="e.g. vitality-care"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              required
              pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
            />
          </div>
        </div>

        <label className="hj-label" htmlFor="brand-desc">
          Description (optional)
        </label>
        <input
          id="brand-desc"
          className="hj-input"
          type="text"
          placeholder="Short description of the care brand"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        {formError && <p className="error-message">{formError}</p>}
        {formSuccess && <p className="success-message">{formSuccess}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="hj-btn-primary"
        >
          {submitting ? 'Creating...' : '+ Create Brand'}
        </button>
      </form>

      <div className="hj-card">
        <h3 className="hj-card-title">Active Brands ({brands.length})</h3>
        {loading && <p>Loading brands...</p>}
        {error && <p className="error-message">{error}</p>}

        {!loading && !error && brands.length === 0 && (
          <p style={{ color: 'var(--hj-ink-muted)' }}>
            No active brands yet. Create one above.
          </p>
        )}

        {!loading && !error && brands.length > 0 && (
          <div className="hj-table-wrap">
            <table className="hj-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Slug</th>
                  <th>Description</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {brands.map((brand) => (
                  <tr key={brand.id}>
                    <td>
                      <strong>{brand.name}</strong>
                    </td>
                    <td>
                      <code>{brand.slug}</code>
                    </td>
                    <td style={{ color: 'var(--hj-ink-muted)' }}>
                      {brand.description || '—'}
                    </td>
                    <td>
                      <span className="hj-badge hj-badge-success">Active</span>
                    </td>
                    <td>{new Date(brand.createdAt).toLocaleDateString()}</td>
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

export default Brands;
