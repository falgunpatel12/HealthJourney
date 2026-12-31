import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AssistantOutcome,
  MessageRole,
  MessageStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AssistantService,
  WELLNESS_DISCLAIMER,
} from './assistant.service';
import { CareContextBuilder } from './context/care-context.builder';
import {
  buildConversationPrompt,
  buildConversationTitle,
  MAX_HISTORY_MESSAGES,
} from './context/care-prompt.builder';
import { DEFAULT_CONVERSATION_TITLE } from './conversations.service';
import type { SendMessageDto } from './dto/send-message.dto';
import {
  KnowledgeRetrievalService,
  type RetrievedKnowledgeChunk,
} from './knowledge/knowledge-retrieval.service';
import { LLM_PROVIDER } from './providers/assistant.tokens';
import { LlmProviderException } from './providers/anthropic-llm.provider';
import type {
  LlmChatMessage,
  LlmGenerateInput,
  LlmProvider,
} from './providers/llm-provider.interface';
import { DeadlineExceededError } from './providers/retry.util';
import { verifyAndSanitizeCitations } from './safety/citation-verifier';
import { validateAssistantOutput } from './safety/output-validator';
import { detectRedFlag } from './safety/red-flag.detector';

export const CONVERSATION_LLM_DEADLINE_MS = 20_000;

export interface KnowledgeCitation {
  documentId: string;
  chunkId: string;
  title: string;
  source: string;
  topic: string;
  excerpt: string;
}

function buildDeduplicatedCitations(
  chunks: RetrievedKnowledgeChunk[],
): KnowledgeCitation[] {
  const seenDocuments = new Set<string>();
  const citations: KnowledgeCitation[] = [];

  for (const chunk of chunks) {
    if (seenDocuments.has(chunk.documentId)) {
      continue;
    }
    seenDocuments.add(chunk.documentId);
    citations.push({
      documentId: chunk.documentId,
      chunkId: chunk.chunkId,
      title: chunk.title,
      source: chunk.source,
      topic: chunk.topic,
      excerpt: chunk.excerpt,
    });
  }

  return citations;
}

const PROVIDER_FAILURE_MESSAGE =
  'I could not generate a response right now because the AI service is temporarily unavailable. Please try again in a moment.';

const CONVERSATION_SELECT = {
  id: true,
  title: true,
  createdAt: true,
  updatedAt: true,
} as const;

const USER_MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  role: true,
  content: true,
  status: true,
  clientMessageId: true,
  createdAt: true,
} as const;

const ASSISTANT_MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  role: true,
  content: true,
  status: true,
  outcome: true,
  sources: true,
  disclaimer: true,
  provider: true,
  model: true,
  inputTokens: true,
  outputTokens: true,
  latencyMs: true,
  createdAt: true,
} as const;

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function isMissingRecordError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === 'P2025' || code === 'P2003';
}

function deriveReplyKey(clientMessageId?: string): string | null {
  return clientMessageId ? `reply:${clientMessageId}` : null;
}

function classifySafeErrorCode(error: unknown): string {
  if (error instanceof LlmProviderException) {
    return error.errorCode;
  }
  if (error instanceof DeadlineExceededError) {
    return 'timeout';
  }
  if (error instanceof Error) {
    if (error.message === 'empty_response') {
      return 'empty_response';
    }
    if (error.message === 'malformed_response') {
      return 'malformed_response';
    }
    if (
      error.name === 'APIConnectionTimeoutError' ||
      error.name === 'AbortError'
    ) {
      return 'timeout';
    }
  }
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : undefined;
  if (status === 429) return 'rate_limit';
  if (status === 408 || status === 504) return 'timeout';
  if (status === 401 || status === 403) return 'auth_error';
  return 'provider_error';
}

@Injectable()
export class ConversationChatService {
  private readonly logger = new Logger(ConversationChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assistantService: AssistantService,
    private readonly careContextBuilder: CareContextBuilder,
    private readonly knowledgeRetrievalService: KnowledgeRetrievalService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
  ) {}

