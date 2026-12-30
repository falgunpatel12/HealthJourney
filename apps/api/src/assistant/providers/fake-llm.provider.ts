import { Injectable } from '@nestjs/common';
import type {
  LlmGenerateInput,
  LlmGenerateOutput,
  LlmProvider,
} from './llm-provider.interface';

function extractTagBlock(text: string, tag: string): string {
  const open = `<${tag}>`;
  const close = `</${tag}>`;
  const start = text.indexOf(open);
  if (start === -1) return '';
  const contentStart = start + open.length;
  const end = text.indexOf(close, contentStart);
  if (end === -1) return '';
  return text.slice(contentStart, end).trim();
}

function unescapeBasicDelimiters(text: string): string {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function parseFieldLine(block: string, prefix: string): string | null {
  const line = block
    .split('\n')
    .find((entry) => entry.startsWith(`${prefix}:`));
  if (!line) return null;
  const value = line.slice(prefix.length + 1).trim();
  return value || null;
}

function parseRoutineLines(contextBlock: string): string[] {
  const lines = contextBlock.split('\n');
  const startIdx = lines.findIndex((line) => line.startsWith('Today routines:'));
  if (startIdx === -1) return [];
  const routines: string[] = [];
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line.startsWith('- ')) break;
    routines.push(line.slice(2).trim());
  }
  return routines;
}

function parseSourceSnippet(sourcesBlock: string): string | null {
  const trimmed = sourcesBlock.trim();
  if (!trimmed || trimmed === 'None') return null;

  const firstEntry = trimmed.split('\n\n')[0]?.trim();
  if (!firstEntry) return null;

  const lines = firstEntry.split('\n');
  const header = lines[0]?.trim() ?? '';
  const body = lines.slice(1).join(' ').trim();
  if (!body) return null;

  const match = /^\[([^\]]+)\]/.exec(header);
  const citation = match ? ` [${match[1]}]` : '';
  return `${body}${citation}`;
}

