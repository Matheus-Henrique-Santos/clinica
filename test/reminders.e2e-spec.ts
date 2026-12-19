import { DataSource } from 'typeorm';
import { ReminderSweeper } from '../src/modules/notifications/jobs/reminder.sweeper';
import { NotificationService } from '../src/modules/notifications/services/notification.service';
import { createTestApp, signUp, TestApp } from './support/test-app';

const HOUR = 3_600_000;

describe('Appointment reminders (e2e)', () => {
  let t: TestApp;
  let clinic: string;
  let owner: { Authorization: string };
  let professionalId: string;
  let ana: string;
  let noEmail: string;
  let schedule: jest.SpyInstance;
  let sweeper: ReminderSweeper;

  const post = async (path: string, body: object) => {
    const response = await t
      .http()
      .post(path)
      .set(owner)
      .send(body)
      .expect(201);
    return (response.body as { id: string }).id;
  };

  beforeAll(async () => {
    t = await createTestApp();
    owner = { Authorization: `Bearer ${(await signUp(t, 'Olga')).token}` };
    clinic = await post('/clinics', {
      name: 'Clínica Lembrete',
      timeZone: 'America/Manaus',
    });
    professionalId = await post(`/clinics/${clinic}/professionals`, {
      firstName: 'Rafael',
      lastName: 'Souza',
      specialty: 'Fisioterapia',
      email: 'rafael.lembrete@example.test',
      maxConcurrentAppointments: 20,
    });
    ana = await post(`/clinics/${clinic}/patients`, {
      firstName: 'Ana',
      email: 'ana.lembrete@example.test',
    });
    noEmail = await post(`/clinics/${clinic}/patients`, { firstName: 'Bia' });
    sweeper = t.app.get(ReminderSweeper);
    schedule = jest
      .spyOn(t.app.get(NotificationService), 'scheduleReminder')
      .mockResolvedValue({} as never);
  });

  beforeEach(() => schedule.mockClear());

  afterAll(async () => {
    await t?.close();
  });

  // A Wednesday far from holidays, 10:00 in Manaus.
  const start = new Date('2027-03-10T14:00:00Z');
  const before = (hours: number) => new Date(start.getTime() - hours * HOUR);
  const book = (patientId?: string) =>
    post(`/clinics/${clinic}/appointments`, {
      professionalId,
      patientId,
      startTime: start.toISOString(),
      endTime: new Date(start.getTime() + HOUR).toISOString(),
    });

  it('reminds the patient once, a day before, in the time zone of the clinic', async () => {
    const id = await book(ana);
    await book(noEmail);
    await book();

    expect(await sweeper.sweep(before(25))).toBe(0);
    expect(await sweeper.sweep(before(23))).toBe(1);
    expect(schedule).toHaveBeenCalledWith({
      appointmentId: id,
      patientName: 'Ana',
      patientEmail: 'ana.lembrete@example.test',
      appointmentDate: start.toISOString(),
      timeZone: 'America/Manaus',
    });
    expect(await sweeper.sweep(before(22))).toBe(0);

    // Moved two hours later: the patient hears about the new time.
    const moved = new Date(start.getTime() + 2 * HOUR);
    await t
      .http()
      .put(`/clinics/${clinic}/appointments/${id}`)
      .set(owner)
      .send({ startTime: moved.toISOString() })
      .expect(200);
    expect(await sweeper.sweep(before(20))).toBe(1);
    expect(schedule).toHaveBeenLastCalledWith(
      expect.objectContaining({ appointmentDate: moved.toISOString() }),
    );
  });

  it('does not remind of a cancelled appointment, nor of one about to start', async () => {
    const id = await book(ana);
    expect(await sweeper.sweep(before(1))).toBe(0);
    await t
      .http()
      .delete(`/clinics/${clinic}/appointments/${id}`)
      .set(owner)
      .expect(200);
    expect(await sweeper.sweep(before(23))).toBe(0);
    expect(schedule).not.toHaveBeenCalled();
  });

  it('tries again in the next pass when the queue is out of reach', async () => {
    await book(ana);
    schedule.mockRejectedValueOnce(new Error('redis down'));
    expect(await sweeper.sweep(before(23))).toBe(0);
    expect(await sweeper.sweep(before(23))).toBe(1);
  });

  it('does not send twice when two instances sweep at the same time', async () => {
    await book(ana);
    const other = new ReminderSweeper(
      t.app.get(DataSource),
      t.app.get(NotificationService),
    );
    const sent = await Promise.all([
      sweeper.sweep(before(23)),
      other.sweep(before(23)),
    ]);
    expect(sent[0] + sent[1]).toBe(1);
  });
});
