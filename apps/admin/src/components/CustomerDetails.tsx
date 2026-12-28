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

type RecurrenceType = 'ONCE' | 'DAILY' | 'WEEKLY';

interface RecommendedTaskTemplate {
  title: string;
  description: string;
  dayNumber: number;
  endDay?: number;
  recurrence?: RecurrenceType;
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
    explanation?: string | null;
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
    status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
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
      endDay: number | null;
      recurrence: RecurrenceType;
      timeOfDay: string;
      isActive: boolean;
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

function severityBadgeClass(severity: 'LOW' | 'MODERATE' | 'HIGH'): string {
  if (severity === 'HIGH') return 'hj-badge hj-badge-danger';
  if (severity === 'MODERATE') return 'hj-badge hj-badge-warn';
  return 'hj-badge hj-badge-success';
}

function timeOfDayBadgeClass(timeOfDay: string): string {
  if (timeOfDay === 'MORNING') return 'hj-badge hj-badge-warn';
  if (timeOfDay === 'AFTERNOON') return 'hj-badge hj-badge-info';
  return 'hj-badge hj-badge-indigo';
}

function formatAnswerLabel(key: string): string {
  const labels: Record<string, string> = {
    sleepHours: 'Sleep Duration',
    stressLevel: 'Stress Level',
    hairFallStage: 'Hair Fall Stage',
    dietQuality: 'Diet Quality',
    scalpCondition: 'Scalp Condition',
    notes: 'Customer Notes',
  };
  return labels[key] ?? key;
}

function formatAnswerValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (key === 'sleepHours') return `${String(value)} hrs / night`;
  return String(value);
}

