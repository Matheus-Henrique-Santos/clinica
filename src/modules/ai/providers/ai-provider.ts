/** Message of a conversation sent to a model. */
export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiRequest {
  /** Internal label of the feature; real providers ignore it. */
  task: string;
  system: string;
  messages: AiMessage[];
  maxTokens: number;
  temperature?: number;
}

export interface AiResponse {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Contract every model provider implements. Kept tiny so a provider is a
 * thin HTTP adapter and the rest of the app (prompts, redaction, limits,
 * usage) never depends on a vendor SDK.
 */
export interface AiProvider {
  readonly name: string;
  complete(request: AiRequest): Promise<AiResponse>;
}

export const AI_PROVIDER = Symbol('AI_PROVIDER');

/**
 * Failure talking to the provider; `retryable` for 429/5xx/timeouts.
 * `retryAfterMs` is the wait the provider asked for (Retry-After) when it
 * was longer than this request could wait.
 */
export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}
