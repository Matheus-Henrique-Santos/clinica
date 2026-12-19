import { NotificationService } from '../src/modules/notifications/services/notification.service';
import { createTestApp, signUp, TestApp } from './support/test-app';

describe('Cancellation notices (e2e)', () => {
  let t: TestApp;
  let base: string;
  let owner: { Authorization: string };
  let professionalId: string;
  let patientId: string;
  let queued: jest.SpyInstance;

  const send = async <T = { id: string }>(
    method: 'post' | 'put' | 'delete',
    path: string,
    status: number,
    body: object = {},
  ) =>
    (
      await t
        .http()
        [method](`${base}${path}`)
        .set(owner)
        .send(body)
        .expect(status)
    ).body as T;

  const book = async (start: string) => {
    const startTime = new Date(start);
    const endTime = new Date(startTime.getTime() + 50 * 60_000);
    const body = { professionalId, patientId, startTime, endTime };
    return (await send('post', '/appointments', 201, body)).id;
  };

  beforeAll(async () => {
    t = await createTestApp();
    owner = { Authorization: `Bearer ${(await signUp(t, 'Dona')).token}` };
    const clinic = await t
      .http()
      .post('/clinics')
      .set(owner)
      .send({ name: 'Clínica Avisos', timeZone: 'America/Manaus' })
      .expect(201);
    base = `/clinics/${(clinic.body as { id: string }).id}`;
    professionalId = (
      await send('post', '/professionals', 201, {
        firstName: 'Ana',
        lastName: 'Fisio',
        specialty: 'Pilates',
        email: 'ana.avisos@example.test',
        workDays: ['monday'],
        workStartTime: '08:00',
        workEndTime: '18:00',
      })
    ).id;
    patientId = (
      await send('post', '/patients', 201, {
        firstName: 'Carla',
        email: 'carla.avisos@example.test',
      })
    ).id;
    queued = jest
      .spyOn(t.app.get(NotificationService), 'scheduleCancellation')
      .mockResolvedValue({} as never);
  });

  beforeEach(() => queued.mockClear());

  afterAll(async () => {
    await t?.close();
  });

  it('names the appointment, by the status or by the DELETE route', async () => {
    const byStatus = await book('2027-03-01T13:00:00Z');
    await send('put', `/appointments/${byStatus}/status`, 200, {
      status: 'cancelled',
    });
    const byDelete = await book('2027-03-01T14:00:00Z');
    await send('delete', `/appointments/${byDelete}`, 200);
    // Cancelling again changes nothing, so it says nothing.
    await send('delete', `/appointments/${byDelete}`, 200);

    const notice = {
      patientName: 'Carla',
      patientEmail: 'carla.avisos@example.test',
      timeZone: 'America/Manaus',
      sessions: 1,
    };
    expect(queued.mock.calls).toEqual([
      [
        {
          ...notice,
          appointmentId: byStatus,
          appointmentDate: '2027-03-01T13:00:00.000Z',
        },
      ],
      [
        {
          ...notice,
          appointmentId: byDelete,
          appointmentDate: '2027-03-01T14:00:00.000Z',
        },
      ],
    ]);
  });

  it('tells once about a whole package, with the number of sessions', async () => {
    const { series, appointments } = await send<{
      series: { id: string };
      appointments: Array<{ id: string }>;
    }>('post', '/appointment-series', 201, {
      professionalId,
      patientId,
      durationMinutes: 50,
      startDate: '2027-04-05',
      startTime: '09:00',
      weekdays: [1],
      sessions: 3,
      expectedStarts: [
        '2027-04-05T13:00:00.000Z',
        '2027-04-12T13:00:00.000Z',
        '2027-04-19T13:00:00.000Z',
      ],
    });
    await send('post', `/appointment-series/${series.id}/cancel`, 200, {
      fromAppointmentId: appointments[1].id,
    });
    expect(queued).toHaveBeenCalledTimes(1);
    expect(queued).toHaveBeenCalledWith(
      expect.objectContaining({
        appointmentDate: '2027-04-12T13:00:00.000Z',
        sessions: 2,
      }),
    );
  });

  it('keeps quiet about the past and survives a queue out of reach', async () => {
    const past = await book('2026-03-02T13:00:00Z');
    await send('delete', `/appointments/${past}`, 200);
    expect(queued).not.toHaveBeenCalled();

    queued.mockRejectedValueOnce(new Error('redis down'));
    const ahead = await book('2027-03-01T15:00:00Z');
    const saved = await send<{ status: string }>(
      'delete',
      `/appointments/${ahead}`,
      200,
    );
    expect(saved.status).toBe('cancelled');
  });
});