function buildContextualFakeReply(input: LlmGenerateInput): string {
  const finalTurn =
    input.messages && input.messages.length > 0
      ? input.messages[input.messages.length - 1].content
      : input.userPrompt;

  const userMessage = unescapeBasicDelimiters(
    extractTagBlock(finalTurn, 'user_message') ||
      extractTagBlock(finalTurn, 'user_question') ||
      finalTurn,
  ).trim();

  const contextBlock = unescapeBasicDelimiters(
    extractTagBlock(finalTurn, 'user_context'),
  );
  const sourcesBlock = unescapeBasicDelimiters(
    extractTagBlock(finalTurn, 'reference_sources'),
  );

  // If no structured conversation tags were provided, keep concise deterministic fallback.
  if (!contextBlock && !sourcesBlock) {
    return `Grounded wellness guidance based on provided context (${input.userPrompt.slice(0, 80)}).`;
  }

  const lower = userMessage.toLowerCase();
  const priorUserTurns = (input.messages ?? [])
    .slice(0, -1)
    .filter((m) => m.role === 'user')
    .map((m) => m.content.toLowerCase());
  const priorContextHint = priorUserTurns.slice(-2).join(' ');

  const assessmentSummary = parseFieldLine(contextBlock, 'Latest assessment');
  const assessmentCauses = parseFieldLine(contextBlock, 'Focus areas');
  const assessmentRecommended = parseFieldLine(
    contextBlock,
    'Recommended plan',
  );
  const assessmentExplanation = parseFieldLine(
    contextBlock,
    'Assessment explanation',
  );
  const carePlanSummary = parseFieldLine(contextBlock, 'Active care plan');
  const carePlanProgress = parseFieldLine(contextBlock, 'Plan progress');
  const routines = parseRoutineLines(contextBlock);
  const weeklySummary = parseFieldLine(contextBlock, '7-day adherence');
  const yesterdaySummary = parseFieldLine(contextBlock, 'Yesterday');
  const trendSummary = parseFieldLine(contextBlock, 'Trend');

  const parts: string[] = [];

  const mentionsTimeSlot =
    lower.includes('evening') ||
    lower.includes('morning') ||
    lower.includes('afternoon');
  const isFollowUpAboutRoutine =
    mentionsTimeSlot &&
    (priorContextHint.includes('missed') ||
      priorContextHint.includes('routine') ||
      priorContextHint.includes('task') ||
      priorContextHint.includes('yesterday'));

  if (isFollowUpAboutRoutine) {
    const slot = lower.includes('evening')
      ? 'EVENING'
      : lower.includes('afternoon')
        ? 'AFTERNOON'
        : 'MORNING';
    const matching = routines.filter((r) =>
      r.toUpperCase().includes(`[${slot}]`),
    );

    if (matching.length > 0) {
      parts.push(
        `For your ${slot.toLowerCase()} routine, here is what is currently scheduled: ${matching.join('; ')}.`,
      );
    } else {
      parts.push(
        `I do not see a ${slot.toLowerCase()} task scheduled for today in your active plan.`,
      );
    }

    if (yesterdaySummary) {
      parts.push(`Yesterday's recorded summary: ${yesterdaySummary}.`);
    }
    parts.push(
      'Missing a single session does not erase your progress—simply resume your next scheduled step.',
    );
    return parts.join(' ');
  }

  if (
    lower.includes('assessment') ||
    lower.includes('score') ||
    lower.includes('root cause') ||
    lower.includes('severity')
  ) {
    if (!assessmentSummary || assessmentSummary === 'None recorded') {
      parts.push(
        'You do not have a recorded lifestyle assessment yet. Complete an assessment in the Assess tab to receive a personalized wellness score and focus areas.',
      );
    } else {
      parts.push(`Your latest assessment: ${assessmentSummary}.`);
      if (assessmentCauses) {
        parts.push(`Main focus areas: ${assessmentCauses}.`);
      }
      if (assessmentRecommended) {
        parts.push(`Suggested starting plan: ${assessmentRecommended}.`);
      }
      if (assessmentExplanation) {
        parts.push(assessmentExplanation);
      }
    }
    return parts.join(' ');
  }

  if (
    lower.includes('care plan') ||
    lower.includes('my plan') ||
    lower.includes('program')
  ) {
    if (!carePlanSummary || carePlanSummary === 'None') {
      parts.push(
        'You do not have an active care plan right now. Once a care plan is assigned, I can walk you through its schedule and progress.',
      );
      if (assessmentRecommended) {
        parts.push(
          `Your latest assessment suggested "${assessmentRecommended}".`,
        );
      }
    } else {
      parts.push(`Your active care plan is ${carePlanSummary}.`);
      if (carePlanProgress) {
        parts.push(`Progress: ${carePlanProgress}.`);
      }
      if (routines.length > 0) {
        parts.push(`Tasks due today: ${routines.join('; ')}.`);
      }
    }
    return parts.join(' ');
  }

  if (
    lower.includes('progress') ||
    lower.includes('adherence') ||
    lower.includes('weekly') ||
    lower.includes('yesterday') ||
    lower.includes('missed')
  ) {
    if (weeklySummary) {
      parts.push(`Over the last 7 days: ${weeklySummary}.`);
    }
    if (trendSummary) {
      parts.push(`Trend: ${trendSummary}.`);
    }
    if (yesterdaySummary) {
      parts.push(`Yesterday: ${yesterdaySummary}.`);
    }
    if (carePlanProgress) {
      parts.push(`Plan progress: ${carePlanProgress}.`);
    }
    if (parts.length === 0) {
      parts.push('No routine progress has been recorded yet.');
    } else {
      parts.push(
        'Small consistent steps matter most—pick up with your next pending task today.',
      );
    }
    return parts.join(' ');
  }

  if (
    lower.includes('today') ||
    lower.includes('focus') ||
    lower.includes('routine') ||
    lower.includes('task')
  ) {
    if (routines.length === 0) {
      parts.push('You have no routine tasks scheduled for today.');
      if (carePlanSummary && carePlanSummary !== 'None') {
        parts.push(`Your active plan is ${carePlanSummary}.`);
      }
    } else {
      const pending = routines.filter((r) => !r.toLowerCase().includes('(completed)'));
      if (pending.length > 0) {
        parts.push(
          `Today's priority focus (${pending.length} pending of ${routines.length} scheduled): ${pending.join('; ')}.`,
        );
      } else {
        parts.push(
          `All ${routines.length} scheduled task(s) for today are already completed: ${routines.join('; ')}.`,
        );
      }
    }
    if (weeklySummary) {
      parts.push(`7-day adherence: ${weeklySummary}.`);
    }
    return parts.join(' ');
  }

  const snippet = parseSourceSnippet(sourcesBlock);
  if (snippet) {
    parts.push(snippet);
    if (carePlanSummary && carePlanSummary !== 'None') {
      parts.push(`Active plan context: ${carePlanSummary}.`);
    }
    if (weeklySummary) {
      parts.push(`7-day adherence: ${weeklySummary}.`);
    }
    return parts.join(' ');
  }

  parts.push(
    'I can help explain your latest assessment, active care plan, today\'s routine tasks, weekly progress, or general wellness topics like sleep, stress, nutrition, and gentle scalp care.',
  );
  if (carePlanSummary && carePlanSummary !== 'None') {
    parts.push(`Your active plan is ${carePlanSummary}.`);
  }
  return parts.join(' ');
}

@Injectable()
export class FakeLlmProvider implements LlmProvider {
  private readonly customResponder?: (input: LlmGenerateInput) => string;

  constructor(customResponder?: (input: LlmGenerateInput) => string) {
    this.customResponder = customResponder;
  }

  async generateText(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    if (this.customResponder) {
      return {
        text: this.customResponder(input),
        model: 'fake-llm-v1',
        provider: 'fake',
      };
    }

    return {
      text: buildContextualFakeReply(input),
      model: 'fake-llm-v1',
      provider: 'fake',
    };
  }
}
