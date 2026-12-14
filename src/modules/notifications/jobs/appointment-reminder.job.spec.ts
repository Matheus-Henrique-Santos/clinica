import type { Job } from 'bull';
import { resetAppConfig } from '../../../config';
import type { EmailService } from '../services/email.service';
import type { NotificaApiNotifier } from '../services/notifica-api.notifier';
import { AppointmentReminderJob } from './appointment-reminder.job';

describe('AppointmentReminderJob', () => {
  const env = { ...process.env };
  const data = {
    appointmentId: 'a-1',
    patientName: 'Ana',
    patientEmail: 'ana@example.com',
    appointmentDate: '2026-12-15T13:00:00.000Z',
    timeZone: 'America/Sao_Paulo',
  };
  let email: {
    reminder: jest.Mock;
    confirmation: jest.Mock;
    cancellation: jest.Mock;
  };
  let notifica: { send: jest.Mock };
  let job: AppointmentReminderJob;
  const fakeJob = () => {
    const discard = jest.fn();
    return { job: { data, discard } as unknown as Job<typeof data>, discard };
  };

  const useDriver = (driver: string) => {
    Object.assign(process.env, {
      DATABASE_USERNAME: 'controlador_agendas',
      DATABASE_PASSWORD: 'controlador_agendas',
      DATABASE_NAME: 'controlador_agendas_test',
      JWT_SECRET: 'unit-test-secret-0123456789',
      NOTIFY_DRIVER: driver,
      NOTIFICA_API_URL: 'http://notifica.test',
      NOTIFICA_API_KEY: 'nt_test_key',
    });
    resetAppConfig();
  };

  beforeEach(() => {
    email = {
      reminder: jest
        .fn()
        .mockResolvedValue({ sent: true, messageId: 'smtp-1' }),
      confirmation: jest
        .fn()
        .mockResolvedValue({ sent: true, messageId: 'smtp-2' }),
      cancellation: jest
        .fn()
        .mockResolvedValue({ sent: true, messageId: 'smtp-3' }),
    };
    notifica = {
      send: jest
        .fn()
        .mockResolvedValue({ sent: true, messageId: 'nt-1', retryable: false }),
    };
    job = new AppointmentReminderJob(
      {
        sendAppointmentReminder: email.reminder,
        sendAppointmentConfirmation: email.confirmation,
        sendAppointmentCancellation: email.cancellation,
      } as unknown as EmailService,
      notifica as unknown as NotificaApiNotifier,
    );
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...env };
    resetAppConfig();
    jest.restoreAllMocks();
  });

  it('mails by SMTP with the local driver', async () => {
    useDriver('local');
    await expect(job.sendReminder(fakeJob().job)).resolves.toEqual({
      success: true,
      messageId: 'smtp-1',
    });
    expect(email.reminder).toHaveBeenCalledWith(
      'ana@example.com',
      'Ana',
      new Date(data.appointmentDate),
      'America/Sao_Paulo',
    );
    expect(notifica.send).not.toHaveBeenCalled();
  });

  it('goes through notifica-api with that driver', async () => {
    useDriver('notifica-api');
    await expect(job.sendConfirmation(fakeJob().job)).resolves.toEqual({
      success: true,
      messageId: 'nt-1',
    });
    expect(notifica.send).toHaveBeenCalledWith('confirmation', {
      appointmentId: 'a-1',
      to: 'ana@example.com',
      patientName: 'Ana',
      appointmentDate: data.appointmentDate,
      timeZone: 'America/Sao_Paulo',
    });
    expect(email.confirmation).not.toHaveBeenCalled();
  });

  it('lets Bull retry an outage but discards a refusal', async () => {
    useDriver('notifica-api');
    const outage = fakeJob();
    notifica.send.mockResolvedValueOnce({
      sent: false,
      error: 'notifica-api HTTP 503 unavailable',
      retryable: true,
    });
    await expect(job.sendReminder(outage.job)).rejects.toThrow('HTTP 503');
    expect(outage.discard).not.toHaveBeenCalled();

    const refused = fakeJob();
    notifica.send.mockResolvedValueOnce({
      sent: false,
      error: 'notifica-api HTTP 422 template_not_found',
      retryable: false,
    });
    await expect(job.sendCancellation(refused.job)).rejects.toThrow(
      'template_not_found',
    );
    expect(refused.discard).toHaveBeenCalled();
  });

  it('keeps retrying SMTP failures as before', async () => {
    useDriver('local');
    const failing = fakeJob();
    email.cancellation.mockResolvedValueOnce({
      sent: false,
      reason: 'SMTP not configured',
    });
    await expect(job.sendCancellation(failing.job)).rejects.toThrow(
      'SMTP not configured',
    );
    expect(failing.discard).not.toHaveBeenCalled();
  });
});