function CustomerDetails({ customerId, onBack }: CustomerDetailsProps) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  const [activePlanFormId, setActivePlanFormId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskDayNumber, setTaskDayNumber] = useState(1);
  const [taskEndDay, setTaskEndDay] = useState('');
  const [taskRecurrence, setTaskRecurrence] = useState<RecurrenceType>('DAILY');
  const [taskTimeOfDay, setTaskTimeOfDay] = useState<
    'MORNING' | 'AFTERNOON' | 'EVENING'
  >('MORNING');
  const [creatingTask, setCreatingTask] = useState(false);
  const [taskError, setTaskError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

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

  // Single atomic API request — creates plan and suggested tasks in one Prisma transaction.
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
      await api.post('/care-plans', {
        userId: customerId,
        brandId,
        title: planTitle.trim(),
        description: planDescription.trim() || undefined,
        durationDays: Number(durationDays),
        tasks:
          suggestedTasksToCreate.length > 0
            ? suggestedTasksToCreate.map((task) => ({
                title: task.title,
                description: task.description,
                dayNumber: task.dayNumber,
                endDay: task.endDay,
                recurrence: task.recurrence ?? 'DAILY',
                timeOfDay: task.timeOfDay,
              }))
            : undefined,
      });

      const addedCount = suggestedTasksToCreate.length;
      setPlanTitle('');
      setPlanDescription('');
      setDurationDays(30);
      setSuggestedTasksToCreate([]);
      setPlanSuccess(
        addedCount > 0
          ? `Care plan assigned atomically with ${addedCount} recurring routine tasks.`
          : 'Care plan created and assigned.',
      );
      await refreshData();
    } catch (err) {
      setPlanError(getApiErrorMessage(err, 'Failed to create care plan.'));
    } finally {
      setCreatingPlan(false);
    }
  };

  const handlePlanStatus = async (
    planId: string,
    status: 'ACTIVE' | 'PAUSED' | 'COMPLETED',
  ) => {
    setActionMessage('');
    try {
      await api.patch(`/care-plans/${planId}`, { status });
      setActionMessage(`Care plan updated to ${status}.`);
      await refreshData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update care plan.'));
    }
  };

  const handleDeletePlan = async (planId: string) => {
    setActionMessage('');
    try {
      await api.delete(`/care-plans/${planId}`);
      setActionMessage('Care plan deleted.');
      await refreshData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to delete care plan.'));
    }
  };

  const handleToggleTask = async (taskId: string, nextActive: boolean) => {
    setActionMessage('');
    try {
      await api.patch(`/routines/${taskId}`, { isActive: nextActive });
      setActionMessage(
        nextActive ? 'Routine task resumed.' : 'Routine task paused.',
      );
      await refreshData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update routine task.'));
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setActionMessage('');
    try {
      await api.delete(`/routines/${taskId}`);
      setActionMessage('Routine task deleted.');
      await refreshData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to delete routine task.'));
    }
  };

  const openTaskForm = (carePlanId: string) => {
    setActivePlanFormId(carePlanId);
    setTaskTitle('');
    setTaskDescription('');
    setTaskDayNumber(1);
    setTaskEndDay('');
    setTaskRecurrence('DAILY');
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
        endDay: taskEndDay.trim() ? Number(taskEndDay) : undefined,
        recurrence: taskRecurrence,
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
        <button onClick={onBack} className="hj-btn-secondary">
          ← Back to Customers
        </button>
        <p className="error-message">{error || 'Customer not found.'}</p>
      </section>
    );
  }

  return (
    <section>
      <button onClick={onBack} className="hj-btn-secondary">
        ← Back to Customers
      </button>

      {actionMessage && (
        <p className="success-message" style={{ marginTop: '12px' }}>
          {actionMessage}
        </p>
      )}

      <div className="hj-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '16px',
            flexWrap: 'wrap',
          }}
        >
          <div className="hj-avatar-cell">
            <div
              className="hj-avatar-sm"
              style={{ width: '48px', height: '48px', fontSize: '17px' }}
            >
              {customer.name[0]?.toUpperCase() ?? 'C'}
            </div>
            <div>
              <h2
                style={{
                  margin: 0,
                  fontFamily: 'Manrope, sans-serif',
                  fontSize: '20px',
                }}
              >
                {customer.name}
              </h2>
              <p
                style={{
                  margin: '3px 0 0',
                  color: 'var(--hj-ink-muted)',
                  fontSize: '13px',
                }}
              >
                {customer.email} · Joined{' '}
                {new Date(customer.createdAt).toLocaleDateString()}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <span className="hj-badge hj-badge-info">
              {customer.assessments.length} Assessments
            </span>
            <span className="hj-badge hj-badge-success">
              {customer.carePlans.length} Care Plans
            </span>
          </div>
        </div>
      </div>

      <div className="hj-card">
        <h3 className="hj-card-title">Assign Personalized Care Plan</h3>

        {brands.length === 0 ? (
          <p style={{ color: 'var(--hj-ink-muted)' }}>
            No active brands available. Create a brand in the Brands tab first.
          </p>
        ) : (
          <form onSubmit={handleCreateCarePlan}>
            <div className="hj-grid-2">
              <div>
                <label className="hj-label" htmlFor="plan-brand">
                  Brand
                </label>
                <select
                  id="plan-brand"
                  className="hj-select"
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  required
                >
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="hj-label" htmlFor="plan-duration">
                  Duration (days)
                </label>
                <input
                  id="plan-duration"
                  className="hj-input"
                  type="number"
                  min={1}
                  max={365}
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value))}
                  required
                />
              </div>
            </div>

            <label className="hj-label" htmlFor="plan-title">
              Plan Title
            </label>
            <input
              id="plan-title"
              className="hj-input"
              type="text"
              placeholder="e.g. 30-Day Stress & Sleep Recovery"
              value={planTitle}
              onChange={(e) => setPlanTitle(e.target.value)}
              required
            />

            <label className="hj-label" htmlFor="plan-desc">
              Description (optional)
            </label>
            <input
              id="plan-desc"
              className="hj-input"
              type="text"
              placeholder="Summary of care goals and routine structure"
              value={planDescription}
              onChange={(e) => setPlanDescription(e.target.value)}
            />

            {suggestedTasksToCreate.length > 0 && (
              <p className="success-message">
                Will create {suggestedTasksToCreate.length} suggested recurring
                routine tasks atomically with this plan.
              </p>
            )}

            {planError && <p className="error-message">{planError}</p>}
            {planSuccess && <p className="success-message">{planSuccess}</p>}

            <button
              type="submit"
              disabled={creatingPlan}
              className="hj-btn-primary"
            >
              {creatingPlan ? 'Assigning...' : 'Assign Care Plan'}
            </button>
          </form>
        )}
      </div>

      <div className="hj-card">
        <h3 className="hj-card-title">
          Lifestyle Assessments ({customer.assessments.length})
        </h3>

        {customer.assessments.length === 0 ? (
          <p style={{ color: 'var(--hj-ink-muted)' }}>
            No assessments submitted yet.
          </p>
        ) : (
          customer.assessments.map((assessment) => (
            <div key={assessment.id} className="hj-subcard">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <strong>{assessment.brand.name}</strong>
                    <span className={severityBadgeClass(assessment.severity)}>
                      Risk {assessment.score}/100 · {assessment.severity}
                    </span>
                    <span className="hj-badge hj-badge-info">
                      {assessment.status}
                    </span>
                  </div>
                  <p
                    style={{
                      margin: '6px 0 0',
                      fontSize: '12px',
                      color: 'var(--hj-ink-subtle)',
                    }}
                  >
                    Submitted{' '}
                    {new Date(assessment.submittedAt).toLocaleDateString()}
                  </p>
                </div>

                {assessment.recommendedPlan && (
                  <button
                    type="button"
                    onClick={() => applyRecommendedPlan(assessment)}
                    className="hj-btn-primary"
                  >
                    Use Recommended Plan →
                  </button>
                )}
              </div>

              <div className="progress-track" style={{ marginTop: '12px' }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${assessment.score}%`,
                    background:
                      assessment.severity === 'HIGH'
                        ? '#e11d48'
                        : assessment.severity === 'MODERATE'
                          ? '#d97706'
                          : '#16a34a',
                  }}
                />
              </div>

              {assessment.explanation && (
                <p
                  style={{
                    marginTop: '12px',
                    marginBottom: 0,
                    fontSize: '13px',
                    lineHeight: 1.55,
                    color: 'var(--hj-ink)',
                  }}
                >
                  {assessment.explanation}
                </p>
              )}

              {assessment.rootCauses && assessment.rootCauses.length > 0 && (
                <div className="hj-chip-list">
                  {assessment.rootCauses.map((cause) => (
                    <span key={cause} className="hj-chip">
                      {cause}
                    </span>
                  ))}
                </div>
              )}

              <div className="hj-metrics-grid">
                {Object.entries(assessment.answers).map(([key, value]) => (
                  <div key={key} className="hj-metric-tile">
                    <span>{formatAnswerLabel(key)}</span>
                    <strong>{formatAnswerValue(key, value)}</strong>
                  </div>
                ))}
              </div>

              {assessment.recommendedPlan && (
                <div className="hj-recommend-box">
                  <p style={{ margin: '0 0 4px', fontSize: '13px' }}>
                    <strong>Recommended Template:</strong>{' '}
                    {assessment.recommendedPlan.title} (
                    {assessment.recommendedPlan.durationDays} days)
                  </p>
                  <p
                    style={{
                      margin: 0,
                      color: 'var(--hj-ink-muted)',
                      fontSize: '12px',
                    }}
                  >
                    {assessment.recommendedPlan.rationale}
                  </p>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="hj-card">
        <h3 className="hj-card-title">
          Care Plans &amp; Daily Routines ({customer.carePlans.length})
        </h3>

        {customer.carePlans.length === 0 ? (
          <p style={{ color: 'var(--hj-ink-muted)' }}>
            No care plans assigned yet.
          </p>
        ) : (
          customer.carePlans.map((plan) => (
            <div key={plan.id} className="hj-subcard">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <h4 style={{ margin: 0, fontSize: '16px' }}>{plan.title}</h4>
                    <span
                      className={
                        plan.status === 'ACTIVE'
                          ? 'hj-badge hj-badge-success'
                          : plan.status === 'PAUSED'
                            ? 'hj-badge hj-badge-warn'
                            : 'hj-badge hj-badge-info'
                      }
                    >
                      {plan.status}
                    </span>
                  </div>
                  <p
                    style={{
                      margin: '5px 0 0',
                      fontSize: '13px',
                      color: 'var(--hj-ink-muted)',
                    }}
                  >
                    {plan.brand.name} · {plan.durationDays}-day duration
                  </p>
                  {plan.description && (
                    <p
                      style={{
                        margin: '6px 0 0',
                        fontSize: '13px',
                        color: 'var(--hj-ink-muted)',
                      }}
                    >
                      {plan.description}
                    </p>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {plan.status === 'ACTIVE' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          activePlanFormId === plan.id
                            ? setActivePlanFormId(null)
                            : openTaskForm(plan.id)
                        }
                        className="hj-btn-secondary"
                      >
                        {activePlanFormId === plan.id
                          ? 'Cancel'
                          : '+ Add Routine Task'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePlanStatus(plan.id, 'PAUSED')}
                        className="hj-btn-secondary"
                      >
                        Pause
                      </button>
                    </>
                  )}
                  {plan.status === 'PAUSED' && (
                    <button
                      type="button"
                      onClick={() => void handlePlanStatus(plan.id, 'ACTIVE')}
                      className="hj-btn-secondary"
                    >
                      Resume
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeletePlan(plan.id)}
                    className="hj-btn-secondary"
                    style={{ color: 'var(--hj-danger-text)' }}
                  >
                    Delete
                  </button>
                </div>
              </div>

              {activePlanFormId === plan.id && (
                <form
                  onSubmit={(e) => handleCreateTask(e, plan.id)}
                  className="hj-card"
                  style={{ marginTop: '14px', padding: '16px' }}
                >
                  <div className="hj-grid-3">
                    <div>
                      <label className="hj-label">Task Title</label>
                      <input
                        className="hj-input"
                        type="text"
                        placeholder="e.g. Morning Hydration"
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        required
                      />
                    </div>

                    <div>
                      <label className="hj-label">Recurrence</label>
                      <select
                        className="hj-select"
                        value={taskRecurrence}
                        onChange={(e) =>
                          setTaskRecurrence(e.target.value as RecurrenceType)
                        }
                      >
                        <option value="DAILY">DAILY</option>
                        <option value="WEEKLY">WEEKLY</option>
                        <option value="ONCE">ONCE</option>
                      </select>
                    </div>

                    <div>
                      <label className="hj-label">Time of Day</label>
                      <select
                        className="hj-select"
                        value={taskTimeOfDay}
                        onChange={(e) =>
                          setTaskTimeOfDay(
                            e.target.value as
                              | 'MORNING'
                              | 'AFTERNOON'
                              | 'EVENING',
                          )
                        }
                      >
                        <option value="MORNING">MORNING</option>
                        <option value="AFTERNOON">AFTERNOON</option>
                        <option value="EVENING">EVENING</option>
                      </select>
                    </div>
                  </div>

                  <div className="hj-grid-2">
                    <div>
                      <label className="hj-label">
                        Start Day (1–{plan.durationDays})
                      </label>
                      <input
                        className="hj-input"
                        type="number"
                        min={1}
                        max={plan.durationDays}
                        value={taskDayNumber}
                        onChange={(e) =>
                          setTaskDayNumber(Number(e.target.value))
                        }
                        required
                      />
                    </div>

                    <div>
                      <label className="hj-label">
                        End Day (optional, default {plan.durationDays})
                      </label>
                      <input
                        className="hj-input"
                        type="number"
                        min={taskDayNumber}
                        max={plan.durationDays}
                        value={taskEndDay}
                        onChange={(e) => setTaskEndDay(e.target.value)}
                        placeholder={String(plan.durationDays)}
                      />
                    </div>
                  </div>

                  <label className="hj-label">Description (optional)</label>
                  <input
                    className="hj-input"
                    type="text"
                    placeholder="Instructions for the customer"
                    value={taskDescription}
                    onChange={(e) => setTaskDescription(e.target.value)}
                  />

                  {taskError && <p className="error-message">{taskError}</p>}

                  <button
                    type="submit"
                    disabled={creatingTask}
                    className="hj-btn-primary"
                  >
                    {creatingTask ? 'Saving...' : 'Save Routine Task'}
                  </button>
                </form>
              )}

              <p
                style={{
                  marginTop: '14px',
                  marginBottom: '8px',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: 'var(--hj-ink-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                }}
              >
                Routine Tasks ({plan.routineTasks.length})
              </p>

              {plan.routineTasks.length === 0 ? (
                <p style={{ color: 'var(--hj-ink-muted)', fontSize: '13px' }}>
                  No routine tasks added yet.
                </p>
              ) : (
                plan.routineTasks.map((task) => {
                  const completedCount = task.completions.filter(
                    (completion) => completion.isCompleted,
                  ).length;

                  return (
                    <div
                      key={task.id}
                      className="hj-metric-tile"
                      style={{
                        marginTop: '8px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                        flexWrap: 'wrap',
                        opacity: task.isActive ? 1 : 0.65,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <span className={timeOfDayBadgeClass(task.timeOfDay)}>
                            {task.timeOfDay}
                          </span>
                          <span className="hj-chip">{task.recurrence}</span>
                          <strong style={{ display: 'inline', marginTop: 0 }}>
                            {task.title}
                          </strong>
                        </div>
                        {task.description && (
                          <p
                            style={{
                              margin: '4px 0 0',
                              fontSize: '12px',
                              color: 'var(--hj-ink-muted)',
                            }}
                          >
                            {task.description}
                          </p>
                        )}
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span className="hj-chip">
                          Day {task.dayNumber}
                          {task.endDay ? `–${task.endDay}` : `–${plan.durationDays}`}
                        </span>
                        <span
                          className={
                            completedCount > 0
                              ? 'hj-badge hj-badge-success'
                              : 'hj-badge hj-badge-warn'
                          }
                        >
                          {completedCount} completed
                        </span>
                        <button
                          type="button"
                          className="hj-btn-secondary"
                          onClick={() =>
                            void handleToggleTask(task.id, !task.isActive)
                          }
                        >
                          {task.isActive ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          className="hj-btn-secondary"
                          style={{ color: 'var(--hj-danger-text)' }}
                          onClick={() => void handleDeleteTask(task.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}

export default CustomerDetails;
