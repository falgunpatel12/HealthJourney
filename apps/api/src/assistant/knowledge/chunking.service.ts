import { Injectable } from '@nestjs/common';
import { createHash } from 'crypto';

/**
 * Character-based chunking configuration.
 * Note: Chunk sizes and token estimates are character-based heuristics,
 * not model-specific tokenizer counts.
 */
export const CHUNKING_CONFIG = {
  MIN_CHARS: 500,
  MAX_CHARS: 800,
  OVERLAP_CHARS: 100,
  CHARS_PER_TOKEN_ESTIMATE: 4,
} as const;

export interface GeneratedChunk {
  chunkIndex: number;
  heading: string | null;
  content: string;
  contentHash: string;
  tokenEstimate: number;
}

interface MarkdownSection {
  heading: string | null;
  body: string;
}

@Injectable()
export class ChunkingService {
  chunkDocument(rawContent: string): GeneratedChunk[] {
    const normalized = rawContent.replace(/\r\n?/g, '\n').trim();
    if (!normalized) {
      return [];
    }

    const sections = this.splitByHeadings(normalized);
    const chunks: GeneratedChunk[] = [];
    let chunkIndex = 0;

    for (const section of sections) {
      const sectionChunks = this.chunkSection(section.body);
      for (const content of sectionChunks) {
        const trimmed = content.trim();
        if (!trimmed) {
          continue;
        }
        chunks.push({
          chunkIndex,
          heading: section.heading,
          content: trimmed,
          contentHash: this.hashChunk(section.heading, trimmed),
          tokenEstimate: Math.max(
            1,
            Math.ceil(trimmed.length / CHUNKING_CONFIG.CHARS_PER_TOKEN_ESTIMATE),
          ),
        });
        chunkIndex += 1;
      }
    }

    return chunks;
  }

  private splitByHeadings(text: string): MarkdownSection[] {
    const lines = text.split('\n');
    const sections: MarkdownSection[] = [];
    let currentHeading: string | null = null;
    let buffer: string[] = [];

    const flush = () => {
      const body = buffer.join('\n').trim();
      if (body.length > 0) {
        sections.push({ heading: currentHeading, body });
      }
      buffer = [];
    };

    for (const line of lines) {
      const headingMatch = /^(#{1,6})\s+(.+?)\s*$/.exec(line.trim());
      if (headingMatch) {
        flush();
        currentHeading = headingMatch[2].trim();
        continue;
      }
      buffer.push(line);
    }

    flush();
    return sections;
  }

  private chunkSection(body: string): string[] {
    if (body.length <= CHUNKING_CONFIG.MAX_CHARS) {
      return [body];
    }

    const units = this.splitIntoUnits(body);
    const results: string[] = [];
    let current = '';

    for (const unit of units) {
      if (!current) {
        current = unit;
        continue;
      }

      const candidate = `${current}\n\n${unit}`;
      if (candidate.length <= CHUNKING_CONFIG.MAX_CHARS) {
        current = candidate;
        continue;
      }

      results.push(current);

      const overlap = this.extractWordSafeOverlap(
        current,
        CHUNKING_CONFIG.OVERLAP_CHARS,
      );
      if (overlap && overlap.length + 1 + unit.length <= CHUNKING_CONFIG.MAX_CHARS) {
        current = `${overlap} ${unit}`;
      } else {
        current = unit;
      }
    }

    if (current.trim().length > 0) {
      results.push(current);
    }

    return results;
  }

  private splitIntoUnits(text: string): string[] {
    const paragraphs = text
      .split(/\n\s*\n+/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length > 0);

    const units: string[] = [];
    for (const paragraph of paragraphs) {
      if (paragraph.length <= CHUNKING_CONFIG.MAX_CHARS) {
        units.push(paragraph);
        continue;
      }

      const sentences = paragraph
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      for (const sentence of sentences) {
        if (sentence.length > CHUNKING_CONFIG.MAX_CHARS) {
          units.push(...this.splitLongTextByWords(sentence));
        } else {
          units.push(sentence);
        }
      }
    }

    return units;
  }

  private splitLongTextByWords(text: string): string[] {
    const words = text.split(/\s+/).filter((w) => w.length > 0);
    const parts: string[] = [];
    let current = '';

    for (const word of words) {
      if (word.length > CHUNKING_CONFIG.MAX_CHARS) {
        if (current) {
          parts.push(current);
          current = '';
        }
        for (let i = 0; i < word.length; i += CHUNKING_CONFIG.MAX_CHARS) {
          parts.push(word.slice(i, i + CHUNKING_CONFIG.MAX_CHARS));
        }
        continue;
      }

      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= CHUNKING_CONFIG.MAX_CHARS) {
        current = `${current} ${word}`;
      } else {
        parts.push(current);
        current = word;
      }
    }

    if (current) {
      parts.push(current);
    }

    return parts;
  }

  private extractWordSafeOverlap(text: string, maxOverlapChars: number): string {
    if (maxOverlapChars <= 0 || text.length <= maxOverlapChars) {
      return '';
    }

    const tail = text.slice(text.length - maxOverlapChars);
    const firstSpace = tail.indexOf(' ');
    if (firstSpace === -1 || firstSpace === tail.length - 1) {
      return tail.trim();
    }

    return tail.slice(firstSpace + 1).trim();
  }

  private hashChunk(heading: string | null, content: string): string {
    return createHash('sha256')
      .update(`${heading ?? ''}\n${content}`, 'utf8')
      .digest('hex');
  }
}
