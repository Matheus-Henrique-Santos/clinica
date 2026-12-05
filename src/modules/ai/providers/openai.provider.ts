import { AiProvider, AiRequest, AiResponse } from './ai-provider';
import { HttpOptions, postJson } from './http';

interface ChatResponse {
  model: string;
  choices: Array<{ message: { content: string | null } }>;
  usage?: { prompt_tokens: number; completion_tokens: number };
}

/**
 * OpenAI Chat Completions, which most providers and local servers also
 * speak (set AI_BASE_URL to point elsewhere).
 */
export class OpenAiProvider implements AiProvider {
  readonly name = 'openai';

  constructor(
    private readonly config: {
      apiKey: string;
      model: string;
      baseUrl?: string;
    },
    private readonly http: HttpOptions,
  ) {}

  async complete(request: AiRequest): Promise<AiResponse> {
    const base = this.config.baseUrl ?? 'https://api.openai.com/v1';
    const data = await postJson<ChatResponse>(
      `${base.replace(/\/$/, '')}/chat/completions`,
      { authorization: `Bearer ${this.config.apiKey}` },
      {
        model: this.config.model,
        max_tokens: request.maxTokens,
        temperature: request.temperature ?? 0.2,
        messages: [
          { role: 'system', content: request.system },
          ...request.messages,
        ],
      },
      this.http,
    );
    return {
      text: data.choices[0]?.message.content ?? '',
      model: data.model,
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
    };
  }
}
