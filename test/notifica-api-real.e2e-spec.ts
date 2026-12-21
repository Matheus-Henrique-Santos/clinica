import { randomUUID } from 'node:crypto';
import { resetAppConfig } from '../src/config';
import { NotificaApiNotifier } from '../src/modules/notifications/services/notifica-api.notifier';

const NOTIFICA_URL = process.env.NOTIFICA_REAL_URL;
const NOTIFICA_KEY = process.env.NOTIFICA_REAL_KEY ?? 'nt_dev_matheus_123';
const MAILPIT_URL =
  process.env.NOTIFICA_REAL_MAILPIT_URL ?? 'http://127.0.0.1:8095';

interface Message {
  id: string;
  status: 'queued' | 'sent' | 'failed' | 'suppressed';
  template: string;
}

interface MailpitSearch {
  messages: { Subject: string; To: { Address: string }[] }[];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
): Promise<T> {
  let value = await read();
  for (let i = 0; i < 60 && !done(value); i++) {
    await sleep(500);
    value = await read();
  }
  return value;
}

const getJson = async <T>(url: string, headers: Record<string, string> = {}) =>
  (await (await fetch(url, { headers })).json()) as T;

/**
 * The notifica-api driver against the real notification service (built from
 * its source and started by CI with its own Mailpit). Skipped when
 * NOTIFICA_REAL_URL is not set, so a plain `npm run test:e2e` does not need it.
 * CI registers the controlador_agendas_* templates first (README, "Notificações pelo notifica-api").
 */
(NOTIFICA_URL ? describe : describe.skip)(
  'Notification service, real (e2e)',
  () => {
    const env = { ...process.env };
    let notifier: NotificaApiNotifier;

    const useKey = (key: string) => {
      process.env.NOTIFY_DRIVER = 'notifica-api';
      process.env.NOTIFICA_API_URL = NOTIFICA_URL;
      process.env.NOTIFICA_API_KEY = key;
      resetAppConfig();
    };

    beforeEach(() => {
      useKey(NOTIFICA_KEY);
      notifier = new NotificaApiNotifier();
    });

    afterAll(() => {
      process.env = { ...env };
      resetAppConfig();
    });

    it('mails the reminder once, even when the job runs twice', async () => {
      const to = `zen-${randomUUID().slice(0, 8)}@example.com`;
      const notice = {
        appointmentId: randomUUID(),
        to,
        patientName: 'Ana Teste',
        appointmentDate: '2026-12-15T13:00:00.000Z',
        timeZone: 'America/Sao_Paulo',
      };

      const first = await notifier.send('reminder', notice);
      expect(first).toMatchObject({ sent: true });
      const again = await notifier.send('reminder', notice);
      expect(again.messageId).toBe(first.messageId);

      const message = await waitFor(
        () =>
          getJson<Message>(`${NOTIFICA_URL}/v1/messages/${first.messageId}`, {
            Authorization: `Bearer ${NOTIFICA_KEY}`,
          }),
        (m) => m.status !== 'queued',
      );
      expect(message).toMatchObject({
        status: 'sent',
        template: 'controlador_agendas_reminder',
      });

      const inbox = await waitFor(
        () =>
          getJson<MailpitSearch>(
            `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
          ),
        (r) => r.messages.length > 0,
      );
      expect(inbox.messages).toHaveLength(1);
      expect(inbox.messages[0].Subject).toContain('Lembrete');
    });

    it('confirmation and cancellation use their own templates', async () => {
      const to = `zen-${randomUUID().slice(0, 8)}@example.com`;
      const base = {
        appointmentId: randomUUID(),
        to,
        patientName: 'Bia Teste',
        timeZone: 'America/Sao_Paulo',
      };

      expect(
        await notifier.send('confirmation', {
          ...base,
          appointmentDate: '2026-12-16T14:00:00.000Z',
        }),
      ).toMatchObject({ sent: true });
      expect(
        await notifier.send('cancellation', {
          ...base,
          appointmentDate: '2026-12-17T14:00:00.000Z',
        }),
      ).toMatchObject({ sent: true });

      const inbox = await waitFor(
        () =>
          getJson<MailpitSearch>(
            `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
          ),
        (r) => r.messages.length >= 2,
      );
      expect(inbox.messages.map((m) => m.Subject).sort()).toEqual([
        expect.stringContaining('cancelada') as string,
        expect.stringContaining('confirmada') as string,
      ]);
    });

    it('a refused key is not retried', async () => {
      useKey('nt_invalid_key_for_e2e');
      const result = await new NotificaApiNotifier().send('reminder', {
        appointmentId: randomUUID(),
        to: 'zen-refused@example.com',
        patientName: 'Caio',
        appointmentDate: '2026-12-17T13:00:00.000Z',
      });
      expect(result).toMatchObject({ sent: false, retryable: false });
      expect(result.error).toContain('401');
    });
  },
);
