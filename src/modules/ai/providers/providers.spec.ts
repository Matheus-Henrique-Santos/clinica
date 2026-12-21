import { providerFailure } from '../domain/provider-errors';
import { AiProviderError } from './ai-provider';
import { AnthropicProvider } from './anthropic.provider';
import { FakeAiProvider, tidy } from './fake.provider';
import { postJson } from './http';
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

  it('waits as long as Retry-After asks, capped', async () => {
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
  });
});
