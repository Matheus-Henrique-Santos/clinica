import { EmailService } from './email.service';

jest.mock('../../../config', () => ({
  appConfig: () => ({
    mail: {
      host: '',
      from: 'controlador_agendas <no-reply@controlador-agendas.local>',
    },
  }),
}));

type Send = (payload: { html: string }) => Promise<unknown>;

describe('EmailService', () => {
  // 12:00 UTC: 09:00 in São Paulo, 08:00 in Manaus.
  const appointment = new Date('2026-12-07T12:00:00Z');
  let service: EmailService;
  let send: jest.SpyInstance<ReturnType<Send>, Parameters<Send>>;
  const originalTz = process.env.TZ;

  beforeEach(() => {
    process.env.TZ = 'UTC';
    service = new EmailService();
    send = jest
      .spyOn(service as unknown as { send: Send }, 'send')
      .mockResolvedValue({ sent: true, messageId: 'm-1' });
  });

  afterEach(() => {
    process.env.TZ = originalTz;
  });

  const html = () => send.mock.calls[0][0].html;

  it('writes the reminder in the clinic time zone even on a UTC server', async () => {
    await service.sendAppointmentReminder(
      'ana@example.com',
      'Ana',
      appointment,
      'America/Manaus',
    );

    expect(html()).toContain('7 de dezembro de 2026');
    expect(html()).toContain('08:00');
    expect(html()).not.toContain('12:00');
  });

  it('uses São Paulo when the job carries no time zone', async () => {
    await service.sendAppointmentConfirmation(
      'ana@example.com',
      'Ana',
      appointment,
    );

    expect(html()).toContain('09:00');
  });
});
