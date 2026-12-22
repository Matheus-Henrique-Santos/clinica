import { providerFailure } from '../domain/provider-errors';
import { AiProviderError } from './ai-provider';
import { AnthropicProvider } from './anthropic.provider';
import { FakeAiProvider, tidy } from './fake.provider';
import { parseRetryAfter, postJson } from './http';
import { OpenAiProvider } from './openai.provider';

const json = (status: number, body: unknown) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  }) as Response;

const request = {
  task: 'record.correct',
  system: 'Sistema',
  messages: [{ role: 'user' as const, content: '{"fields":{"plan":"x"}}' }],
  maxTokens: 100,
};

describe('postJson', () => {
  const noSleep = () => Promise.resolve();

  it('retries rate limits and server errors, then succeeds', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(json(429, {}))
      .mockResolvedValueOnce(json(503, {}))
      .mockResolvedValueOnce(json(200, { ok: 1 }));

    await expect(
      postJson(
        'http://x',
        {},
        {},
        { timeoutMs: 1000, maxRetries: 2, fetchImpl, sleep: noSleep },
      ),
    ).resolves.toEqual({ ok: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('fails at once on a client error without echoing the body', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(json(401, { error: 'segredo do prompt' }));
    const call = postJson(
      'http://x',
      {},
      {},
      { timeoutMs: 1000, maxRetries: 3, fetchImpl, sleep: noSleep },
    );

    await expect(call).rejects.toThrow('Provedor de IA respondeu 401');
    await expect(call).rejects.not.toThrow(/segredo/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('does not resend (or bill twice) a 200 whose body is not JSON', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('Unexpected token <')),
    });
    const call = postJson(
      'http://x',
      {},
      {},
      { timeoutMs: 1000, maxRetries: 3, fetchImpl, sleep: noSleep },
    );

    await expect(call).rejects.toMatchObject({
      message: 'Provedor de IA devolveu uma resposta inválida',
      retryable: false,
      status: 200,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('gives up after the retries on network failures', async () => {
    const fetchImpl = jest
      .fn()
      .mockRejectedValue(new TypeError('fetch failed'));
    await expect(
      postJson(
        'http://x',
        {},
        {},
        { timeoutMs: 1000, maxRetries: 1, fetchImpl, sleep: noSleep },
      ),
    ).rejects.toEqual(expect.any(AiProviderError));
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('aborts a request that exceeds the timeout', async () => {
    const fetchImpl = jest.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new Error('aborted')),
          ),
        ),
    );
    await expect(
      postJson(
        'http://x',
        {},
        {},
        {
          timeoutMs: 10,
          maxRetries: 0,
          fetchImpl: fetchImpl,
        },
      ),
    ).rejects.toThrow('não respondeu a tempo');
  });

  it('never resends after a timeout (the provider may still bill it)', async () => {
    const fetchImpl = jest.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new Error('aborted')),
          ),
        ),
    );
    await expect(
      postJson(
        'http://x',
        {},
        {},
        {
          timeoutMs: 10,
          maxRetries: 3,
          fetchImpl: fetchImpl,
        },
      ),
    ).rejects.toThrow('não respondeu a tempo');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('waits a short Retry-After before trying again', async () => {
    const sleep = jest.fn().mockResolvedValue(undefined);
    const limited = {
      ...json(429, {}),
      headers: new Headers({ 'retry-after': '3' }),
    } as Response;
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(limited)
      .mockResolvedValueOnce(json(200, {}));
    await postJson(
      'http://x',
      {},
      {},
      { timeoutMs: 1000, maxRetries: 1, fetchImpl, sleep },
    );
    expect(sleep).toHaveBeenCalledWith(3000);
  });

  const limitedFor = (retryAfter: string) =>
    ({
      ...json(429, {}),
      headers: new Headers({ 'retry-after': retryAfter }),
    }) as Response;

  it('stops at once when Retry-After asks for more than it can wait', async () => {
    const sleep = jest.fn().mockResolvedValue(undefined);
    const fetchImpl = jest.fn().mockResolvedValue(limitedFor('120'));
    const call = postJson(
      'http://x',
      {},
      {},
      { timeoutMs: 1000, maxRetries: 3, fetchImpl, sleep },
    );

    await expect(call).rejects.toMatchObject({
      status: 429,
      retryable: true,
      retryAfterMs: 120_000,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('keeps the backoff when Retry-After says 0', async () => {
    const sleep = jest.fn().mockResolvedValue(undefined);
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(limitedFor('0'))
      .mockResolvedValueOnce(json(200, {}));
    await postJson(
      'http://x',
      {},
      {},
      { timeoutMs: 1000, maxRetries: 1, fetchImpl, sleep },
    );
    expect(sleep).toHaveBeenCalledWith(500);
  });

  it('reads Retry-After given as an HTTP date', () => {
    const at = Date.parse('2026-12-22T12:00:00Z');
    expect(parseRetryAfter('Tue, 22 Dec 2026 12:00:30 GMT', at)).toBe(30_000);
    expect(parseRetryAfter('7', at)).toBe(7000);
    expect(parseRetryAfter('amanhã', at)).toBeUndefined();
    expect(parseRetryAfter(null, at)).toBeUndefined();
  });

  it('keeps every attempt and wait within the total deadline', async () => {
    let clock = 0;
    const now = () => clock;
    const sleep = jest.fn((ms: number) => {
      clock += ms;
      return Promise.resolve();
    });
    const timeouts: number[] = [];
    const fetchImpl = jest.fn(() => {
      clock += 4000; // each attempt answers 503 after 4 s
      return Promise.resolve(json(503, {}));
    });
    const realSetTimeout = global.setTimeout;
    const spy = jest
      .spyOn(global, 'setTimeout')
      .mockImplementation((fn: () => void, ms?: number) => {
        timeouts.push(ms ?? 0);
        return realSetTimeout(fn, 1_000_000);
      });
    try {
      await expect(
        postJson(
          'http://x',
          {},
          {},
          {
            timeoutMs: 20_000,
            maxRetries: 5,
            totalTimeoutMs: 10_000,
            fetchImpl,
            sleep,
            now,
          },
        ),
      ).rejects.toMatchObject({ status: 503 });
    } finally {
      spy.mockRestore();
    }
    // 0–4 s, wait 0.5 s, 4.5–8.5 s (cut to the 5.5 s left); a 1 s wait would
    // leave 0.5 s, less than a useful attempt: it stops with the 503.
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(timeouts).toEqual([10_000, 5500]);
    expect(clock).toBe(8500);
  });
});

describe('providers', () => {
  it('calls the Anthropic Messages API and reads text and usage', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(
      json(200, {
        model: 'modelo-x',
        content: [{ type: 'text', text: '{"ok":1}' }],
        usage: { input_tokens: 12, output_tokens: 5 },
      }),
    );
    const provider = new AnthropicProvider(
      { apiKey: 'k', model: 'modelo-x' },
      { timeoutMs: 1000, maxRetries: 0, fetchImpl },
    );

    await expect(provider.complete(request)).resolves.toEqual({
      text: '{"ok":1}',
      model: 'modelo-x',
      inputTokens: 12,
      outputTokens: 5,
    });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers).toMatchObject({ 'x-api-key': 'k' });
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: 'modelo-x',
      system: 'Sistema',
      max_tokens: 100,
      messages: request.messages,
    });
  });

  it('calls an OpenAI-compatible endpoint with the system message first', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(
      json(200, {
        model: 'm',
        choices: [{ message: { content: 'oi' } }],
        usage: { prompt_tokens: 3, completion_tokens: 1 },
      }),
    );
    const provider = new OpenAiProvider(
      { apiKey: 'k', model: 'm', baseUrl: 'http://local:8080/v1/' },
      { timeoutMs: 1000, maxRetries: 0, fetchImpl },
    );

    await expect(provider.complete(request)).resolves.toMatchObject({
      text: 'oi',
      inputTokens: 3,
    });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://local:8080/v1/chat/completions');
    expect(init.headers).toMatchObject({ authorization: 'Bearer k' });
    const body = JSON.parse(init.body as string) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.messages[0]).toEqual({
      role: 'system',
      content: 'Sistema',
    });
  });

  it('answers the record tasks locally in the fake provider', async () => {
    const fake = new FakeAiProvider();
    const corrected = await fake.complete({
      ...request,
      messages: [
        {
          role: 'user',
          content: '{"fields":{"plan":"  manter   exercícios"}}',
        },
      ],
    });
    expect(JSON.parse(corrected.text)).toEqual({
      fields: { plan: 'Manter exercícios.' },
    });
    expect(tidy('ok!')).toBe('Ok!');
  });
});

