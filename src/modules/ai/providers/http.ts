import { AiProviderError } from './ai-provider';

export interface HttpOptions {
  /** Ceiling for one attempt. */
  timeoutMs: number;
  maxRetries: number;
  /**
   * Ceiling for all attempts and waits together: no attempt starts or waits
   * past it, and the last one is cut to what is left.
   */
  totalTimeoutMs?: number;
  /** Injected in tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Injected in tests to skip the real backoff. */
  sleep?: (ms: number) => Promise<void>;
  /** Injected in tests together with `sleep`. */
  now?: () => number;
}

/** Rate limit, overload and gateway errors; the request was not processed. */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504, 529]);
/** Longer waits are not worth holding the clinician's request open. */
export const MAX_RETRY_AFTER_MS = 10_000;
/**
 * A retry with less time than this left is sent only to be cancelled (and
 * maybe billed): better to stop with the error already in hand.
 */
const MIN_RETRY_WINDOW_MS = 2000;

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Retry-After in seconds or as an HTTP date (RFC 9110). */
export function parseRetryAfter(
  value: string | null | undefined,
  now: number,
): number | undefined {
  if (!value?.trim()) return undefined;
  const text = value.trim();
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  const date = Date.parse(text);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - now);
}

/**
 * POSTs JSON with a per-attempt timeout and exponential backoff on
 * rate-limit, overload, server errors and network failures, all within
 * `totalTimeoutMs`. A Retry-After from the provider is honoured: waited
 * when it fits, otherwise the call stops at once and the error carries
 * it (resending sooner would only be refused again). Client errors (bad
 * key, bad request) fail at once.
 */
export async function postJson<T>(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  options: HttpOptions,
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const deadline = now() + (options.totalTimeoutMs ?? Infinity);
  let lastError: AiProviderError | undefined;
  let retryAfterMs: number | undefined;
  let fatal: AiProviderError | undefined;

  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    if (attempt > 0) {
      const wait = retryAfterMs ?? 500 * 2 ** (attempt - 1);
      // Waiting past the deadline only to fail is worse than failing now.
      if (
        now() + wait + Math.min(options.timeoutMs, MIN_RETRY_WINDOW_MS) >
        deadline
      ) {
        break;
      }
      await sleep(wait);
    }
    const remaining = deadline - now();
    if (remaining <= 0) break;
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.min(options.timeoutMs, remaining),
    );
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
      const asked = parseRetryAfter(
        response.headers?.get?.('retry-after'),
        now(),
      );
      // Never echo the provider body: it may repeat the prompt.
      lastError = new AiProviderError(
        `Provedor de IA respondeu ${response.status}`,
        retryable,
        response.status,
        asked,
      );
      // The provider said "not before": another try now is refused too.
      if (!retryable || (asked !== undefined && asked > MAX_RETRY_AFTER_MS)) {
        fatal = lastError;
        throw lastError;
      }
      // "0" or a date already past says nothing: keep the backoff.
      retryAfterMs = asked || undefined;
    } catch (error) {
      if (
        error === fatal ||
        (error instanceof AiProviderError && !error.retryable)
      ) {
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
        retryAfterMs = undefined;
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
    lastError ??
    new AiProviderError('Provedor de IA não respondeu a tempo', false)
  );
}
