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

  /** As the owner confirms it on the screen: the name and the password. */
  const close = (id: string, auth: Auth, name: string) =>
    t
      .http()
      .post(`/clinics/${id}/close`)
      .set(auth)
      .send({ name, password: 'senha-forte-123' });

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  it('takes the access from the whole team and frees the owner', async () => {
    const { id, owner, staff, professionalId } = await open('Fecha');
    const neighbour = await open('Vizinha');
    const patient = await post(`/clinics/${id}/patients`, owner, {
      firstName: 'Carla',
      email: 'carla.fecha@example.test',
    });
    const { id: booked } = await post(`/clinics/${id}/appointments`, owner, {
      professionalId,
      patientId: patient.id,
      startTime: '2027-03-10T14:00:00Z',
      endTime: '2027-03-10T15:00:00Z',
    });
    await patients(id, staff).expect(200);

    // Only who opened it.
    await close(id, staff, 'Clínica Fecha').expect(404);
    const refused = await close(id, owner, 'Clínica Fecha').expect(409);
    expect((refused.body as { message: string }).message).toBe(
      'A clínica tem 1 consulta marcada. Cancele antes de encerrar.',
    );
    await patients(id, staff).expect(200);
    await t
      .http()
      .delete(`/clinics/${id}/appointments/${booked}`)
      .set(owner)
      .expect(200);
    await close(id, owner, 'Clínica Fecha').expect(200);

    await patients(id, staff).expect(403);
    await patients(id, owner).expect(403);
    await t.http().get(`/clinics/${id}`).set(owner).expect(404);
    await close(id, owner, 'Clínica Fecha').expect(404);

    const next = await post('/clinics', owner, { name: 'Clínica Nova' });
    await patients(next.id, owner).expect(200);
    await patients(neighbour.id, neighbour.staff).expect(200);
  });

  it('never leaves someone hired meanwhile inside a closed clinic', async () => {
    const db = t.app.get(DataSource);
    for (let round = 0; round < 6; round++) {
      const { id, owner } = await open(`Corrida${round}`);
      const path = round % 2 ? 'receptionists' : 'professionals';
      const [hired, closed] = await Promise.all([
        t
          .http()
          .post(`/clinics/${id}/${path}`)
          .set(owner)
          .send({
            firstName: 'Rita',
            lastName: 'Tarde',
            email: `tarde.${round}@example.test`,
            ...(round % 2 === 0 && { specialty: 'Pilates' }),
          }),
        close(id, owner, `Clínica Corrida${round}`),
      ]);
      expect(closed.status).toBe(200);
      // In time, refused because it closed, or already without the link.
      expect([201, 403, 409]).toContain(hired.status);
      expect(
        await db.query(`SELECT "id" FROM "users" WHERE "clinicId" = $1`, [id]),
      ).toEqual([]);
      expect(
        await db.query(
          `SELECT "id" FROM "professionals" WHERE "clinicId" = $1 AND "isActive"`,
          [id],
        ),
      ).toEqual([]);
    }
  });

  it('keeps the role of an admin, who cannot hire for it either', async () => {
    const { id, owner } = await open('Admin');
    const admin = await signUp(t, 'Suporte');
    const db = t.app.get(DataSource);
    await db.query(
      `UPDATE "users" SET "role" = 'admin', "clinicId" = $2 WHERE "id" = $1`,
      [admin.userId, id],
    );
    await close(id, owner, 'Clínica Admin').expect(200);
    expect(
      await db.query(`SELECT "role", "clinicId" FROM "users" WHERE "id" = $1`, [
        admin.userId,
      ]),
    ).toEqual([{ role: 'admin', clinicId: null }]);
    await t
      .http()
      .post(`/clinics/${id}/receptionists`)
      .set({ Authorization: `Bearer ${admin.token}` })
      .send({ firstName: 'Rita', lastName: 'X', email: 'x.admin@example.test' })
      .expect(409);
  });

  it('settles the clinics closed before and stops their reminders', async () => {
    const closed = await open('Antiga');
    const working = await open('Aberta');
    const db = t.app.get(DataSource);
    const booked: string[] = [];
    for (const { id, owner, professionalId } of [closed, working]) {
      const patient = await post(`/clinics/${id}/patients`, owner, {
        firstName: 'Carla',
        email: 'carla.lembrete@example.test',
      });
      const appointment = await post(`/clinics/${id}/appointments`, owner, {
        professionalId,
        patientId: patient.id,
        startTime: '2027-03-10T14:00:00Z',
        endTime: '2027-03-10T15:00:00Z',
      });
      booked.push(appointment.id);
    }
    await db.query(`UPDATE "clinics" SET "isActive" = false WHERE "id" = $1`, [
      closed.id,
    ]);
    const runner = db.createQueryRunner();
    try {
      await new ReleaseClosedClinics1797712200000().up(runner);
    } finally {
      await runner.release();
    }
    const schedule = jest
      .spyOn(t.app.get(NotificationService), 'scheduleReminder')
      .mockResolvedValue({} as never);
    await t.app.get(ReminderSweeper).sweep(new Date('2027-03-09T15:00:00Z'));
    expect(schedule.mock.calls).toEqual([
      [expect.objectContaining({ appointmentId: booked[1] })],
    ]);
    await patients(closed.id, closed.staff).expect(403);
    await post('/clinics', closed.owner, { name: 'Recomeço' });
    await patients(working.id, working.staff).expect(200);
    await patients(working.id, working.owner).expect(200);
  });
});
