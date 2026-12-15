export interface LlmGenerateInput {
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
}

export interface LlmGenerateOutput {
  text: string;
  model: string;
}

export interface LlmProvider {
  generateText(input: LlmGenerateInput): Promise<LlmGenerateOutput>;
}
