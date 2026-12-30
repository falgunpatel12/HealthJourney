import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EMBEDDING_PROVIDER } from '../providers/assistant.tokens';
import type { EmbeddingProvider } from '../providers/embedding-provider.interface';
import { KNOWLEDGE_EMBEDDING_DIM } from './knowledge-ingestion.service';

export const RETRIEVAL_CONFIG = {
  CANDIDATE_POOL_LIMIT: 24,
  DEFAULT_RESULT_LIMIT: 4,
  MAX_CHUNKS_PER_DOCUMENT: 2,
  DEFAULT_RELEVANCE_THRESHOLD: 0.22,
  SEMANTIC_WEIGHT: 0.65,
  KEYWORD_WEIGHT: 0.2,
  TITLE_TOPIC_WEIGHT: 0.15,
  NEAR_DUPLICATE_JACCARD_THRESHOLD: 0.85,
  MAX_EXCERPT_CHARS: 320,
  MAX_FOLLOWUP_CONTEXT_CHARS: 280,
  MAX_QUERY_CHARS: 1_500,
} as const;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'are',
  'but',
  'not',
  'you',
  'all',
  'can',
  'who',
  'what',
  'how',
  'does',
  'did',
  'with',
  'this',
  'that',
  'from',
  'have',
  'has',
  'was',
  'were',
  'will',
  'would',
  'could',
  'should',
  'about',
  'into',
  'more',
  'less',
  'than',
  'then',
  'just',
  'your',
  'our',
  'their',
  'its',
  'too',
  'very',
  'tell',
  'explain',
  'please',
  'help',
]);

const FOLLOWUP_MARKERS =
  /\b(that|it|this|those|these|them|more|else|second|first|third|previous|above|again|also|evening|morning|afternoon|point|step|detail|details|elaborate)\b/i;

