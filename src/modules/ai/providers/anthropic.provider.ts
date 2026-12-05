import { AiProvider, AiRequest, AiResponse } from './ai-provider';
import { HttpOptions, postJson } from './http';

interface MessagesResponse {
  model: string;
  content: Array<{ type: string; text?: string }>;
  usage: { input_tokens: number; output_tokens: number };
}

/** Anthropic Messages API over plain HTTP (no SDK). */
export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic';

  constructor(
    private readonly config: {
      apiKey: string;
      model: string;
      baseUrl?: string;
    },
    private readonly http: HttpOptions,
  ) {}

  async complete(request: AiRequest): Promise<AiResponse> {
    const base = this.config.baseUrl ?? 'https://api.anthropic.com';
    const data = await postJson<MessagesResponse>(
      `${base.replace(/\/$/, '')}/v1/messages`,
      {
        'x-api-key': this.config.apiKey,
        'anthropic-version': '2023-06-01',
      },
      {
        model: this.config.model,
        max_tokens: request.maxTokens,
        temperature: request.temperature ?? 0.2,
        system: request.system,
        messages: request.messages,
      },
      this.http,
    );
    return {
      text: data.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text ?? '')
        .join(''),
      model: data.model,
      inputTokens: data.usage.input_tokens,
      outputTokens: data.usage.output_tokens,
    };
  }
}
