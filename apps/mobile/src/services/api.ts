import type {
  AdherenceSummary,
  AssessmentInput,
  AssessmentResult,
  AssistantAskResponse,
  BrandItem,
  ConversationBase,
  ConversationDetailResponse,
  ConversationListResponse,
  DeleteConversationResponse,
  RoutineTaskItem,
  SendMessageInput,
  SendMessageResponse,
  WeeklyAdherenceResponse,
} from '../types/api';

const BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ||
  'http://localhost:3000';

const REQUEST_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(
        'Request timed out. Please check your connection and try again.',
        408,
      );
    }
    throw new ApiError(
      'Unable to reach HealthJourney server. Check your network connection.',
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let data: Record<string, unknown> | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const rawMsg = data?.message;
    const message = Array.isArray(rawMsg)
      ? rawMsg.join(', ')
      : typeof rawMsg === 'string'
        ? rawMsg
        : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export function loginUser(email: string, password: string) {
  return request<{ message: string; accessToken: string }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function registerUser(name: string, email: string, password: string) {
  return request<{ message: string }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  });
}

export function getTodayRoutines(token: string) {
  return request<RoutineTaskItem[]>('/routines', { method: 'GET' }, token);
}

export function completeRoutineTask(taskId: string, token: string) {
  return request<{ id: string; isCompleted: boolean }>(
    `/routines/${taskId}/complete`,
    { method: 'PATCH' },
    token,
  );
}

export function getTodayAdherence(token: string) {
  return request<AdherenceSummary>(
    '/analytics/adherence',
    { method: 'GET' },
    token,
  );
}

export function getWeeklyAdherence(token: string) {
  return request<WeeklyAdherenceResponse>(
    '/analytics/weekly-adherence',
    { method: 'GET' },
    token,
  );
}

export function getBrands() {
  return request<BrandItem[]>('/brands', { method: 'GET' });
}

