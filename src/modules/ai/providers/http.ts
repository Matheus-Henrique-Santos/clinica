import { AiProviderError } from './ai-provider';

export interface HttpOptions {
  timeoutMs: number;
  maxRetries: number;
  /** Injected in tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Injected in tests to skip the real backoff. */
  sleep?: (ms: number) => Promise<void>;
}

/** Rate limit, overload and gateway errors; the request was not processed. */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504, 529]);
const MAX_RETRY_AFTER_MS = 10_000;

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * POSTs JSON with a per-attempt timeout and exponential backoff on
 * rate-limit, overload, server errors and network failures. Client errors
 * (bad key, bad request) fail at once.
 */
export async function postJson<T>(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  options: HttpOptions,
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  let lastError: AiProviderError | undefined;
  let retryAfterMs: number | undefined;

  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    if (attempt > 0) {
      await sleep(retryAfterMs ?? 500 * 2 ** (attempt - 1));
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (response.ok) {
        try {
          return (await response.json()) as T;
        } catch {
          if (controller.signal.aborted) throw new Error('aborted');
          // A 200 that is not JSON: resending would be billed again for
          // the same broken answer.
          throw new AiProviderError(
            'Provedor de IA devolveu uma resposta inválida',
            false,
            response.status,
          );
        }
      }
      const retryable = RETRYABLE_STATUS.has(response.status);
      const header = Number(response.headers?.get?.('retry-after'));
      retryAfterMs =
        Number.isFinite(header) && header > 0
          ? Math.min(header * 1000, MAX_RETRY_AFTER_MS)
          : undefined;
      // Never echo the provider body: it may repeat the prompt.
      lastError = new AiProviderError(
        `Provedor de IA respondeu ${response.status}`,
        retryable,
        response.status,
      );
      if (!retryable) {
        throw lastError;
      }
    } catch (error) {
      if (error instanceof AiProviderError && !error.retryable) {
        throw error;
      }
      if (controller.signal.aborted) {
        // The provider may still be working (and billing): do not resend.
        throw new AiProviderError(
          'Provedor de IA não respondeu a tempo',
          false,
        );
      }
      if (!(error instanceof AiProviderError)) {
        lastError = new AiProviderError(
          'Falha de rede ao chamar o provedor de IA',
          true,
        );
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw (
    lastError ?? new AiProviderError('Falha ao chamar o provedor de IA', true)
  );
}
