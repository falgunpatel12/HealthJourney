
import { useEffect, useState } from 'react';
import api from '../services/api';

interface CustomerDetailsProps {
  customerId: string;
  onBack: () => void;
}

interface Customer {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  assessments: {
    id: string;
    answers: Record<string, unknown>;
    status: string;
    submittedAt: string;
    brand: {
      name: string;
      slug: string;
    };
  }[];
  carePlans: {
    id: string;
    title: string;
    description: string | null;
    status: string;
    durationDays: number;
    startDate: string;
    endDate: string | null;
    brand: {
      name: string;
      slug: string;
    };
    routineTasks: {
      id: string;
      title: string;
      description: string | null;
      dayNumber: number;
      timeOfDay: string;
      completions: {
        id: string;
        completedDate: string;
        isCompleted: boolean;
      }[];
    }[];
  }[];
}

function CustomerDetails({
  customerId,
  onBack,
}: CustomerDetailsProps) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchCustomer = async () => {
      try {
        const response = await api.get(`/users/${customerId}`);
        setCustomer(response.data);
      } catch {
        setError('Unable to load customer details.');
      } finally {
        setLoading(false);
      }
    };

    fetchCustomer();
  }, [customerId]);

  if (loading) return <p>Loading customer details...</p>;

  if (error || !customer) {
    return (
      <section>
        <button onClick={onBack}>Back to Customers</button>
        <p>{error || 'Customer not found.'}</p>
      </section>
    );
  }

  return (
    <section style={{ marginTop: '32px' }}>
      <button onClick={onBack}>← Back to Customers</button>

      <h2>Customer Details</h2>

      <div style={cardStyle}>
        <h3>Profile Information</h3>
        <p><strong>Name:</strong> {customer.name}</p>
        <p><strong>Email:</strong> {customer.email}</p>
        <p>
          <strong>Joined:</strong>{' '}
          {new Date(customer.createdAt).toLocaleDateString()}
        </p>
      </div>

      <div style={cardStyle}>
        <h3>Assessments ({customer.assessments.length})</h3>

        {customer.assessments.length === 0 ? (
          <p>No assessments submitted.</p>
        ) : (
          customer.assessments.map((assessment) => (
            <div key={assessment.id} style={itemStyle}>
              <p><strong>Brand:</strong> {assessment.brand.name}</p>
              <p><strong>Status:</strong> {assessment.status}</p>
              <p>
                <strong>Submitted:</strong>{' '}
                {new Date(assessment.submittedAt).toLocaleDateString()}
              </p>
              <p><strong>Answers:</strong></p>
              <pre style={{ whiteSpace: 'pre-wrap' }}>
                {JSON.stringify(assessment.answers, null, 2)}
              </pre>
            </div>
          ))
        )}
      </div>

      <div style={cardStyle}>
        <h3>Care Plans ({customer.carePlans.length})</h3>

        {customer.carePlans.length === 0 ? (
          <p>No care plans assigned.</p>
        ) : (
          customer.carePlans.map((plan) => (
            <div key={plan.id} style={itemStyle}>
              <h4>{plan.title}</h4>
              <p><strong>Brand:</strong> {plan.brand.name}</p>
              <p><strong>Status:</strong> {plan.status}</p>
              <p><strong>Duration:</strong> {plan.durationDays} days</p>
              <p><strong>Routine Tasks:</strong></p>

              {plan.routineTasks.map((task) => (
                <div key={task.id} style={itemStyle}>
                  <p><strong>{task.title}</strong></p>
                  <p>Day {task.dayNumber} · {task.timeOfDay}</p>
                  <p>
                    Completions: {task.completions.filter(
                      (completion) => completion.isCompleted,
                    ).length}
                  </p>
                </div>
              ))}
            </div>
          ))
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

const itemStyle: React.CSSProperties = {
  padding: '12px',
  marginTop: '12px',
  border: '1px solid #e5eaf1',
  borderRadius: '8px',
};

export default CustomerDetails;
