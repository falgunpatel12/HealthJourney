
import { useEffect, useState } from 'react';
import api from '../services/api';
import CustomerDetails from './CustomerDetails';

interface Customer {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  useEffect(() => {
    const fetchCustomers = async () => {
      try {
        const response = await api.get('/users');

        setCustomers(
          response.data.filter(
            (user: Customer) => user.role === 'CUSTOMER',
          ),
        );
      } catch {
        setError('Unable to load customers.');
      } finally {
        setLoading(false);
      }
    };

    fetchCustomers();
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

  if (error) return <p>{error}</p>;

  return (
    <section style={{ marginTop: '32px' }}>
      <h2>Customer Management</h2>
      <p>Manage and view registered customers.</p>

      <input
        type="text"
        placeholder="Search by name or email..."
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        style={{
          width: '100%',
          maxWidth: '400px',
          padding: '12px',
          margin: '16px 0',
          border: '1px solid #dbe2ea',
          borderRadius: '8px',
        }}
      />

      <div style={{ overflowX: 'auto' }}>
        <table style={{
          width: '100%',
          borderCollapse: 'collapse',
          background: 'white',
        }}>
          <thead>
            <tr>
              <th style={cellStyle}>Customer Name</th>
              <th style={cellStyle}>Email</th>
              <th style={cellStyle}>Joined Date</th>
              <th style={cellStyle}>Status</th>
              <th style={cellStyle}>Action</th>
            </tr>
          </thead>

          <tbody>
            {filteredCustomers.map((customer) => (
              <tr key={customer.id}>
                <td style={cellStyle}>{customer.name}</td>
                <td style={cellStyle}>{customer.email}</td>
                <td style={cellStyle}>
                  {new Date(customer.createdAt).toLocaleDateString()}
                </td>
                <td style={cellStyle}>
                  <span style={{
                    color: '#15803d',
                    background: '#dcfce7',
                    padding: '5px 10px',
                    borderRadius: '20px',
                  }}>
                    Active
                  </span>
                </td>
                <td style={cellStyle}>
                  <button
                    onClick={() => setSelectedCustomerId(customer.id)}
                    style={viewButtonStyle}
                  >
                    View Details
                  </button>
                </td>
              </tr>
            ))}

            {filteredCustomers.length === 0 && (
              <tr>
                <td colSpan={5} style={cellStyle}>
                  No customers found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p>
        Total customers: <strong>{filteredCustomers.length}</strong>
      </p>
    </section>
  );
}

const cellStyle: React.CSSProperties = {
  padding: '14px',
  textAlign: 'left',
  borderBottom: '1px solid #e5eaf1',
};

const viewButtonStyle: React.CSSProperties = {
  padding: '8px 12px',
  border: 'none',
  borderRadius: '6px',
  background: '#2563eb',
  color: 'white',
  cursor: 'pointer',
};

export default Customers;