const PERSONAL_RECORD_INTENT_PATTERNS: RegExp[] = [
  /^\s*(show|get|list|view|open|check|what(?:'s| is| are))\s+(?:me\s+)?my\s+(?:progress|adherence|care\s*plan|plan|assessment|score|routine|routines|tasks?|completions?|consultations?|conversations?|history|records?|streak)\b/i,
  /\bmy\s+(?:previous\s+consultations|latest\s+assessment|assessment\s+score|care\s+plan\s+tasks?|today(?:'s)?\s+routines?|weekly\s+progress|adherence\s+rate)\b/i,
  /\bwhat\s+should\s+i\s+focus\s+on\s+today\b/i,
];

const GENERAL_KNOWLEDGE_OVERRIDE_TOPICS =
  /\b(sleep|stress|shedding|hair|scalp|flaking|dandruff|nutrition|protein|iron|diet|wash|oiling|myth|hydration|consistency|doctor|dermatologist|symptom)\b/i;

export interface RetrievalConversationMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface RetrieveKnowledgeOptions {
  limit?: number;
  maxChunksPerDocument?: number;
  minScore?: number;
  candidatePoolLimit?: number;
  recentMessages?: RetrievalConversationMessage[];
}

export interface RetrievedKnowledgeChunk {
  documentId: string;
  slug: string;
  chunkId: string;
  chunkIndex: number;
  heading: string | null;
  title: string;
  source: string;
  topic: string;
  content: string;
  excerpt: string;
  semanticScore: number;
  keywordScore: number;
  titleTopicScore: number;
  finalScore: number;
}

export interface KnowledgeRetrievalResult {
  results: RetrievedKnowledgeChunk[];
  skipped: boolean;
  skipReason?: 'empty_query' | 'personal_record_intent';
  effectiveQuery: string;
}

interface CandidateRow {
  chunkId: string;
  documentId: string;
  chunkIndex: number;
  heading: string | null;
  content: string;
  contentHash: string;
  slug: string;
  title: string;
  source: string;
  topic: string;
  distance: number;
}

@Injectable()
export class KnowledgeRetrievalService {
  private readonly logger = new Logger(KnowledgeRetrievalService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: EmbeddingProvider,
  ) {}

  async retrieve(
    rawQuestion: string,
    options: RetrieveKnowledgeOptions = {},
  ): Promise<KnowledgeRetrievalResult> {
    const rawNormalized = rawQuestion.trim().replace(/\s+/g, ' ');
    if (!rawNormalized) {
      return {
        results: [],
        skipped: true,
        skipReason: 'empty_query',
        effectiveQuery: '',
      };
    }

    const normalizedQuestion = rawNormalized.slice(
      0,
      RETRIEVAL_CONFIG.MAX_QUERY_CHARS,
    );

    if (this.isPersonalRecordOnlyIntent(normalizedQuestion)) {
      return {
        results: [],
        skipped: true,
        skipReason: 'personal_record_intent',
        effectiveQuery: normalizedQuestion,
      };
    }

    const effectiveQuery = this.enrichFollowUpQuery(
      normalizedQuestion,
      options.recentMessages,
    );

    const queryVector = await this.generateValidatedQueryEmbedding(effectiveQuery);
    const vectorLiteral = `[${queryVector.join(',')}]`;
    const candidateLimit = Math.max(
      1,
      options.candidatePoolLimit ?? RETRIEVAL_CONFIG.CANDIDATE_POOL_LIMIT,
    );

    let candidates: CandidateRow[];
    try {
      candidates = await this.prisma.$queryRaw<CandidateRow[]>`
        SELECT
          c."id" AS "chunkId",
          c."documentId" AS "documentId",
          c."chunkIndex" AS "chunkIndex",
          c."heading" AS "heading",
          c."content" AS "content",
          c."contentHash" AS "contentHash",
          d."slug" AS "slug",
          d."title" AS "title",
          d."source" AS "source",
          d."topic" AS "topic",
          (c."embedding" <=> ${vectorLiteral}::vector(512)) AS "distance"
        FROM "KnowledgeChunk" c
        INNER JOIN "KnowledgeDocument" d ON d."id" = c."documentId"
        WHERE d."isActive" = true
          AND d."status" = 'ACTIVE'
          AND c."embedding" IS NOT NULL
        ORDER BY c."embedding" <=> ${vectorLiteral}::vector(512) ASC,
          d."slug" ASC,
          c."chunkIndex" ASC
        LIMIT ${candidateLimit}
      `;
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'knowledge_retrieval_failed',
          reason: 'database_query_error',
        }),
      );
      throw new ServiceUnavailableException(
        'Knowledge retrieval is temporarily unavailable.',
      );
    }

    if (candidates.length === 0) {
      return {
        results: [],
        skipped: false,
        effectiveQuery,
      };
    }

    const queryTokens = this.tokenize(effectiveQuery);
    const minScore =
      options.minScore ?? RETRIEVAL_CONFIG.DEFAULT_RELEVANCE_THRESHOLD;
    const limit = Math.max(
      1,
      options.limit ?? RETRIEVAL_CONFIG.DEFAULT_RESULT_LIMIT,
    );
    const maxPerDoc = Math.max(
      1,
      options.maxChunksPerDocument ?? RETRIEVAL_CONFIG.MAX_CHUNKS_PER_DOCUMENT,
    );

    const scored = candidates
      .map((row) => {
        const rawDistance = Number(row.distance);
        const semanticScore = Number.isFinite(rawDistance)
          ? this.clamp01(1 - rawDistance)
          : 0;
        const keywordScore = this.computeTokenOverlapScore(
          queryTokens,
          `${row.heading ?? ''} ${row.content}`,
        );
        const titleTopicScore = this.computeTokenOverlapScore(
          queryTokens,
          `${row.title} ${row.topic}`,
        );
        const finalScore = Number(
          (
            RETRIEVAL_CONFIG.SEMANTIC_WEIGHT * semanticScore +
            RETRIEVAL_CONFIG.KEYWORD_WEIGHT * keywordScore +
            RETRIEVAL_CONFIG.TITLE_TOPIC_WEIGHT * titleTopicScore
          ).toFixed(6),
        );

        return {
          row,
          semanticScore: Number(semanticScore.toFixed(6)),
          keywordScore: Number(keywordScore.toFixed(6)),
          titleTopicScore: Number(titleTopicScore.toFixed(6)),
          finalScore,
        };
      })
      .filter((item) => item.finalScore >= minScore)
      .sort((a, b) => {
        if (b.finalScore !== a.finalScore) {
          return b.finalScore - a.finalScore;
        }
        if (b.semanticScore !== a.semanticScore) {
          return b.semanticScore - a.semanticScore;
        }
        const slugCmp = a.row.slug.localeCompare(b.row.slug);
        if (slugCmp !== 0) {
          return slugCmp;
        }
        return a.row.chunkIndex - b.row.chunkIndex;
      });

    const selected: RetrievedKnowledgeChunk[] = [];
    const seenHashes = new Set<string>();
    const seenTokenSets: Set<string>[] = [];
    const countsByDoc = new Map<string, number>();

    for (const item of scored) {
      if (selected.length >= limit) {
        break;
      }

      const docCount = countsByDoc.get(item.row.documentId) ?? 0;
      if (docCount >= maxPerDoc) {
        continue;
      }

      if (seenHashes.has(item.row.contentHash)) {
        continue;
      }

      const chunkTokenSet = new Set(this.tokenize(item.row.content));
      const isNearDuplicate = seenTokenSets.some(
        (existingSet) =>
          this.jaccardSimilarity(chunkTokenSet, existingSet) >=
          RETRIEVAL_CONFIG.NEAR_DUPLICATE_JACCARD_THRESHOLD,
      );
      if (isNearDuplicate) {
        continue;
      }

      seenHashes.add(item.row.contentHash);
      seenTokenSets.push(chunkTokenSet);
      countsByDoc.set(item.row.documentId, docCount + 1);

      selected.push({
        documentId: item.row.documentId,
        slug: item.row.slug,
        chunkId: item.row.chunkId,
        chunkIndex: item.row.chunkIndex,
        heading: item.row.heading,
        title: item.row.title,
        source: item.row.source,
        topic: item.row.topic,
        content: item.row.content,
        excerpt: this.buildExcerpt(item.row.content),
        semanticScore: item.semanticScore,
        keywordScore: item.keywordScore,
        titleTopicScore: item.titleTopicScore,
        finalScore: item.finalScore,
      });
    }

    return {
      results: selected,
      skipped: false,
      effectiveQuery,
    };
  }

  private async generateValidatedQueryEmbedding(
    query: string,
  ): Promise<number[]> {
    if (this.embeddingProvider.dimensions !== KNOWLEDGE_EMBEDDING_DIM) {
      this.logger.warn(
        JSON.stringify({
          event: 'knowledge_retrieval_failed',
          reason: 'invalid_provider_dimensions',
        }),
      );
      throw new ServiceUnavailableException(
        'Knowledge retrieval is temporarily unavailable.',
      );
    }

    let vector: number[];
    try {
      vector = await this.embeddingProvider.embedText(query, 'query');
    } catch {
      this.logger.warn(
        JSON.stringify({
          event: 'knowledge_retrieval_failed',
          reason: 'embedding_provider_error',
        }),
      );
      throw new ServiceUnavailableException(
        'Knowledge retrieval is temporarily unavailable.',
      );
    }

    if (
      !Array.isArray(vector) ||
      vector.length !== KNOWLEDGE_EMBEDDING_DIM ||
      !vector.every((value) => typeof value === 'number' && Number.isFinite(value))
    ) {
      this.logger.warn(
        JSON.stringify({
          event: 'knowledge_retrieval_failed',
          reason: 'invalid_embedding_vector',
        }),
      );
      throw new ServiceUnavailableException(
        'Knowledge retrieval is temporarily unavailable.',
      );
    }

    return vector;
  }

  private isPersonalRecordOnlyIntent(question: string): boolean {
    const matchesPersonalPattern = PERSONAL_RECORD_INTENT_PATTERNS.some((re) =>
      re.test(question),
    );
    if (!matchesPersonalPattern) {
      return false;
    }

    return !GENERAL_KNOWLEDGE_OVERRIDE_TOPICS.test(question);
  }

  private enrichFollowUpQuery(
    question: string,
    recentMessages?: RetrievalConversationMessage[],
  ): string {
    if (!recentMessages || recentMessages.length === 0) {
      return question;
    }

    const words = question.split(/\s+/).filter(Boolean);
    const isShortFollowUp =
      words.length <= 8 || FOLLOWUP_MARKERS.test(question);
    if (!isShortFollowUp) {
      return question;
    }

    // Walk backward from the most recent messages, picking at most 1 user turn and 1 assistant turn
    // from the active topic, bounded to MAX_FOLLOWUP_CONTEXT_CHARS and excluding personal record queries.
    const contextSnippets: string[] = [];
    let totalChars = 0;

    for (let i = recentMessages.length - 1; i >= 0; i -= 1) {
      if (contextSnippets.length >= 2) {
        break;
      }

      const msg = recentMessages[i];
      const cleaned = msg.content.trim().replace(/\s+/g, ' ');
      if (!cleaned) {
        continue;
      }

      if (msg.role === 'user' && this.isPersonalRecordOnlyIntent(cleaned)) {
        continue;
      }

      const clipped =
        cleaned.length > 140 ? `${cleaned.slice(0, 140).trim()}...` : cleaned;

      if (totalChars + clipped.length > RETRIEVAL_CONFIG.MAX_FOLLOWUP_CONTEXT_CHARS) {
        break;
      }

      contextSnippets.unshift(clipped);
      totalChars += clipped.length;
    }

    if (contextSnippets.length === 0) {
      return question;
    }

    return `${contextSnippets.join(' ')} ${question}`;
  }

  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
  }

  private computeTokenOverlapScore(
    queryTokens: string[],
    targetText: string,
  ): number {
    if (queryTokens.length === 0) {
      return 0;
    }

    const uniqueQueryTokens = Array.from(new Set(queryTokens));
    const targetTokenSet = new Set(this.tokenize(targetText));
    if (targetTokenSet.size === 0) {
      return 0;
    }

    let matches = 0;
    for (const token of uniqueQueryTokens) {
      if (targetTokenSet.has(token)) {
        matches += 1;
      }
    }

    return matches / uniqueQueryTokens.length;
  }

  private jaccardSimilarity(a: Set<string>, b: Set<string>): number {
    if (a.size === 0 || b.size === 0) {
      return 0;
    }
    let intersection = 0;
    for (const item of a) {
      if (b.has(item)) {
        intersection += 1;
      }
    }
    const union = a.size + b.size - intersection;
    return union === 0 ? 0 : intersection / union;
  }

  private buildExcerpt(content: string): string {
    const trimmed = content.trim();
    if (trimmed.length <= RETRIEVAL_CONFIG.MAX_EXCERPT_CHARS) {
      return trimmed;
    }
    return `${trimmed.slice(0, RETRIEVAL_CONFIG.MAX_EXCERPT_CHARS).trim()}...`;
  }

  private clamp01(value: number): number {
    if (value < 0) return 0;
    if (value > 1) return 1;
    return value;
  }
}
