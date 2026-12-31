import { SAFE_OUTPUT_FALLBACK_MESSAGE } from './output-validator';

export interface VerifiableSource {
  source: string;
  title: string;
}

export interface CitationVerificationParams<T extends VerifiableSource> {
  answer: string;
  retrievedSources: T[];
  priorTurnSources?: string[];
}

export interface CitationVerificationResult<T extends VerifiableSource> {
  answer: string;
  verifiedSources: T[];
  removedUnsupportedCitations: string[];
  usedFallback: boolean;
}

const NON_CITATION_TAGS = new Set([
  'morning',
  'afternoon',
  'evening',
  'night',
  'daily',
  'weekly',
  'completed',
  'pending',
  'none',
]);

const FILENAME_LIKE_REGEX = /^[a-z0-9][a-z0-9._-]*\.(md|txt|pdf|docx?|html?|json|csv)$/i;
const SLUG_LIKE_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+){1,}$/i;
const EXPLICIT_PREFIX_REGEX = /^(?:source|sources|ref|reference|citation)\s*:\s*(.+)$/i;

function normalizeKey(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function buildAllowlist<T extends VerifiableSource>(sources: T[]): {
  validSources: T[];
  allowedKeys: Set<string>;
} {
  const validSources: T[] = [];
  const allowedKeys = new Set<string>();
  const seen = new Set<string>();

  for (const item of sources) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const sourceKey = normalizeKey(item.source);
    const titleKey = normalizeKey(item.title);
    if (!sourceKey && !titleKey) {
      continue;
    }

    const dedupeKey = `${sourceKey}::${titleKey}`;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    validSources.push(item);

    if (sourceKey) {
      allowedKeys.add(sourceKey);
    }
    if (titleKey) {
      allowedKeys.add(titleKey);
    }
  }

  return { validSources, allowedKeys };
}

function isCitationCandidate(
  inner: string,
  allowedKeys: Set<string>,
  priorKeys: Set<string>,
): { isCandidate: boolean; normalizedTarget: string } {
  const trimmed = inner.trim();
  const lower = trimmed.toLowerCase();

  if (!trimmed || NON_CITATION_TAGS.has(lower)) {
    return { isCandidate: false, normalizedTarget: lower };
  }

  const prefixMatch = trimmed.match(EXPLICIT_PREFIX_REGEX);
  if (prefixMatch) {
    return {
      isCandidate: true,
      normalizedTarget: prefixMatch[1].trim().toLowerCase(),
    };
  }

  if (
    allowedKeys.has(lower) ||
    priorKeys.has(lower) ||
    FILENAME_LIKE_REGEX.test(trimmed) ||
    SLUG_LIKE_REGEX.test(trimmed)
  ) {
    return { isCandidate: true, normalizedTarget: lower };
  }

  return { isCandidate: false, normalizedTarget: lower };
}

function cleanupStrippedText(text: string): string {
  return text
    .replace(/\(\s*\)/g, '')
    .replace(/[ \t]+([.,;:!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Deterministic post-LLM citation verifier.
 * - Builds an allowlist strictly from current-turn retrieved sources.
 * - Strips fabricated or stale (prior-turn) inline citation markers.
 * - Falls back safely if stripping leaves no substantive answer.
 * - Never invents sources or rejects safe answers that omit inline citations.
 */
export function verifyAndSanitizeCitations<T extends VerifiableSource>(
  params: CitationVerificationParams<T>,
): CitationVerificationResult<T> {
  const { validSources, allowedKeys } = buildAllowlist(
    Array.isArray(params.retrievedSources) ? params.retrievedSources : [],
  );
  const priorKeys = new Set(
    (params.priorTurnSources ?? [])
      .map((item) => normalizeKey(item))
      .filter((item) => item.length > 0),
  );

  const removedUnsupportedCitations: string[] = [];

  // 1. Check bracketed inline references `[...]` (excluding markdown links `[label](url)`).
  let sanitized = params.answer.replace(
    /\[([^\]\n]{1,160})\](?!\()/g,
    (fullMatch, inner: string) => {
      const check = isCitationCandidate(inner, allowedKeys, priorKeys);
      if (!check.isCandidate) {
        return fullMatch;
      }

      if (allowedKeys.has(check.normalizedTarget)) {
        return fullMatch;
      }

      removedUnsupportedCitations.push(inner.trim());
      return '';
    },
  );

  // 2. Check parenthetical `(Source: ...)` or `(Reference: ...)` markers.
  sanitized = sanitized.replace(
    /\(\s*(?:source|sources|ref|reference|citation)\s*:\s*([^)\n]{1,160})\s*\)/gi,
    (fullMatch, target: string) => {
      const targets = target
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const validTargets = targets.filter((t) =>
        allowedKeys.has(t.toLowerCase()),
      );

      if (targets.length > 0 && validTargets.length === targets.length) {
        return fullMatch;
      }

      const invalidTargets = targets.filter(
        (t) => !allowedKeys.has(t.toLowerCase()),
      );
      removedUnsupportedCitations.push(...invalidTargets);

      if (validTargets.length > 0) {
        return `(Source: ${validTargets.join(', ')})`;
      }
      return '';
    },
  );

  sanitized = cleanupStrippedText(sanitized);

  if (!sanitized) {
    return {
      answer: SAFE_OUTPUT_FALLBACK_MESSAGE,
      verifiedSources: [],
      removedUnsupportedCitations,
      usedFallback: true,
    };
  }

  return {
    answer: sanitized,
    verifiedSources: validSources,
    removedUnsupportedCitations,
    usedFallback: false,
  };
}
