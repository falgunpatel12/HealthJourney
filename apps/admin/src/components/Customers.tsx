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

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'C';
}

function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const fetchCustomers = async () => {
      try {
        const response = await api.get<Customer[]>('/users');
        setCustomers(
          response.data.filter((user) => user.role === 'CUSTOMER'),
        );
      } catch {
        setError('Unable to load customers.');
      } finally {
        setLoading(false);
      }
    };

    void fetchCustomers();
  }, []);

  if (selectedCustomerId) {
    return (
      <CustomerDetails
        customerId={selectedCustomerId}
        onBack={() => setSelectedCustomerId(null)}
      />
    );
  }

  const filteredCustomers = customers.filter((customer) => {
    const query = search.toLowerCase();
    return (
      customer.name.toLowerCase().includes(query) ||
      customer.email.toLowerCase().includes(query)
    );
  });

  if (loading) return <p>Loading customers...</p>;
  if (error) return <p className="error-message">{error}</p>;

  return (
    <section>
      <div className="hj-section-header">
        <div>
          <h2>Registered Customers</h2>
          <p>
            Select a customer to inspect assessment scores, root causes, and
            manage care plans.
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
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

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
            {filteredCustomers.map((customer) => (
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

            {filteredCustomers.length === 0 && (
              <tr>
                <td colSpan={5} style={{ color: 'var(--hj-ink-muted)' }}>
                  No customers match your search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p style={{ marginTop: '14px', fontSize: '13px', color: 'var(--hj-ink-muted)' }}>
        Showing <strong>{filteredCustomers.length}</strong> of{' '}
        <strong>{customers.length}</strong> customers
      </p>
    </section>
  );
}

export default Customers;
