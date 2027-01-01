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

export type CarePlanStatus = 'ACTIVE' | 'COMPLETED' | 'PAUSED';

export type CarePlanActivityCategory =
  | 'FITNESS'
  | 'HABITS'
  | 'NUTRITION'
  | 'SLEEP'
  | 'STRESS'
  | 'CONSISTENCY'
  | 'HYDRATION'
  | 'MINDFULNESS'
  | 'GENERAL_WELLNESS';

export type CarePlanActivityStatus = 'PENDING' | 'COMPLETED' | 'SKIPPED';

export interface CarePlanActivityItem {
  id: string;
  carePlanId: string;
  title: string;
  description?: string | null;
  category: CarePlanActivityCategory;
  scheduledDate: string;
  scheduledDateKey?: string;
  scheduledTime?: string | null;
  estimatedDuration: number;
  status: CarePlanActivityStatus;
  completedAt?: string | null;
  feedback?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CarePlanItem {
  id: string;
  userId: string;
  title: string;
  description?: string | null;
  goal?: string | null;
  status: CarePlanStatus;
  durationDays: number;
  startDate: string;
  endDate?: string | null;
  isAiGenerated: boolean;
  createdAt: string;
  updatedAt: string;
  activities?: CarePlanActivityItem[];
}

export interface TodayCarePlanActivitiesResponse {
  carePlanId: string;
  date: string;
  timezone: string;
  activities: CarePlanActivityItem[];
}

export interface CarePlanScheduleResponse {
  carePlanId: string;
  title: string;
  status: CarePlanStatus;
  startDate: string;
  endDate?: string | null;
  timezone: string;
  summary: {
    total: number;
    pending: number;
    completed: number;
    skipped: number;
  };
  days: Array<{
    date: string;
    activities: CarePlanActivityItem[];
  }>;
}

export interface RescheduleCarePlanActivityInput {
  scheduledDate: string;
  scheduledTime?: string;
  feedback?: string;
}

export interface CarePlanProgressBucket {
  total: number;
  completed: number;
  skipped: number;
  pending: number;
  completionRate: number;
}

export interface CarePlanCategoryProgressItem extends CarePlanProgressBucket {
  category: CarePlanActivityCategory;
}

export interface CarePlanProgressResponse {
  carePlanId: string;
  title: string;
  status: CarePlanStatus;
  timezone: string;
  asOfDate: string;
  daily: CarePlanProgressBucket & { date: string };
  weekly: CarePlanProgressBucket & { startDate: string; endDate: string };
  monthly: CarePlanProgressBucket & { startDate: string; endDate: string };
  overall: CarePlanProgressBucket;
  streaks: {
    currentStreak: number;
    bestStreak: number;
  };
  byCategory: CarePlanCategoryProgressItem[];
}

export interface CarePlanProgressSummaryResponse {
  timezone: string;
  asOfDate: string;
  totalPlans: number;
  activePlans: number;
  daily: CarePlanProgressBucket & { date: string };
  weekly: CarePlanProgressBucket & { startDate: string; endDate: string };
  monthly: CarePlanProgressBucket & { startDate: string; endDate: string };
  overall: CarePlanProgressBucket;
  streaks: {
    currentStreak: number;
    bestStreak: number;
  };
  byCategory: CarePlanCategoryProgressItem[];
}

export type CarePlanFeedbackType =
  | 'TOO_EASY'
  | 'TOO_DIFFICULT'
  | 'NOT_RELEVANT'
  | 'HELPFUL'
  | 'NOT_HELPFUL';

export type CarePlanAdjustmentStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface CarePlanAdjustmentItem {
  id: string;
  carePlanId: string;
  userId: string;
  triggerPattern: string;
  title: string;
  rationale: string;
  proposedAction: Record<string, unknown>;
  status: CarePlanAdjustmentStatus;
  safetyNotice?: string | null;
  decisionNote?: string | null;
  decidedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubmitActivityFeedbackResponse {
  activity: CarePlanActivityItem;
  safetyAlert: {
    triggered: boolean;
    triageLevel?: string;
    message?: string;
    disclaimer?: string;
  };
}

export interface AnalyzeAdjustmentsResponse {
  carePlanId: string;
  generated: CarePlanAdjustmentItem[];
  safetyAlert: {
    triggered: boolean;
    triageLevel?: string;
    message?: string;
    disclaimer?: string;
  };
}

export interface CarePlanRecommendationItem {
  id: string;
  userId: string;
  title: string;
  category: CarePlanActivityCategory;
  description: string;
  reason: string;
  suggestedDuration?: string | null;
  citations?: Array<{
    title: string;
    source: string;
    topic: string;
  }> | null;
  createdAt: string;
}

export interface RecommendationsResponse {
  recommendations: CarePlanRecommendationItem[];
  disclaimer?: string;
}

export interface GenerateCarePlanResponse {
  carePlan: CarePlanItem;
  replayed: boolean;
  disclaimer?: string;
}

export type ReminderFrequency = 'DAILY' | 'WEEKLY' | 'CUSTOM_DAYS';

export interface ReminderScheduleItem {
  id: string;
  userId: string;
  title: string;
  category: CarePlanActivityCategory;
  frequency: ReminderFrequency;
  reminderTime: string;
  daysOfWeek: number[];
  timezone: string;
  isPaused: boolean;
  lastTriggeredDateKey?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateReminderScheduleInput {
  title: string;
  category?: CarePlanActivityCategory;
  frequency?: ReminderFrequency;
  reminderTime: string;
  daysOfWeek?: number[];
  timezone?: string;
}

export interface UpdateReminderScheduleInput {
  title?: string;
  category?: CarePlanActivityCategory;
  frequency?: ReminderFrequency;
  reminderTime?: string;
  daysOfWeek?: number[];
  timezone?: string;
}

export interface SuggestedReminderTimeItem {
  time: string;
  label: string;
  reason: string;
  isConfirmedSchedule: boolean;
}

export interface SuggestedReminderTimesResponse {
  timezone: string;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
  suggestions: SuggestedReminderTimeItem[];
}

export interface NotificationPreferencesItem {
  id: string;
  pushEnabled: boolean;
  inAppEnabled: boolean;
  activityReminders: boolean;
  adaptiveSuggestions: boolean;
  streakMilestones: boolean;
  weeklySummaries: boolean;
  coachFollowups: boolean;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
  timezone: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateNotificationPreferencesInput {
  pushEnabled?: boolean;
  inAppEnabled?: boolean;
  activityReminders?: boolean;
  adaptiveSuggestions?: boolean;
  streakMilestones?: boolean;
  weeklySummaries?: boolean;
  coachFollowups?: boolean;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
  timezone?: string;
}

export type NotificationType =
  | 'ACTIVITY_REMINDER'
  | 'MISSED_ACTIVITY_NUDGE'
  | 'ADAPTIVE_SUGGESTION'
  | 'STREAK_MILESTONE'
  | 'WEEKLY_SUMMARY'
  | 'COACH_FOLLOWUP'
  | 'SYSTEM_ANNOUNCEMENT';

export type NotificationChannel = 'IN_APP' | 'PUSH' | 'BOTH';

export type NotificationStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'SENT'
  | 'FAILED'
  | 'CANCELLED';

export interface NotificationDeepLink {
  tab?: string;
  view?: string;
  carePlanId?: string;
  activityId?: string;
  conversationId?: string;
  [key: string]: unknown;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  channel: NotificationChannel;
  status: NotificationStatus;
  title: string;
  body: string;
  deepLink?: NotificationDeepLink | null;
  scheduledFor: string;
  sentAt?: string | null;
  readAt?: string | null;
  dismissedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationListResponse {
  data: NotificationItem[];
  unreadCount: number;
  meta: PaginationMeta;
}

export interface NotificationUnreadCountResponse {
  unreadCount: number;
}

export interface MarkAllNotificationsReadResponse {
  updatedCount: number;
  unreadCount: number;
}

export interface DismissNotificationResponse {
  dismissed: boolean;
  id: string;
  dismissedAt: string;
}
