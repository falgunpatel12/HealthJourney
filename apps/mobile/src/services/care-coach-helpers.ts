import type {
  ConversationBase,
  ConversationMessage,
  ConversationSummary,
  SendMessageResponse,
} from '../types/api';

export const SUGGESTED_PROMPTS = [
  'Explain my latest assessment.',
  'What should I focus on today?',
  'How is my routine progress?',
  'Help me understand my care plan.',
] as const;

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_CONVERSATION_TITLE_LENGTH = 120;

export interface PendingSubmission {
  content: string;
  clientMessageId: string;
}

export type ClassifiedCoachErrorKind =
  | 'unauthorized'
  | 'not_found'
  | 'conflict'
  | 'unavailable'
  | 'timeout'
  | 'validation'
  | 'rate_limit'
  | 'network'
  | 'unknown';

export interface ClassifiedCoachError {
  kind: ClassifiedCoachErrorKind;
  message: string;
  shouldLogout: boolean;
  retryable: boolean;
  rotateClientMessageId: boolean;
}

export function generateClientMessageId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `m-${ts}-${rand}`;
}

/**
 * Reuse the existing clientMessageId when retrying the exact same draft content;
 * otherwise allocate a fresh idempotency key.
 */
export function preparePendingSubmission(
  currentPending: PendingSubmission | null,
  rawContent: string,
  idFactory: () => string = generateClientMessageId,
): PendingSubmission {
  const content = rawContent.trim();
  if (currentPending && currentPending.content === content) {
    return currentPending;
  }
  return {
    content,
    clientMessageId: idFactory(),
  };
}

export function classifyCoachError(error: unknown): ClassifiedCoachError {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status: unknown }).status)
      : undefined;
  const rawMessage =
    error instanceof Error && error.message.trim() ? error.message.trim() : '';

  if (status === 401) {
    return {
      kind: 'unauthorized',
      message: 'Your session has expired. Please sign in again.',
      shouldLogout: true,
      retryable: false,
      rotateClientMessageId: false,
    };
  }

  if (status === 404) {
    return {
      kind: 'not_found',
      message: 'This conversation is no longer available.',
      shouldLogout: false,
      retryable: false,
      rotateClientMessageId: true,
    };
  }

  if (status === 409) {
    const failedPrior = rawMessage.toLowerCase().includes('failed');
    return {
      kind: 'conflict',
      message: failedPrior
        ? 'The previous attempt failed. Tap Retry to send again.'
        : 'This message is still being processed. Please wait a moment and tap Retry.',
      shouldLogout: false,
      retryable: true,
      rotateClientMessageId: failedPrior,
    };
  }

  if (status === 429) {
    return {
      kind: 'rate_limit',
      message:
        'You have reached the message limit for this minute. Please wait briefly and try again.',
      shouldLogout: false,
      retryable: true,
      rotateClientMessageId: false,
    };
  }

  if (status === 503) {
    return {
      kind: 'unavailable',
      message:
        'AI Care Coach is temporarily unavailable. Your message was not lost—please retry shortly.',
      shouldLogout: false,
      retryable: true,
      rotateClientMessageId: false,
    };
  }

  if (status === 408) {
    return {
      kind: 'timeout',
      message:
        'The request timed out. Tap Retry to safely check or resend this message.',
      shouldLogout: false,
      retryable: true,
      rotateClientMessageId: false,
    };
  }

  if (status === 400) {
    return {
      kind: 'validation',
      message: rawMessage || 'Please check your message and try again.',
      shouldLogout: false,
      retryable: false,
      rotateClientMessageId: true,
    };
  }

  if (status === 0) {
    return {
      kind: 'network',
      message:
        'Unable to reach HealthJourney server. Check your connection and tap Retry.',
      shouldLogout: false,
      retryable: true,
      rotateClientMessageId: false,
    };
  }

  return {
    kind: 'unknown',
    message: rawMessage || 'Something went wrong. Please try again.',
    shouldLogout: false,
    retryable: true,
    rotateClientMessageId: false,
  };
}

