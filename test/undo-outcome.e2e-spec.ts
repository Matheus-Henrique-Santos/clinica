import { DataSource } from 'typeorm';
import { APPOINTMENTS_CLOCK } from '../src/modules/appointments/services/appointments/appointments.service';
import { AppointmentStatusChange } from '../src/modules/appointments/entities/appointment-status-change.entity';
import {
  createTestApp,
  firstAccess,
  signUp,
  TestApp,
} from './support/test-app';

type Auth = { Authorization: string };
type Body = { id: string; tempPassword: string; message: string };

describe('Undoing done or no-show marked by mistake (e2e)', () => {
  let t: TestApp;
  let base: string;
  let owner: Auth & { userId: string };
  let ana: { id: string; userId: string; auth: Auth };
  let beto: { id: string; auth: Auth };
  let patient: string;
  let hour = 8;
  /** Server clock, moved by each test. */
  let now = new Date('2027-03-01T15:00:00Z');

  const send = async (
    method: 'post' | 'put',
    path: string,
    auth: Auth,
    body: object,
    status: number,
  ) =>
    (
      await t
        .http()
        [method](`${base}${path}`)
        .set(auth)
        .send(body)
        .expect(status)
    ).body as Body;

  const hire = async (firstName: string) => {
    const email = `${firstName.toLowerCase()}.desfazer@example.test`;
    const { id, tempPassword } = await send(
      'post',
      '/professionals',
      owner,
      {
        firstName,
        lastName: 'Fisio',
        specialty: 'Pilates',
        email,
        workDays: ['monday'],
        workStartTime: '08:00',
        workEndTime: '18:00',
      },
      201,
    );
    const token = await firstAccess(t, email, tempPassword);
    const { userId } = (
      await t.http().get(`${base}/professionals/${id}`).set(owner).expect(200)
    ).body as { userId: string };
    return { id, userId, auth: { Authorization: `Bearer ${token}` } };
  };

  /** A confirmed session of Ana's on Monday 01/03/2027, before "now". */
  const confirmed = async () => {
    const start = String(hour++).padStart(2, '0');
    const { id } = await send(
      'post',
      '/appointments',
      owner,
      {
        professionalId: ana.id,
        patientId: patient,
        startTime: `2027-03-01T${start}:00:00-03:00`,
        endTime: `2027-03-01T${start}:50:00-03:00`,
      },
      201,
    );
    await send(
      'put',
      `/appointments/${id}/status`,
      owner,
      { status: 'confirmed' },
      200,
    );
    return id;
  };

  const mark = (id: string, status: string, auth: Auth = ana.auth) =>
    send('put', `/appointments/${id}/status`, auth, { status }, 200);
  const undo = (id: string, status: number, auth: Auth = ana.auth) =>
    send('post', `/appointments/${id}/undo-outcome`, auth, {}, status);
  const minutesLater = (minutes: number, from: Date) =>
    new Date(from.getTime() + minutes * 60_000);

  beforeAll(async () => {
    t = await createTestApp({
      override: (builder) =>
        builder.overrideProvider(APPOINTMENTS_CLOCK).useValue(() => now),
    });
    const session = await signUp(t, 'Dona');
    owner = {
      Authorization: `Bearer ${session.token}`,
      userId: session.userId,
    };
    const created = await t
      .http()
      .post('/clinics')
      .set(owner)
      .send({ name: 'Clínica Desfazer' })
      .expect(201);
    base = `/clinics/${(created.body as { id: string }).id}`;
    ana = await hire('Ana');
    beto = await hire('Beto');
    patient = (
      await send('post', '/patients', owner, { firstName: 'Carla' }, 201)
    ).id;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('confirms a done session again within 15 minutes and keeps who did what', async () => {
    const id = await confirmed();
    const markedAt = (now = new Date('2027-03-01T15:00:00Z'));
    const done = (await mark(id, 'completed')) as unknown as {
      outcomeAt: string;
      outcomeBy: string;
    };
    expect(new Date(done.outcomeAt)).toEqual(markedAt);
    expect(done.outcomeBy).toBe(ana.userId);

    now = minutesLater(15, markedAt);
    expect(await undo(id, 200)).toMatchObject({
      status: 'confirmed',
      outcomeAt: null,
      outcomeBy: null,
    });

    // Marked again, by the reception this time: a fresh window.
    now = minutesLater(20, markedAt);
    await mark(id, 'no_show', owner);
    now = minutesLater(34, markedAt);
    await undo(id, 200, owner);

    const history = await t.app
      .get(DataSource)
      .manager.find(AppointmentStatusChange, {
        where: { appointmentId: id },
        order: { createdAt: 'ASC' },
      });
    expect(
      history.map(({ fromStatus, toStatus, undo, userId }) => [
        fromStatus,
        toStatus,
        undo,
        userId,
      ]),
    ).toEqual([
      ['pending', 'confirmed', false, owner.userId],
      ['confirmed', 'completed', false, ana.userId],
      ['completed', 'confirmed', true, ana.userId],
      ['confirmed', 'no_show', false, owner.userId],
      ['no_show', 'confirmed', true, owner.userId],
    ]);
  });

  it('refuses once the window is over, for a session never marked, and twice in a row (409)', async () => {
    const id = await confirmed();
    const markedAt = (now = new Date('2027-03-01T16:00:00Z'));
    await mark(id, 'completed');

    now = minutesLater(16, markedAt);
    expect((await undo(id, 409)).message).toMatch(/prazo para desfazer acabou/);

    const never = await confirmed();
    expect((await undo(never, 409)).message).toMatch(/realizada ou falta/);

    const twice = await confirmed();
    await mark(twice, 'no_show');
    await undo(twice, 200);
    await undo(twice, 409);
  });

  it('keeps a session whose note is signed: it is corrected with an addendum', async () => {
    const id = await confirmed();
    now = new Date('2027-03-01T17:00:00Z');
    await mark(id, 'completed');
    const evolution = await send(
      'post',
      '/evolutions',
      ana.auth,
      { appointmentId: id, subjective: 'Dor lombar 4/10.' },
      201,
    );
    await send('post', `/evolutions/${evolution.id}/sign`, ana.auth, {}, 200);

    expect((await undo(id, 409)).message).toMatch(/assinada no prontuário/);
  });

  it("is never done on a colleague's session or another clinic's", async () => {
    const id = await confirmed();
    now = new Date('2027-03-01T17:30:00Z');
    await mark(id, 'completed');

    await undo(id, 403, beto.auth);

    const intruder = await signUp(t, 'Outra');
    const other = await t
      .http()
      .post('/clinics')
      .set({ Authorization: `Bearer ${intruder.token}` })
      .send({ name: 'Outra Clínica' })
      .expect(201);
    await t
      .http()
      .post(
        `/clinics/${(other.body as { id: string }).id}/appointments/${id}/undo-outcome`,
      )
      .set({ Authorization: `Bearer ${intruder.token}` })
      .expect(404);
    await t
      .http()
      .post(`${base}/appointments/${id}/undo-outcome`)
      .set({ Authorization: `Bearer ${intruder.token}` })
      .expect(403);

    await undo(id, 200);
  });

  it('gives a no-show its hour back only while no one else took it', async () => {
    const id = await confirmed();
    now = new Date('2027-03-01T18:00:00Z');
    await mark(id, 'no_show');
    const { startTime, endTime } = (
      await t.http().get(`${base}/appointments/${id}`).set(owner).expect(200)
    ).body as { startTime: string; endTime: string };
    // The reception fits someone else into the hour the no-show freed.
    const fitted = await send(
      'post',
      '/appointments',
      owner,
      { professionalId: ana.id, startTime, endTime },
      201,
    );

    expect((await undo(id, 409)).message).toMatch(/já foi ocupado/);

    await send(
      'put',
      `/appointments/${fitted.id}/status`,
      owner,
      { status: 'cancelled' },
      200,
    );
    await undo(id, 200, owner);
  });

  it('keeps the history of cancellations too, and never lets it be edited', async () => {
    const id = await confirmed();
    await t
      .http()
      .delete(`${base}/appointments/${id}`)
      .set(ana.auth)
      .expect(200);

    const { manager } = t.app.get(DataSource);
    const rows = await manager.find(AppointmentStatusChange, {
      where: { appointmentId: id },
      order: { createdAt: 'ASC' },
    });
    expect(rows.map((row) => [row.toStatus, row.userId])).toEqual([
      ['confirmed', owner.userId],
      ['cancelled', ana.userId],
    ]);
    await expect(
      manager.query(
        `UPDATE "appointment_status_changes" SET "userId" = NULL WHERE id = $1`,
        [rows[1].id],
      ),
    ).rejects.toThrow(/append-only/);
    await expect(
      manager.query(`DELETE FROM "appointment_status_changes" WHERE id = $1`, [
        rows[1].id,
      ]),
    ).rejects.toThrow(/append-only/);
  });
});
