import type {
  AdherenceSummary,
  AssessmentInput,
  AssessmentResult,
  AssistantAskResponse,
  BrandItem,
  RoutineTaskItem,
  WeeklyAdherenceResponse,
} from '../types/api';

const BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ||
  'http://localhost:3000';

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

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const text = await response.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : null;

  if (!response.ok) {
    const rawMsg = data?.message;
    const message = Array.isArray(rawMsg)
      ? rawMsg.join(', ')
      : typeof rawMsg === 'string'
        ? rawMsg
        : 'Request failed';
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
