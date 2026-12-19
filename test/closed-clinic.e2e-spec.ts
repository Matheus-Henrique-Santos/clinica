import { DataSource } from 'typeorm';
import { ReleaseClosedClinics1797712200000 } from '../src/database/migrations/1797712200000-ReleaseClosedClinics';
import { ReminderSweeper } from '../src/modules/notifications/jobs/reminder.sweeper';
import { NotificationService } from '../src/modules/notifications/services/notification.service';
import {
  createTestApp,
  firstAccess,
  signUp,
  TestApp,
} from './support/test-app';

type Auth = { Authorization: string };

describe('Closing a clinic (e2e)', () => {
  let t: TestApp;

  const post = async (path: string, auth: Auth, body: object) =>
    (await t.http().post(path).set(auth).send(body).expect(201)).body as {
      id: string;
      tempPassword: string;
    };

  const open = async (name: string) => {
    const owner: Auth = {
      Authorization: `Bearer ${(await signUp(t, name)).token}`,
    };
    const { id } = await post('/clinics', owner, { name: `Clínica ${name}` });
    const email = `fisio.${id}@example.test`;
    const hired = await post(`/clinics/${id}/professionals`, owner, {
      firstName: 'Ana',
      lastName: 'Fisio',
      specialty: 'Pilates',
      email,
    });
    const staff: Auth = {
      Authorization: `Bearer ${await firstAccess(t, email, hired.tempPassword)}`,
    };
    return { id, owner, staff, professionalId: hired.id };
  };

  const patients = (id: string, auth: Auth) =>
    t.http().get(`/clinics/${id}/patients`).set(auth);

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  it('takes the access from the team, stops the reminders and frees the owner', async () => {
    const { id, owner, staff, professionalId } = await open('Fecha');
    const neighbour = await open('Vizinha');
    const patient = await post(`/clinics/${id}/patients`, owner, {
      firstName: 'Carla',
      email: 'carla.fecha@example.test',
    });
    const start = new Date('2027-03-10T14:00:00Z');
    await post(`/clinics/${id}/appointments`, owner, {
      professionalId,
      patientId: patient.id,
      startTime: start.toISOString(),
      endTime: '2027-03-10T15:00:00Z',
    });
    await patients(id, staff).expect(200);

    // Only who opened it.
    await t.http().delete(`/clinics/${id}`).set(staff).expect(404);
    await t.http().delete(`/clinics/${id}`).set(owner).expect(200);

    await patients(id, staff).expect(403);
    await patients(id, owner).expect(403);
    await t.http().get(`/clinics/${id}`).set(owner).expect(404);
    await t.http().delete(`/clinics/${id}`).set(owner).expect(404);
    const schedule = jest
      .spyOn(t.app.get(NotificationService), 'scheduleReminder')
      .mockResolvedValue({} as never);
    const dayBefore = new Date(start.getTime() - 23 * 3_600_000);
    expect(await t.app.get(ReminderSweeper).sweep(dayBefore)).toBe(0);
    expect(schedule).not.toHaveBeenCalled();

    const next = await post('/clinics', owner, { name: 'Clínica Nova' });
    await patients(next.id, owner).expect(200);
    await patients(neighbour.id, neighbour.staff).expect(200);
  });

  it('settles the clinics closed before', async () => {
    const closed = await open('Antiga');
    const working = await open('Aberta');
    const db = t.app.get(DataSource);
    await db.query(`UPDATE "clinics" SET "isActive" = false WHERE "id" = $1`, [
      closed.id,
    ]);
    const runner = db.createQueryRunner();
    try {
      await new ReleaseClosedClinics1797712200000().up(runner);
    } finally {
      await runner.release();
    }
    await patients(closed.id, closed.staff).expect(403);
    await post('/clinics', closed.owner, { name: 'Recomeço' });
    await patients(working.id, working.staff).expect(200);
    await patients(working.id, working.owner).expect(200);
  });
});
