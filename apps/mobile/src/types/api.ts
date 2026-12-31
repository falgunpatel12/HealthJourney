export type TimeOfDay = 'MORNING' | 'AFTERNOON' | 'EVENING';
export type RoutineRecurrence = 'ONCE' | 'DAILY' | 'WEEKLY';

export interface RoutineTaskItem {
  id: string;
  carePlanId: string;
  title: string;
  description: string | null;
  dayNumber: number;
  endDay?: number | null;
  recurrence?: RoutineRecurrence;
  timeOfDay: TimeOfDay;
  carePlan: {
    title: string;
    durationDays: number;
    brand: {
      name: string;
    };
  };
  completions: {
    isCompleted: boolean;
    completedDate: string;
  }[];
}

export interface AdherenceSummary {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  adherenceRate: number;
}

export interface DailyProgressItem extends AdherenceSummary {
  date: string;
}

export interface WeeklyAdherenceResponse {
  period: string;
  startDate: string;
  endDate: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  adherenceRate: number;
  today: DailyProgressItem;
  dailyProgress: DailyProgressItem[];
}

export interface BrandItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface AssessmentInput {
  brandId: string;
  answers: {
    sleepHours: number;
    stressLevel: 'low' | 'moderate' | 'high';
    hairFallStage: 'mild' | 'moderate' | 'severe';
    dietQuality: 'balanced' | 'irregular' | 'poor';
    scalpCondition?: 'normal' | 'dry' | 'oily' | 'dandruff';
    notes?: string;
  };
}

export interface AssessmentResult {
  id: string;
  score: number;
  severity: 'LOW' | 'MODERATE' | 'HIGH';
  rootCauses?: string[] | null;
  explanation?: string | null;
  recommendedPlan?: {
    title: string;
    durationDays: number;
    rationale: string;
  } | null;
  brand?: {
    name: string;
    slug: string;
  };
}

export interface AssistantAskResponse {
  answer: string;
  sources: { title: string; source: string }[];
  disclaimer: string;
  outcome: 'ANSWERED' | 'RED_FLAG' | 'NO_RELEVANT_SOURCES' | 'PROVIDER_FALLBACK';
}

export type MessageRole = 'USER' | 'ASSISTANT';
export type MessageStatus = 'COMPLETED' | 'FALLBACK' | 'FAILED';
export type AssistantOutcome =
  | 'ANSWERED'
  | 'RED_FLAG'
  | 'NO_RELEVANT_SOURCES'
  | 'PROVIDER_FALLBACK';

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ConversationSource {
  documentId?: string;
  chunkId?: string;
  title: string;
  source: string;
  topic?: string;
  excerpt?: string;
}

export interface ConversationLastMessage {
  id: string;
  role: MessageRole;
  preview: string;
  status: MessageStatus;
  createdAt: string;
}

export interface ConversationBase {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary extends ConversationBase {
  messageCount: number;
  lastMessage: ConversationLastMessage | null;
}

export interface ConversationListResponse {
  data: ConversationSummary[];
  meta: PaginationMeta;
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  outcome?: AssistantOutcome | null;
  sources?: ConversationSource[] | null;
  disclaimer?: string | null;
  provider?: string | null;
  model?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  latencyMs?: number | null;
  errorCode?: string | null;
  triageLevel?: 'urgent' | 'boundary' | null;
  clientMessageId?: string | null;
  createdAt: string;
}

export interface ConversationDetailResponse extends ConversationBase {
  messages: {
    data: ConversationMessage[];
    meta: PaginationMeta;
  };
}

export interface SendMessageInput {
  content: string;
  clientMessageId?: string;
}

export interface SendMessageResponse {
  conversation: ConversationBase;
  userMessage: ConversationMessage;
  assistantMessage: ConversationMessage;
  replayed: boolean;
}

export interface DeleteConversationResponse {
  deleted: boolean;
  id: string;
}