  private async invokeLlmWithDeadline(input: LlmGenerateInput) {
    const deadlineMs = input.deadlineMs ?? CONVERSATION_LLM_DEADLINE_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new DeadlineExceededError());
        }, deadlineMs);
        if (typeof timer === 'object' && typeof timer.unref === 'function') {
          timer.unref();
        }
      });

      return await Promise.race([this.llm.generateText(input), timeoutPromise]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  async sendMessage(
    conversationId: string,
    userId: string,
    dto: SendMessageDto,
  ) {
    const startMs = Date.now();
    const content = dto.content.trim().replace(/\s+/g, ' ');
    const clientMessageId = dto.clientMessageId?.trim() || undefined;
    const replyKey = deriveReplyKey(clientMessageId);

    // 1. Verify ownership strictly by (id, userId) -> 404 for missing or foreign conversations.
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      select: CONVERSATION_SELECT,
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    // 2. Claim the user message atomically in PostgreSQL (unique index handles concurrent idempotent retries).
    let userMessage;
    try {
      userMessage = await this.prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: MessageRole.USER,
          content,
          status: MessageStatus.COMPLETED,
          clientMessageId: clientMessageId ?? null,
        },
        select: USER_MESSAGE_SELECT,
      });
    } catch (error) {
      if (clientMessageId && isUniqueViolation(error)) {
        return this.handleIdempotentDuplicate(
          conversation.id,
          userId,
          clientMessageId,
        );
      }
      throw error;
    }

    const nextTitle =
      conversation.title === DEFAULT_CONVERSATION_TITLE
        ? buildConversationTitle(content)
        : undefined;

    // 3. Load bounded chronological history (strictly scoped to verified conversationId)
    //    for multi-turn pre-LLM safety gating before any CareContextBuilder, retrieval, or LLM calls.
    const priorRows = await this.prisma.message.findMany({
      where: {
        conversationId: conversation.id,
        id: { not: userMessage.id },
        status: { not: MessageStatus.FAILED },
        createdAt: { lte: userMessage.createdAt },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_HISTORY_MESSAGES,
      select: {
        role: true,
        content: true,
        sources: true,
      },
    });

    const priorTurnSources: string[] = [];
    for (const row of priorRows) {
      if (Array.isArray(row.sources)) {
        for (const item of row.sources) {
          if (item && typeof item === 'object') {
            const record = item as { source?: unknown; title?: unknown };
            if (typeof record.source === 'string' && record.source.trim()) {
              priorTurnSources.push(record.source.trim());
            }
            if (typeof record.title === 'string' && record.title.trim()) {
              priorTurnSources.push(record.title.trim());
            }
          }
        }
      }
    }

    const history: LlmChatMessage[] = priorRows.reverse().map((row) => ({
      role: row.role === MessageRole.USER ? 'user' : 'assistant',
      content: row.content,
    }));

    // 4. Deterministic pre-LLM multi-turn red-flag gate.
    const redFlag = detectRedFlag(content, { recentMessages: history });
    if (redFlag.triggered) {
      const safeTitle =
        conversation.title === DEFAULT_CONVERSATION_TITLE
          ? redFlag.reason === 'self_harm'
            ? 'Support resources'
            : redFlag.reason === 'medical_emergency' ||
                redFlag.reason === 'severe_allergic_reaction' ||
                redFlag.reason === 'overdose_or_poisoning'
              ? 'Urgent safety guidance'
              : redFlag.reason === 'prompt_injection'
                ? 'Care Coach conversation'
                : 'Safety guidance'
          : undefined;

      const latencyMs = Date.now() - startMs;
      let updatedConversation;
      let assistantMessage;
      try {
        [updatedConversation, assistantMessage] =
          await this.prisma.$transaction([
            this.prisma.conversation.update({
              where: { id: conversation.id },
              data: {
                updatedAt: new Date(),
                ...(safeTitle ? { title: safeTitle } : {}),
              },
              select: CONVERSATION_SELECT,
            }),
            this.prisma.message.create({
              data: {
                conversationId: conversation.id,
                role: MessageRole.ASSISTANT,
                content: redFlag.safeMessage!,
                status: MessageStatus.COMPLETED,
                outcome: AssistantOutcome.RED_FLAG,
                sources: [] as Prisma.InputJsonValue,
                disclaimer: WELLNESS_DISCLAIMER,
                provider: 'safety-gate',
                model: 'red-flag-detector-v2',
                latencyMs,
                errorCode: redFlag.reason ?? 'red_flag',
                clientMessageId: replyKey,
              },
              select: ASSISTANT_MESSAGE_SELECT,
            }),
          ]);
      } catch (persistError) {
        if (isMissingRecordError(persistError)) {
          throw new NotFoundException('Conversation not found');
        }
        throw persistError;
      }

      this.logger.log(
        JSON.stringify({
          event: 'conversation_message',
          outcome: AssistantOutcome.RED_FLAG,
          reason: redFlag.reason,
          triageLevel: redFlag.triageLevel,
          status: MessageStatus.COMPLETED,
          latencyMs,
          replayed: false,
        }),
      );

      return {
        conversation: updatedConversation,
        userMessage,
        assistantMessage,
        replayed: false,
      };
    }

    // 5. Retrieve personal HealthJourney context and run hybrid pgvector retrieval.
    const context = await this.careContextBuilder.build(userId);

    const retrievalResult = await this.knowledgeRetrievalService
      .retrieve(content, { recentMessages: history })
      .catch(() => {
        this.logger.warn(
          JSON.stringify({
            event: 'conversation_retrieval_failed',
          }),
        );
        return {
          results: [] as RetrievedKnowledgeChunk[],
          skipped: false,
          effectiveQuery: content,
        };
      });

    const retrievedChunks = retrievalResult.results;
    const sources = buildDeduplicatedCitations(retrievedChunks);

    // 5. Build escaped, budgeted multi-turn prompt.
    const prompt = buildConversationPrompt({
      context,
      matches: retrievedChunks,
      history,
      userMessage: content,
    });

    // 6. Invoke configured LLM provider (Anthropic when ASSISTANT_ENABLED=true, Fake offline otherwise)
    //    within a bounded request-level wall-clock deadline.
    try {
      const output = await this.invokeLlmWithDeadline({
        systemPrompt: prompt.systemPrompt,
        userPrompt: prompt.userPrompt,
        messages: prompt.messages,
        maxTokens: 450,
        deadlineMs: CONVERSATION_LLM_DEADLINE_MS,
      });

      const trimmedAnswer = output.text?.trim() ?? '';
      if (!trimmedAnswer) {
        throw new Error('empty_response');
      }

      const outputSafety = validateAssistantOutput(trimmedAnswer);
      let isOutputBlocked = !outputSafety.safe;
      let finalContent = isOutputBlocked
        ? outputSafety.safeFallbackMessage!
        : trimmedAnswer;
      let finalSources = isOutputBlocked ? [] : sources;
      let safetyErrorCode = isOutputBlocked
        ? `output_safety:${outputSafety.reason}`
        : null;

      if (!isOutputBlocked) {
        const citationCheck = verifyAndSanitizeCitations({
          answer: trimmedAnswer,
          retrievedSources: sources,
          priorTurnSources,
        });
        finalContent = citationCheck.answer;
        finalSources = citationCheck.verifiedSources;
        if (citationCheck.usedFallback) {
          isOutputBlocked = true;
          safetyErrorCode = 'output_safety:citation_fallback';
        }
      }

      const finalStatus = isOutputBlocked
        ? MessageStatus.FALLBACK
        : MessageStatus.COMPLETED;
      const finalOutcome = isOutputBlocked
        ? AssistantOutcome.RED_FLAG
        : AssistantOutcome.ANSWERED;

      const latencyMs = Date.now() - startMs;
      const [updatedConversation, assistantMessage] =
        await this.prisma.$transaction([
          this.prisma.conversation.update({
            where: { id: conversation.id },
            data: {
              updatedAt: new Date(),
              ...(nextTitle ? { title: nextTitle } : {}),
            },
            select: CONVERSATION_SELECT,
          }),
          this.prisma.message.create({
            data: {
              conversationId: conversation.id,
              role: MessageRole.ASSISTANT,
              content: finalContent,
              status: finalStatus,
              outcome: finalOutcome,
              sources: finalSources as unknown as Prisma.InputJsonValue,
              disclaimer: WELLNESS_DISCLAIMER,
              provider: output.provider ?? null,
              model: output.model ?? null,
              inputTokens:
                typeof output.inputTokens === 'number'
                  ? output.inputTokens
                  : null,
              outputTokens:
                typeof output.outputTokens === 'number'
                  ? output.outputTokens
                  : null,
              latencyMs,
              errorCode: safetyErrorCode,
              clientMessageId: replyKey,
            },
            select: ASSISTANT_MESSAGE_SELECT,
          }),
        ]);

      if (isOutputBlocked) {
        this.logger.warn(
          JSON.stringify({
            event: 'conversation_message_output_blocked',
            outcome: finalOutcome,
            status: finalStatus,
            safetyCode: outputSafety.reason,
            provider: output.provider ?? 'unknown',
            latencyMs,
          }),
        );
      } else {
        this.logger.log(
          JSON.stringify({
            event: 'conversation_message',
            outcome: finalOutcome,
            status: finalStatus,
            provider: output.provider ?? 'unknown',
            latencyMs,
            sourceCount: finalSources.length,
            replayed: false,
          }),
        );
      }

      return {
        conversation: updatedConversation,
        userMessage,
        assistantMessage,
        replayed: false,
      };
    } catch (error) {
      if (isMissingRecordError(error)) {
        throw new NotFoundException('Conversation not found');
      }

      const latencyMs = Date.now() - startMs;
      const errorCode = classifySafeErrorCode(error);

      // Persist paired FAILED status atomically so the conversation never holds misleading partial answers.
      try {
        await this.prisma.$transaction([
          this.prisma.message.update({
            where: { id: userMessage.id },
            data: {
              status: MessageStatus.FAILED,
              errorCode,
            },
          }),
          this.prisma.conversation.update({
            where: { id: conversation.id },
            data: {
              updatedAt: new Date(),
              ...(nextTitle ? { title: nextTitle } : {}),
            },
          }),
          this.prisma.message.create({
            data: {
              conversationId: conversation.id,
              role: MessageRole.ASSISTANT,
              content: PROVIDER_FAILURE_MESSAGE,
              status: MessageStatus.FAILED,
              outcome: AssistantOutcome.PROVIDER_FALLBACK,
              sources: [] as Prisma.InputJsonValue,
              disclaimer: WELLNESS_DISCLAIMER,
              latencyMs,
              errorCode,
              clientMessageId: replyKey,
            },
          }),
        ]);
      } catch (persistError) {
        if (isMissingRecordError(persistError)) {
          throw new NotFoundException('Conversation not found');
        }
        throw persistError;
      }

      this.logger.warn(
        JSON.stringify({
          event: 'conversation_message_failed',
          outcome: AssistantOutcome.PROVIDER_FALLBACK,
          status: MessageStatus.FAILED,
          errorCode,
          latencyMs,
        }),
      );

      throw new ServiceUnavailableException(
        'AI Care Coach is temporarily unavailable. Please try again later.',
      );
    }
  }

  private async handleIdempotentDuplicate(
    conversationId: string,
    userId: string,
    clientMessageId: string,
  ) {
    const replyKey = deriveReplyKey(clientMessageId)!;

    const [conversation, existingUser, existingReply] = await Promise.all([
      this.prisma.conversation.findFirst({
        where: { id: conversationId, userId },
        select: CONVERSATION_SELECT,
      }),
      this.prisma.message.findUnique({
        where: {
          conversationId_clientMessageId: {
            conversationId,
            clientMessageId,
          },
        },
        select: USER_MESSAGE_SELECT,
      }),
      this.prisma.message.findUnique({
        where: {
          conversationId_clientMessageId: {
            conversationId,
            clientMessageId: replyKey,
          },
        },
        select: ASSISTANT_MESSAGE_SELECT,
      }),
    ]);

    if (!conversation || !existingUser) {
      throw new NotFoundException('Conversation not found');
    }

    if (!existingReply) {
      throw new ConflictException(
        'A message with this clientMessageId is already being processed. Please retry shortly.',
      );
    }

    if (existingReply.status === MessageStatus.FAILED) {
      throw new ConflictException(
        'The previous attempt with this clientMessageId failed. Please send your message again with a new clientMessageId.',
      );
    }

    this.logger.log(
      JSON.stringify({
        event: 'conversation_message',
        outcome: existingReply.outcome ?? AssistantOutcome.ANSWERED,
        status: existingReply.status,
        replayed: true,
      }),
    );

    return {
      conversation,
      userMessage: existingUser,
      assistantMessage: existingReply,
      replayed: true,
    };
  }
}
