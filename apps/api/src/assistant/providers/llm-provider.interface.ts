export type LlmChatRole = 'user' | 'assistant';

export interface LlmChatMessage {
  role: LlmChatRole;
  content: string;
}

export interface LlmGenerateInput {
  systemPrompt: string;
  userPrompt: string;
  /**
   * Optional multi-turn conversation messages ending with the current user turn.
   * Providers that support chat history use this when non-empty; otherwise they fall back to userPrompt.
   */
  messages?: LlmChatMessage[];
  maxTokens?: number;
  temperature?: number;
  /**
   * Optional overall wall-clock budget (ms) for the entire generation call including retries.
   */
  deadlineMs?: number;
}

export interface LlmGenerateOutput {
  text: string;
  model: string;
  provider?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface LlmProvider {
  generateText(input: LlmGenerateInput): Promise<LlmGenerateOutput>;
}