export function submitAssessment(input: AssessmentInput, token: string) {
  return request<AssessmentResult>(
    '/assessments',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function askAssistant(question: string, token: string) {
  return request<AssistantAskResponse>(
    '/assistant/ask',
    {
      method: 'POST',
      body: JSON.stringify({ question }),
    },
    token,
  );
}

export function createConversation(token: string, title?: string) {
  const payload = title?.trim() ? { title: title.trim() } : {};
  return request<ConversationBase>(
    '/assistant/conversations',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export function listConversations(token: string, page = 1, limit = 20) {
  return request<ConversationListResponse>(
    `/assistant/conversations?page=${page}&limit=${limit}`,
    { method: 'GET' },
    token,
  );
}

export function getConversation(
  token: string,
  conversationId: string,
  page = 1,
  limit = 50,
) {
  return request<ConversationDetailResponse>(
    `/assistant/conversations/${encodeURIComponent(conversationId)}?page=${page}&limit=${limit}`,
    { method: 'GET' },
    token,
  );
}

export function renameConversation(
  token: string,
  conversationId: string,
  title: string,
) {
  return request<ConversationBase>(
    `/assistant/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ title: title.trim() }),
    },
    token,
  );
}

export function deleteConversation(token: string, conversationId: string) {
  return request<DeleteConversationResponse>(
    `/assistant/conversations/${encodeURIComponent(conversationId)}`,
    { method: 'DELETE' },
    token,
  );
}

export function sendConversationMessage(
  token: string,
  conversationId: string,
  input: SendMessageInput,
) {
  const body: SendMessageInput = {
    content: input.content.trim(),
    ...(input.clientMessageId
      ? { clientMessageId: input.clientMessageId }
      : {}),
  };

  return request<SendMessageResponse>(
    `/assistant/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    token,
  );
}

export function listCarePlans(token: string) {
  return request<import('../types/api').CarePlanItem[]>(
    '/care-plans',
    { method: 'GET' },
    token,
  );
}

export function getTodayCarePlanActivities(
  token: string,
  carePlanId: string,
) {
  return request<import('../types/api').TodayCarePlanActivitiesResponse>(
    `/care-plans/${encodeURIComponent(carePlanId)}/activities/today`,
    { method: 'GET' },
    token,
  );
}

export function getCarePlanSchedule(token: string, carePlanId: string) {
  return request<import('../types/api').CarePlanScheduleResponse>(
    `/care-plans/${encodeURIComponent(carePlanId)}/schedule`,
    { method: 'GET' },
    token,
  );
}

export function completeCarePlanActivity(
  token: string,
  activityId: string,
  feedback?: string,
) {
  return request<import('../types/api').CarePlanActivityItem>(
    `/care-plans/activities/${encodeURIComponent(activityId)}/complete`,
    {
      method: 'PATCH',
      body: JSON.stringify(feedback?.trim() ? { feedback: feedback.trim() } : {}),
    },
    token,
  );
}

export function skipCarePlanActivity(
  token: string,
  activityId: string,
  feedback?: string,
) {
  return request<import('../types/api').CarePlanActivityItem>(
    `/care-plans/activities/${encodeURIComponent(activityId)}/skip`,
    {
      method: 'PATCH',
      body: JSON.stringify(feedback?.trim() ? { feedback: feedback.trim() } : {}),
    },
    token,
  );
}

export function rescheduleCarePlanActivity(
  token: string,
  activityId: string,
  input: import('../types/api').RescheduleCarePlanActivityInput,
) {
  return request<import('../types/api').CarePlanActivityItem>(
    `/care-plans/activities/${encodeURIComponent(activityId)}/reschedule`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function getCarePlanProgress(token: string, carePlanId: string) {
  return request<import('../types/api').CarePlanProgressResponse>(
    `/care-plans/${encodeURIComponent(carePlanId)}/progress`,
    { method: 'GET' },
    token,
  );
}

export function getCarePlanProgressSummary(token: string) {
  return request<import('../types/api').CarePlanProgressSummaryResponse>(
    '/care-plans/progress/summary',
    { method: 'GET' },
    token,
  );
}

export function submitCarePlanActivityFeedback(
  token: string,
  activityId: string,
  feedbackType: import('../types/api').CarePlanFeedbackType,
  feedback?: string,
) {
  return request<import('../types/api').SubmitActivityFeedbackResponse>(
    `/care-plans/activities/${encodeURIComponent(activityId)}/feedback`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        feedbackType,
        ...(feedback?.trim() ? { feedback: feedback.trim() } : {}),
      }),
    },
    token,
  );
}

export function analyzeCarePlanAdjustments(token: string, carePlanId: string) {
  return request<import('../types/api').AnalyzeAdjustmentsResponse>(
    `/care-plans/${encodeURIComponent(carePlanId)}/adjustments/analyze`,
    { method: 'POST', body: JSON.stringify({}) },
    token,
  );
}

export function listCarePlanAdjustments(token: string, carePlanId: string) {
  return request<import('../types/api').CarePlanAdjustmentItem[]>(
    `/care-plans/${encodeURIComponent(carePlanId)}/adjustments`,
    { method: 'GET' },
    token,
  );
}

export function acceptCarePlanAdjustment(
  token: string,
  adjustmentId: string,
  decisionNote?: string,
) {
  return request<{ adjustment: import('../types/api').CarePlanAdjustmentItem; updatedActivitiesCount: number }>(
    `/care-plans/adjustments/${encodeURIComponent(adjustmentId)}/accept`,
    {
      method: 'PATCH',
      body: JSON.stringify(
        decisionNote?.trim() ? { decisionNote: decisionNote.trim() } : {},
      ),
    },
    token,
  );
}

export function rejectCarePlanAdjustment(
  token: string,
  adjustmentId: string,
  decisionNote?: string,
) {
  return request<{ adjustment: import('../types/api').CarePlanAdjustmentItem; updatedActivitiesCount: number }>(
    `/care-plans/adjustments/${encodeURIComponent(adjustmentId)}/reject`,
    {
      method: 'PATCH',
      body: JSON.stringify(
        decisionNote?.trim() ? { decisionNote: decisionNote.trim() } : {},
      ),
    },
    token,
  );
}

export function generateCarePlan(
  token: string,
  input: { goal?: string; durationDays?: number; clientRequestId?: string },
) {
  return request<import('../types/api').GenerateCarePlanResponse>(
    '/care-plans/generate',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function regenerateCarePlan(
  token: string,
  carePlanId: string,
  input: { confirmReplace: boolean; goal?: string; durationDays?: number },
) {
  return request<import('../types/api').GenerateCarePlanResponse>(
    `/care-plans/${encodeURIComponent(carePlanId)}/regenerate`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function generateCarePlanRecommendations(
  token: string,
  input: { goals?: string[]; preferredCategories?: import('../types/api').CarePlanActivityCategory[] },
) {
  return request<import('../types/api').RecommendationsResponse>(
    '/care-plans/recommendations',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function listCarePlanRecommendations(token: string) {
  return request<import('../types/api').RecommendationsResponse>(
    '/care-plans/recommendations',
    { method: 'GET' },
    token,
  );
}

export function listReminderSchedules(token: string) {
  return request<import('../types/api').ReminderScheduleItem[]>(
    '/notifications/reminders',
    { method: 'GET' },
    token,
  );
}

export function getSuggestedReminderTimes(token: string) {
  return request<import('../types/api').SuggestedReminderTimesResponse>(
    '/notifications/reminders/suggestions',
    { method: 'GET' },
    token,
  );
}

export function createReminderSchedule(
  token: string,
  input: import('../types/api').CreateReminderScheduleInput,
) {
  return request<import('../types/api').ReminderScheduleItem>(
    '/notifications/reminders',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function updateReminderSchedule(
  token: string,
  scheduleId: string,
  input: import('../types/api').UpdateReminderScheduleInput,
) {
  return request<import('../types/api').ReminderScheduleItem>(
    `/notifications/reminders/${encodeURIComponent(scheduleId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function pauseReminderSchedule(token: string, scheduleId: string) {
  return request<import('../types/api').ReminderScheduleItem>(
    `/notifications/reminders/${encodeURIComponent(scheduleId)}/pause`,
    { method: 'PATCH', body: JSON.stringify({}) },
    token,
  );
}

export function resumeReminderSchedule(token: string, scheduleId: string) {
  return request<import('../types/api').ReminderScheduleItem>(
    `/notifications/reminders/${encodeURIComponent(scheduleId)}/resume`,
    { method: 'PATCH', body: JSON.stringify({}) },
    token,
  );
}

export function deleteReminderSchedule(token: string, scheduleId: string) {
  return request<{ deleted: boolean; id: string }>(
    `/notifications/reminders/${encodeURIComponent(scheduleId)}`,
    { method: 'DELETE' },
    token,
  );
}

export function getNotificationPreferences(token: string) {
  return request<import('../types/api').NotificationPreferencesItem>(
    '/notifications/preferences',
    { method: 'GET' },
    token,
  );
}

export function updateNotificationPreferences(
  token: string,
  input: import('../types/api').UpdateNotificationPreferencesInput,
) {
  return request<import('../types/api').NotificationPreferencesItem>(
    '/notifications/preferences',
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
    token,
  );
}

export function listNotifications(
  token: string,
  options: { page?: number; limit?: number; unreadOnly?: boolean } = {},
) {
  const params = new URLSearchParams();
  if (options.page !== undefined) params.set('page', String(options.page));
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.unreadOnly !== undefined) {
    params.set('unreadOnly', String(options.unreadOnly));
  }
  const query = params.toString();
  return request<import('../types/api').NotificationListResponse>(
    `/notifications${query ? `?${query}` : ''}`,
    { method: 'GET' },
    token,
  );
}

export function getUnreadNotificationCount(token: string) {
  return request<import('../types/api').NotificationUnreadCountResponse>(
    '/notifications/unread-count',
    { method: 'GET' },
    token,
  );
}

export function markNotificationRead(token: string, notificationId: string) {
  return request<import('../types/api').NotificationItem>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'PATCH', body: JSON.stringify({}) },
    token,
  );
}

export function markAllNotificationsRead(token: string) {
  return request<import('../types/api').MarkAllNotificationsReadResponse>(
    '/notifications/read-all',
    { method: 'PATCH', body: JSON.stringify({}) },
    token,
  );
}

export function dismissNotification(token: string, notificationId: string) {
  return request<import('../types/api').DismissNotificationResponse>(
    `/notifications/${encodeURIComponent(notificationId)}`,
    { method: 'DELETE' },
    token,
  );
}