export function mergeMessagesChronologically(
  existing: ConversationMessage[],
  incoming: ConversationMessage[],
): ConversationMessage[] {
  const byId = new Map<string, ConversationMessage>();
  for (const msg of existing) {
    byId.set(msg.id, msg);
  }
  for (const msg of incoming) {
    byId.set(msg.id, msg);
  }

  return [...byId.values()].sort((a, b) => {
    const timeDiff =
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
}

export function applySendMessageResponse(
  existingMessages: ConversationMessage[],
  existingConversations: ConversationSummary[],
  response: SendMessageResponse,
): {
  messages: ConversationMessage[];
  conversations: ConversationSummary[];
} {
  const messages = mergeMessagesChronologically(existingMessages, [
    response.userMessage,
    response.assistantMessage,
  ]);

  const previous = existingConversations.find(
    (c) => c.id === response.conversation.id,
  );
  const messageCount = previous
    ? response.replayed
      ? previous.messageCount
      : Math.max(previous.messageCount + 2, messages.length)
    : messages.length;

  const previewText = response.assistantMessage.content
    .replace(/\s+/g, ' ')
    .trim();
  const preview =
    previewText.length <= 120
      ? previewText
      : `${previewText.slice(0, 119).trimEnd()}…`;

  const updatedSummary: ConversationSummary = {
    ...response.conversation,
    messageCount,
    lastMessage: {
      id: response.assistantMessage.id,
      role: response.assistantMessage.role,
      preview,
      status: response.assistantMessage.status,
      createdAt: response.assistantMessage.createdAt,
    },
  };

  const conversations = upsertConversationSummary(
    existingConversations,
    updatedSummary,
  );

  return { messages, conversations };
}

export function upsertConversationSummary(
  list: ConversationSummary[],
  item: ConversationSummary | ConversationBase,
): ConversationSummary[] {
  const existing = list.find((c) => c.id === item.id);
  const summary: ConversationSummary =
    'messageCount' in item
      ? item
      : {
          ...item,
          messageCount: existing?.messageCount ?? 0,
          lastMessage: existing?.lastMessage ?? null,
        };

  const filtered = list.filter((c) => c.id !== summary.id);
  return [summary, ...filtered].sort((a, b) => {
    const timeDiff =
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  });
}

export function formatConversationUpdatedTime(
  iso: string,
  now: Date = new Date(),
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24 && date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatMessageTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function validateConversationTitle(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Please enter a conversation title.';
  if (trimmed.length > MAX_CONVERSATION_TITLE_LENGTH) {
    return `Title must be ${MAX_CONVERSATION_TITLE_LENGTH} characters or fewer.`;
  }
  return null;
}

export type AssistantPresentationTier =
  | 'urgent'
  | 'boundary'
  | 'failed'
  | 'fallback'
  | 'offline'
  | 'standard';

export interface AssistantMessagePresentation {
  tier: AssistantPresentationTier;
  badgeLabel: string;
  calloutTitle?: string;
  isAlert: boolean;
  accessibilitySummary: string;
}

const URGENT_ERROR_CODES = new Set([
  'self_harm',
  'medical_emergency',
  'severe_allergic_reaction',
  'overdose_or_poisoning',
]);

const URGENT_CONTENT_CUE =
  /\b(tele-manas|14416|1-800-891-4416|findahelpline\.com|call 112|emergency services immediately|nearest emergency department|poison control)\b/i;

/**
 * Classifies an assistant message for visual and screen-reader presentation,
 * separating urgent emergency/crisis warnings from routine care boundaries and technical failures.
 * Supports both new triageLevel/errorCode metadata and older persisted payloads.
 */
export function classifyAssistantMessagePresentation(
  message: ConversationMessage,
): AssistantMessagePresentation {
  if (
    message.status === 'FAILED' ||
    message.outcome === 'PROVIDER_FALLBACK'
  ) {
    return {
      tier: 'failed',
      badgeLabel: 'Service Unavailable',
      calloutTitle: 'Temporary technical issue',
      isAlert: false,
      accessibilitySummary: `AI Care Coach service unavailable: ${message.content}`,
    };
  }

  if (message.outcome === 'RED_FLAG') {
    const isUrgent =
      message.triageLevel === 'urgent' ||
      (typeof message.errorCode === 'string' &&
        URGENT_ERROR_CODES.has(message.errorCode)) ||
      (message.status !== 'FALLBACK' && URGENT_CONTENT_CUE.test(message.content));

    if (isUrgent) {
      return {
        tier: 'urgent',
        badgeLabel: 'Urgent Safety',
        calloutTitle: 'Immediate support recommended',
        isAlert: true,
        accessibilitySummary: `Urgent safety guidance from AI Care Coach: ${message.content}`,
      };
    }

    return {
      tier: 'boundary',
      badgeLabel: 'Care Boundary',
      calloutTitle: 'General wellness guidance only',
      isAlert: false,
      accessibilitySummary: `Care boundary notice from AI Care Coach: ${message.content}`,
    };
  }

  if (message.status === 'FALLBACK') {
    return {
      tier: 'fallback',
      badgeLabel: 'Safe Fallback',
      isAlert: false,
      accessibilitySummary: `Safe fallback response from AI Care Coach: ${message.content}`,
    };
  }

  if (message.provider === 'fake') {
    return {
      tier: 'offline',
      badgeLabel: 'Offline Mode',
      isAlert: false,
      accessibilitySummary: `Care Coach offline response: ${message.content}`,
    };
  }

  return {
    tier: 'standard',
    badgeLabel: '',
    isAlert: false,
    accessibilitySummary: `Care Coach said: ${message.content}`,
  };
}

export function getErrorBannerTitle(kind: ClassifiedCoachErrorKind): string {
  switch (kind) {
    case 'network':
      return 'Connection issue';
    case 'timeout':
      return 'Request timed out';
    case 'unavailable':
      return 'Service temporarily unavailable';
    case 'rate_limit':
      return 'Too many requests';
    case 'conflict':
      return 'Duplicate or in-flight request';
    case 'validation':
      return 'Message could not be sent';
    case 'not_found':
      return 'Conversation unavailable';
    case 'unauthorized':
      return 'Session expired';
    default:
      return 'Unable to send message';
  }
}
