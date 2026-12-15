import { useCallback, useEffect, useState, type FormEvent } from 'react';
import axios from 'axios';
import api from '../services/api';

interface CustomerDetailsProps {
  customerId: string;
  onBack: () => void;
}

interface Brand {
  id: string;
  name: string;
  slug: string;
}

interface RecommendedTaskTemplate {
  title: string;
  description: string;
  dayNumber: number;
  timeOfDay: 'MORNING' | 'AFTERNOON' | 'EVENING';
}

interface RecommendedPlanTemplate {
  title: string;
  durationDays: number;
  rationale: string;
  suggestedTasks: RecommendedTaskTemplate[];
}

interface Customer {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  assessments: {
    id: string;
    brandId: string;
    answers: Record<string, unknown>;
    score: number;
    severity: 'LOW' | 'MODERATE' | 'HIGH';
    rootCauses?: string[] | null;
    recommendedPlan?: RecommendedPlanTemplate | null;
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

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { message?: string | string[] })?.message;
    if (Array.isArray(msg)) return msg.join(', ');
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

function CustomerDetails({ customerId, onBack }: CustomerDetailsProps) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create care plan form state
  const [brandId, setBrandId] = useState('');
  const [planTitle, setPlanTitle] = useState('');
  const [planDescription, setPlanDescription] = useState('');
  const [durationDays, setDurationDays] = useState(30);
  const [suggestedTasksToCreate, setSuggestedTasksToCreate] = useState<
    RecommendedTaskTemplate[]
  >([]);
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [planError, setPlanError] = useState('');
  const [planSuccess, setPlanSuccess] = useState('');

  // Add routine task form state (keyed by carePlanId)
  const [activePlanFormId, setActivePlanFormId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskDayNumber, setTaskDayNumber] = useState(1);
  const [taskTimeOfDay, setTaskTimeOfDay] = useState<
    'MORNING' | 'AFTERNOON' | 'EVENING'
  >('MORNING');
  const [creatingTask, setCreatingTask] = useState(false);
  const [taskError, setTaskError] = useState('');

  const refreshData = useCallback(async () => {
    const [customerRes, brandsRes] = await Promise.all([
      api.get<Customer>(`/users/${customerId}`),
      api.get<Brand[]>('/brands'),
    ]);

    setCustomer(customerRes.data);
    setBrands(brandsRes.data);
    setBrandId((prev) => prev || brandsRes.data[0]?.id || '');
  }, [customerId]);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const [customerRes, brandsRes] = await Promise.all([
          api.get<Customer>(`/users/${customerId}`),
          api.get<Brand[]>('/brands'),
        ]);

