import { useEffect, useState } from 'react';
import api from '../services/api';
import CustomerDetails from './CustomerDetails';
import { SearchIcon } from './Icons';

interface Customer {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

interface PaginatedCustomersResponse {
  data: Customer[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'C'
  );
}

const PAGE_LIMIT = 10;

function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    let active = true;

    const timer = setTimeout(async () => {
      try {
        const response = await api.get<PaginatedCustomersResponse>('/users', {
          params: {
            page,
            limit: PAGE_LIMIT,
            ...(search.trim() ? { search: search.trim() } : {}),
          },
        });

        if (active) {
          setCustomers(response.data.data);
          setTotal(response.data.meta.total);
          setTotalPages(response.data.meta.totalPages);
          setError('');
        }
      } catch {
        if (active) {
          setError('Unable to load customers.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [page, search]);

  if (selectedCustomerId) {
    return (
      <CustomerDetails
        customerId={selectedCustomerId}
        onBack={() => setSelectedCustomerId(null)}
      />
    );
  }

  return (
    <section>
      <div className="hj-section-header">
        <div>
          <h2>Registered Customers</h2>
          <p>
            Select a customer to inspect assessment scores, AI explanations, and
            manage recurring care plans.
          </p>
        </div>

        <div className="hj-search-wrap">
          <span className="hj-search-icon">
            <SearchIcon />
          </span>
          <input
            type="text"
            className="hj-search-input"
            placeholder="Search by name or email..."
            value={search}
            onChange={(event) => {
              setPage(1);
              setSearch(event.target.value);
            }}
          />
        </div>
      </div>

      {loading && <p>Loading customers...</p>}
      {error && <p className="error-message">{error}</p>}

      {!loading && !error && (
        <>
          <div className="hj-table-wrap">
            <table className="hj-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Email</th>
                  <th>Joined</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td>
                      <div className="hj-avatar-cell">
                        <span className="hj-avatar-sm">
                          {getInitials(customer.name)}
                        </span>
                        <strong>{customer.name}</strong>
                      </div>
                    </td>
                    <td>{customer.email}</td>
                    <td>{new Date(customer.createdAt).toLocaleDateString()}</td>
                    <td>
                      <span className="hj-badge hj-badge-success">Active</span>
                    </td>
                    <td>
                      <button
                        onClick={() => setSelectedCustomerId(customer.id)}
                        className="hj-btn-secondary"
                      >
                        View Journey →
                      </button>
                    </td>
                  </tr>
                ))}

                {customers.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ color: 'var(--hj-ink-muted)' }}>
                      No customers match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div
            style={{
              marginTop: '14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
              fontSize: '13px',
              color: 'var(--hj-ink-muted)',
            }}
          >
            <span>
              Page <strong>{page}</strong> of <strong>{totalPages}</strong> (
              <strong>{total}</strong> customers)
            </span>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="hj-btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ← Previous
              </button>
              <button
                className="hj-btn-secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next →
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default Customers;
