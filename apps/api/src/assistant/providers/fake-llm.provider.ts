import { Injectable } from '@nestjs/common';
import type {
  LlmGenerateInput,
  LlmGenerateOutput,
  LlmProvider,
} from './llm-provider.interface';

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
      };
    }

    return {
      text: `Grounded wellness guidance based on provided context (${input.userPrompt.slice(0, 80)}).`,
      model: 'fake-llm-v1',
    };
  }
}