        if (active) {
          setCustomer(customerRes.data);
          setBrands(brandsRes.data);
          setBrandId((prev) => prev || brandsRes.data[0]?.id || '');
          setError('');
        }
      } catch {
        if (active) {
          setError('Unable to load customer details.');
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
  }, [customerId]);

  const applyRecommendedPlan = (
    assessment: Customer['assessments'][number],
  ) => {
    if (!assessment.recommendedPlan) return;
    setBrandId(assessment.brandId);
    setPlanTitle(assessment.recommendedPlan.title);
    setPlanDescription(assessment.recommendedPlan.rationale);
    setDurationDays(assessment.recommendedPlan.durationDays);
    setSuggestedTasksToCreate(
      assessment.recommendedPlan.suggestedTasks ?? [],
    );
    setPlanError('');
    setPlanSuccess(
      'Loaded recommended plan template below. Review and click Assign Care Plan.',
    );
  };

  const handleCreateCarePlan = async (event: FormEvent) => {
    event.preventDefault();
    if (!brandId) {
      setPlanError('Please select a brand (create one in the Brands tab first).');
      return;
    }

    setPlanError('');
    setPlanSuccess('');
    setCreatingPlan(true);

    try {
      const planRes = await api.post<{ id: string }>('/care-plans', {
        userId: customerId,
        brandId,
        title: planTitle.trim(),
        description: planDescription.trim() || undefined,
        durationDays: Number(durationDays),
      });

      if (suggestedTasksToCreate.length > 0) {
        await Promise.all(
          suggestedTasksToCreate.map((task) =>
            api.post('/routines', {
              carePlanId: planRes.data.id,
              title: task.title,
              description: task.description,
              dayNumber: task.dayNumber,
              timeOfDay: task.timeOfDay,
            }),
          ),
        );
      }

      const addedCount = suggestedTasksToCreate.length;
      setPlanTitle('');
      setPlanDescription('');
      setDurationDays(30);
      setSuggestedTasksToCreate([]);
      setPlanSuccess(
        addedCount > 0
          ? `Care plan assigned with ${addedCount} suggested routine tasks.`
          : 'Care plan created and assigned.',
      );
      await refreshData();
    } catch (err) {
      setPlanError(getApiErrorMessage(err, 'Failed to create care plan.'));
    } finally {
      setCreatingPlan(false);
    }
  };

  const openTaskForm = (carePlanId: string) => {
    setActivePlanFormId(carePlanId);
    setTaskTitle('');
    setTaskDescription('');
    setTaskDayNumber(1);
    setTaskTimeOfDay('MORNING');
    setTaskError('');
  };

  const handleCreateTask = async (event: FormEvent, carePlanId: string) => {
    event.preventDefault();
    setTaskError('');
    setCreatingTask(true);

    try {
      await api.post('/routines', {
        carePlanId,
        title: taskTitle.trim(),
        description: taskDescription.trim() || undefined,
        dayNumber: Number(taskDayNumber),
        timeOfDay: taskTimeOfDay,
      });

      setActivePlanFormId(null);
      await refreshData();
    } catch (err) {
      setTaskError(getApiErrorMessage(err, 'Failed to add routine task.'));
    } finally {
      setCreatingTask(false);
    }
  };

  if (loading) return <p>Loading customer details...</p>;

  if (error || !customer) {
    return (
      <section>
        <button onClick={onBack} style={secondaryButtonStyle}>
          ← Back to Customers
        </button>
        <p className="error-message">{error || 'Customer not found.'}</p>
      </section>
    );
  }

  return (
    <section>
      <button onClick={onBack} style={secondaryButtonStyle}>
        ← Back to Customers
      </button>

      <h2 style={{ marginTop: '16px' }}>Customer Details</h2>

      <div style={cardStyle}>
        <h3 style={{ marginTop: 0 }}>Profile Information</h3>
        <p><strong>Name:</strong> {customer.name}</p>
        <p><strong>Email:</strong> {customer.email}</p>
        <p>
          <strong>Joined:</strong>{' '}
          {new Date(customer.createdAt).toLocaleDateString()}
        </p>
      </div>

      <div style={cardStyle}>
        <h3 style={{ marginTop: 0 }}>Assign New Care Plan</h3>

        {brands.length === 0 ? (
          <p>No active brands available. Create a brand in the Brands tab first.</p>
        ) : (
          <form onSubmit={handleCreateCarePlan}>
            <div style={fieldRowStyle}>
              <div>
                <label style={labelStyle}>Brand</label>
                <select
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  required
                  style={inputStyle}
                >
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={labelStyle}>Duration (days)</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value))}
                  required
                  style={inputStyle}
                />
              </div>
            </div>

            <label style={labelStyle}>Plan Title</label>
            <input
              type="text"
              placeholder="e.g. 30-Day Stress & Sleep Recovery"
              value={planTitle}
              onChange={(e) => setPlanTitle(e.target.value)}
              required
              style={inputStyle}
            />

            <label style={labelStyle}>Description (optional)</label>
            <input
              type="text"
              placeholder="Summary of care goals and routine structure"
              value={planDescription}
              onChange={(e) => setPlanDescription(e.target.value)}
              style={inputStyle}
            />

            {suggestedTasksToCreate.length > 0 && (
              <p style={{ fontSize: '12px', color: '#1d4ed8', marginTop: 0 }}>
                Will also auto-add {suggestedTasksToCreate.length} suggested Day 1
                routine tasks from the assessment recommendation.
              </p>
            )}

            {planError && <p className="error-message">{planError}</p>}
            {planSuccess && <p style={successStyle}>{planSuccess}</p>}

            <button
              type="submit"
              disabled={creatingPlan}
              style={primaryButtonStyle}
            >
              {creatingPlan ? 'Assigning...' : 'Assign Care Plan'}
            </button>
          </form>
        )}
      </div>

      <div style={cardStyle}>
        <h3 style={{ marginTop: 0 }}>
          Assessments ({customer.assessments.length})
        </h3>

        {customer.assessments.length === 0 ? (
          <p>No assessments submitted.</p>
        ) : (
          customer.assessments.map((assessment) => (
            <div key={assessment.id} style={itemStyle}>
              <div style={planHeaderStyle}>
                <div>
                  <p style={{ margin: '0 0 4px' }}>
                    <strong>Brand:</strong> {assessment.brand.name} ·{' '}
                    <strong>Status:</strong> {assessment.status} ·{' '}
                    <strong>Submitted:</strong>{' '}
                    {new Date(assessment.submittedAt).toLocaleDateString()}
                  </p>
                  <p style={{ margin: '4px 0' }}>
                    <strong>Risk Score:</strong> {assessment.score}/100 (
                    {assessment.severity})
                  </p>
                  {assessment.rootCauses && assessment.rootCauses.length > 0 && (
                    <p style={{ margin: '4px 0', color: '#475569' }}>
                      <strong>Root Causes:</strong>{' '}
                      {assessment.rootCauses.join(', ')}
                    </p>
                  )}
                </div>

                {assessment.recommendedPlan && (
                  <button
                    type="button"
                    onClick={() => applyRecommendedPlan(assessment)}
                    style={secondaryButtonStyle}
                  >
                    Use Recommended Plan
                  </button>
                )}
              </div>

              {assessment.recommendedPlan && (
                <div style={nestedFormStyle}>
                  <p style={{ margin: '0 0 4px' }}>
                    <strong>Recommended Plan:</strong>{' '}
                    {assessment.recommendedPlan.title} (
                    {assessment.recommendedPlan.durationDays} days)
                  </p>
                  <p style={{ margin: 0, color: '#64748b', fontSize: '13px' }}>
                    {assessment.recommendedPlan.rationale}
                  </p>
                </div>
              )}

              <p style={{ marginBottom: '6px' }}>
                <strong>Answers:</strong>
              </p>
              <pre style={{ whiteSpace: 'pre-wrap' }}>
                {JSON.stringify(assessment.answers, null, 2)}
              </pre>
            </div>
          ))
        )}
      </div>

      <div style={cardStyle}>
        <h3 style={{ marginTop: 0 }}>
          Care Plans ({customer.carePlans.length})
        </h3>

        {customer.carePlans.length === 0 ? (
          <p>No care plans assigned.</p>
        ) : (
          customer.carePlans.map((plan) => (
            <div key={plan.id} style={itemStyle}>
              <div style={planHeaderStyle}>
                <div>
                  <h4 style={{ margin: '0 0 6px' }}>{plan.title}</h4>
                  <p style={{ margin: '2px 0' }}>
                    <strong>Brand:</strong> {plan.brand.name} ·{' '}
                    <strong>Status:</strong> {plan.status} ·{' '}
                    <strong>Duration:</strong> {plan.durationDays} days
                  </p>
                  {plan.description && (
                    <p style={{ margin: '4px 0', color: '#64748b' }}>
                      {plan.description}
                    </p>
                  )}
                </div>

                {plan.status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() =>
                      activePlanFormId === plan.id
                        ? setActivePlanFormId(null)
                        : openTaskForm(plan.id)
                    }
                    style={secondaryButtonStyle}
                  >
                    {activePlanFormId === plan.id
                      ? 'Cancel'
                      : '+ Add Routine Task'}
                  </button>
                )}
              </div>

              {activePlanFormId === plan.id && (
                <form
                  onSubmit={(e) => handleCreateTask(e, plan.id)}
                  style={nestedFormStyle}
                >
                  <div style={fieldRowStyle}>
                    <div>
                      <label style={labelStyle}>Task Title</label>
                      <input
                        type="text"
                        placeholder="e.g. Morning Hydration"
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        required
                        style={inputStyle}
                      />
                    </div>

                    <div>
                      <label style={labelStyle}>
                        Day Number (1–{plan.durationDays})
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={plan.durationDays}
                        value={taskDayNumber}
                        onChange={(e) =>
                          setTaskDayNumber(Number(e.target.value))
                        }
                        required
                        style={inputStyle}
                      />
                    </div>

                    <div>
                      <label style={labelStyle}>Time of Day</label>
                      <select
                        value={taskTimeOfDay}
                        onChange={(e) =>
                          setTaskTimeOfDay(
                            e.target.value as
                              | 'MORNING'
                              | 'AFTERNOON'
                              | 'EVENING',
                          )
                        }
                        style={inputStyle}
                      >
                        <option value="MORNING">MORNING</option>
                        <option value="AFTERNOON">AFTERNOON</option>
                        <option value="EVENING">EVENING</option>
                      </select>
                    </div>
                  </div>

                  <label style={labelStyle}>Description (optional)</label>
                  <input
                    type="text"
                    placeholder="Instructions for the customer"
                    value={taskDescription}
                    onChange={(e) => setTaskDescription(e.target.value)}
                    style={inputStyle}
                  />

                  {taskError && <p className="error-message">{taskError}</p>}

                  <button
                    type="submit"
                    disabled={creatingTask}
                    style={primaryButtonStyle}
                  >
                    {creatingTask ? 'Adding...' : 'Save Routine Task'}
                  </button>
                </form>
              )}

              <p style={{ marginTop: '14px' }}>
                <strong>Routine Tasks ({plan.routineTasks.length}):</strong>
              </p>

              {plan.routineTasks.length === 0 ? (
                <p style={{ color: '#64748b' }}>No routine tasks added yet.</p>
              ) : (
                plan.routineTasks.map((task) => (
                  <div key={task.id} style={itemStyle}>
                    <p style={{ margin: '0 0 4px' }}>
                      <strong>{task.title}</strong>
                    </p>
                    {task.description && (
                      <p style={{ margin: '0 0 4px', color: '#64748b' }}>
                        {task.description}
                      </p>
                    )}
                    <p style={{ margin: 0 }}>
                      Day {task.dayNumber} · {task.timeOfDay} · Completions:{' '}
                      {
                        task.completions.filter(
                          (completion) => completion.isCompleted,
                        ).length
                      }
                    </p>
                  </div>
                ))
              )}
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

const planHeaderStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  gap: '12px',
  flexWrap: 'wrap',
};

const nestedFormStyle: React.CSSProperties = {
  marginTop: '14px',
  padding: '14px',
  background: '#f8fafc',
  border: '1px solid #e2e8f0',
  borderRadius: '10px',
};

const fieldRowStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
  gap: '12px',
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
  padding: '9px 11px',
  marginBottom: '12px',
  border: '1px solid #dbe2ea',
  borderRadius: '8px',
  background: 'white',
};

const primaryButtonStyle: React.CSSProperties = {
  padding: '9px 16px',
  border: 'none',
  borderRadius: '8px',
  background: '#2563eb',
  color: 'white',
  fontWeight: 600,
};

const secondaryButtonStyle: React.CSSProperties = {
  padding: '8px 14px',
  border: '1px solid #dbe2ea',
  borderRadius: '8px',
  background: 'white',
  color: '#334155',
  fontWeight: 600,
};

const successStyle: React.CSSProperties = {
  padding: '10px 14px',
  color: '#15803d',
  background: '#f0fdf4',
  border: '1px solid #bbf7d0',
  borderRadius: '8px',
};

export default CustomerDetails;
