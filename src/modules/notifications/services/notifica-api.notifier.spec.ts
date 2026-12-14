import { resetAppConfig } from '../../../config';
import { NotificaApiNotifier } from './notifica-api.notifier';

// Bodies follow notifica-api v1 (Message, Problem with `code` at the top).
const message = (id: string) => ({
  id,
  channel: 'email',
  to: 'ana@example.com',
  template: 'controlador_agendas_reminder',
  templateVersion: 1,
  status: 'queued',
  attempts: 0,
  createdAt: '2026-12-12T23:00:00Z',
});
const problem = (status: number, code: string) => ({
  type: 'about:blank',
  title: 'Erro',
  status,
  code,
  detail: 'detalhe',
});
interface SentBody {
  channel: string;
  to: string;
  template: string;
  data: Record<string, string>;
  dedupe_key: string;
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('NotificaApiNotifier', () => {
  const env = { ...process.env };
  let notifier: NotificaApiNotifier;
  let calls: { url: string; init: RequestInit }[];

  const respond = (...responses: (Response | Error)[]) => {
    notifier.fetch = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url:
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.href
              : input.url,
        init: init ?? {},
      });
      const next = responses.shift() ?? new Error('sem resposta');
      return next instanceof Error
        ? Promise.reject(next)
        : Promise.resolve(next);
    }) as typeof fetch;
  };

  const notice = {
    appointmentId: '9b2f6a1e-1c3d-4e5f-8a9b-0c1d2e3f4a5b',
    to: 'ana@example.com',
    patientName: 'Ana',
    appointmentDate: '2026-12-15T13:00:00.000Z',
    timeZone: 'America/Sao_Paulo',
  };

  beforeEach(() => {
    Object.assign(process.env, {
      DATABASE_USERNAME: 'controlador_agendas',
      DATABASE_PASSWORD: 'controlador_agendas',
      DATABASE_NAME: 'controlador_agendas_test',
      JWT_SECRET: 'unit-test-secret-0123456789',
    });
    process.env.NOTIFY_DRIVER = 'notifica-api';
    process.env.NOTIFICA_API_URL = 'http://notifica.test/';
    process.env.NOTIFICA_API_KEY = 'nt_test_key';
    resetAppConfig();
    notifier = new NotificaApiNotifier();
    calls = [];
  });

  afterEach(() => {
    process.env = { ...env };
    resetAppConfig();
  });

  it('posts the message in the real contract, keyed by appointment and time', async () => {
    respond(reply(202, message('m-1')));

    await expect(notifier.send('reminder', notice)).resolves.toEqual({
      sent: true,
      messageId: 'm-1',
      retryable: false,
    });

    const [{ url, init }] = calls;
    const headers = init.headers as Record<string, string>;
    const key =
      'controlador_agendas:reminder:9b2f6a1e-1c3d-4e5f-8a9b-0c1d2e3f4a5b:2026-12-15T13:00:00.000Z';
    expect(url).toBe('http://notifica.test/v1/messages');
    expect(init.method).toBe('POST');
    expect(headers.Authorization).toBe('Bearer nt_test_key');
    expect(headers['Idempotency-Key']).toBe(key);
    expect(JSON.parse(init.body as string) as SentBody).toEqual({
      channel: 'email',
      to: 'ana@example.com',
      template: 'controlador_agendas_reminder',
      data: {
        patient_name: 'Ana',
        appointment_at: expect.stringContaining('10:00') as string,
      },
      dedupe_key: key,
    });
  });

  it('takes a replay (200, same message) as sent', async () => {
    respond(reply(200, message('m-1')));
    await expect(notifier.send('confirmation', notice)).resolves.toMatchObject({
      sent: true,
      messageId: 'm-1',
    });
    expect(
      (JSON.parse(calls[0].init.body as string) as SentBody).template,
    ).toBe('controlador_agendas_confirmation');
  });

  it('sends cancellations without a date when the job has none', async () => {
    respond(reply(202, message('m-2')));
    const { appointmentDate: _ignored, ...withoutDate } = notice;
    await notifier.send('cancellation', withoutDate);
    const body = JSON.parse(calls[0].init.body as string) as SentBody;
    expect(body.template).toBe('controlador_agendas_cancellation');
    expect(body.data).toEqual({ patient_name: 'Ana' });
    expect(body.dedupe_key).toBe(
      'controlador_agendas:cancellation:9b2f6a1e-1c3d-4e5f-8a9b-0c1d2e3f4a5b:na',
    );
  });

  it.each([
    [503, 'unavailable', true],
    [429, 'rate_limited', true],
    [500, 'internal_error', true],
    [401, 'invalid_api_key', false],
    [422, 'template_not_found', false],
    [422, 'idempotency_key_reused', false],
  ])('HTTP %i %s → retryable %s', async (status, code, retryable) => {
    respond(reply(status, problem(status, code)));
    const result = await notifier.send('reminder', notice);
    expect(result).toMatchObject({ sent: false, retryable });
    expect(result.error).toContain(code);
  });

  it('retries when the service is down', async () => {
    respond(new TypeError('fetch failed'));
    await expect(notifier.send('reminder', notice)).resolves.toMatchObject({
      sent: false,
      retryable: true,
    });
  });

  it('does not call anything without URL and key', async () => {
    delete process.env.NOTIFICA_API_KEY;
    process.env.NOTIFY_DRIVER = 'local';
    resetAppConfig();
    respond(reply(202, message('m-1')));
    await expect(notifier.send('reminder', notice)).resolves.toMatchObject({
      sent: false,
      retryable: false,
    });
    expect(calls).toHaveLength(0);
  });
});