describe('providerFailure', () => {
  it('only asks to try again when trying again can work', () => {
    const temporary = providerFailure(
      new AiProviderError('Provedor de IA respondeu 503', true, 503),
    );
    expect(temporary.getStatus()).toBe(503);
    expect(temporary.message).toMatch(/Tente de novo/);

    const badKey = providerFailure(
      new AiProviderError('Provedor de IA respondeu 401', false, 401),
    );
    expect(badKey.getStatus()).toBe(502);
    expect(badKey.message).toMatch(/confira a chave/);
    expect(badKey.message).not.toMatch(/Tente de novo/);

    const broken = providerFailure(
      new AiProviderError(
        'Provedor de IA devolveu uma resposta inválida',
        false,
        200,
      ),
    );
    expect(broken.getStatus()).toBe(502);

    expect(
      providerFailure(new TypeError('x.data is undefined')).getStatus(),
    ).toBe(502);
    expect(providerFailure(new TypeError('x')).message).not.toMatch(/data/);

    const limited = providerFailure(
      new AiProviderError('Provedor de IA respondeu 429', true, 429, 90_000),
    );
    expect(limited.getStatus()).toBe(503);
    expect(limited.getResponse()).toMatchObject({
      retryAfterSeconds: 90,
      message:
        'O provedor de IA está no limite de uso. Tente de novo em 2 minutos.',
    });
    expect(
      providerFailure(
        new AiProviderError('Provedor de IA respondeu 429', true, 429),
      ).message,
    ).toMatch(/limite de uso/);

    const absurd = providerFailure(
      new AiProviderError('Provedor de IA respondeu 429', true, 429, 1e23),
    );
    expect(absurd.getResponse()).toMatchObject({ retryAfterSeconds: 86_400 });
  });
});
