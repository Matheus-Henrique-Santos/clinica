import { DataSource } from 'typeorm';
import { ClinicClosureSweeper } from '../src/modules/clinics/services/clinics/clinic-closure.sweeper';
import {
  createTestApp,
  firstAccess,
  signUp,
  TestApp,
} from './support/test-app';

type Auth = { Authorization: string };
type Notice = {
  id: string;
  name: string;
  closedAt: string;
  reopenUntil: string;
  canReopen: boolean;
};

describe('Closing and reopening a clinic from the screen (e2e)', () => {
  let t: TestApp;
  let db: DataSource;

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
    return {
      id,
      name: `Clínica ${name}`,
      owner,
      staff,
      professionalId: hired.id,
    };
  };

  const close = (
    id: string,
    auth: Auth,
    name: string,
    password = 'senha-forte-123',
  ) => t.http().post(`/clinics/${id}/close`).set(auth).send({ name, password });
  const reopen = (id: string, auth: Auth) =>
    t.http().post(`/clinics/${id}/reopen`).set(auth).send({});
  const notices = async (auth: Auth) =>
    (await t.http().get('/clinics/closed').set(auth).expect(200))
      .body as Notice[];
  const patients = (id: string, auth: Auth) =>
    t.http().get(`/clinics/${id}/patients`).set(auth);

  beforeAll(async () => {
    t = await createTestApp();
    db = t.app.get(DataSource);
  });

  afterAll(async () => {
    await t?.close();
  });

  it('asks for the name and the password, and changes nothing when either is wrong', async () => {
    const { id, owner, staff } = await open('Confirma');

    const wrongName = await close(id, owner, 'Clínica Outra').expect(400);
    expect(wrongName.body).toMatchObject({ code: 'wrong_clinic_name' });
    const wrongPassword = await close(
      id,
      owner,
      'Clínica Confirma',
      'nao-e-ela',
    ).expect(422);
    expect(wrongPassword.body).toMatchObject({ code: 'wrong_password' });
    await close(id, owner, '').expect(400);
    await close(id, staff, 'Clínica Confirma', 'minha-senha-propria').expect(
      404,
    );
    await patients(id, staff).expect(200);
    await t.http().get(`/clinics/${id}`).set(owner).expect(200);

    // Case and extra spaces do not count.
    await close(id, owner, '  clínica   CONFIRMA ').expect(200);
    await patients(id, staff).expect(403);
  });

  it('says how many appointments are ahead', async () => {
    const { id, owner, professionalId } = await open('Agenda');
    const patient = await post(`/clinics/${id}/patients`, owner, {
      firstName: 'Bia',
    });
    for (const day of ['10', '11']) {
      await post(`/clinics/${id}/appointments`, owner, {
        professionalId,
        patientId: patient.id,
        startTime: `2027-03-${day}T14:00:00Z`,
        endTime: `2027-03-${day}T15:00:00Z`,
      });
    }
    const refused = await close(id, owner, 'Clínica Agenda').expect(409);
    expect(refused.body).toMatchObject({
      code: 'appointments_ahead',
      appointmentsAhead: 2,
      message: 'A clínica tem 2 consultas marcadas. Cancele antes de encerrar.',
    });
  });

  it('tells the team why they are out and lets only the owner reopen it within 30 days', async () => {
    const { id, name, owner, staff, professionalId } = await open('Volta');
    await close(id, owner, name).expect(200);

    // A screen opened before the closing learns why it is refused.
    for (const who of [staff, owner]) {
      expect((await patients(id, who).expect(403)).body).toMatchObject({
        code: 'no_clinic',
      });
    }

    const [forStaff] = await notices(staff);
    expect(forStaff).toMatchObject({ id, name, canReopen: false });
    const [forOwner] = await notices(owner);
    expect(forOwner).toMatchObject({ id, name, canReopen: true });
    expect(
      new Date(forOwner.reopenUntil).getTime() -
        new Date(forOwner.closedAt).getTime(),
    ).toBe(30 * 24 * 60 * 60 * 1000);
    // Gone from the owner's list of clinics.
    expect(
      (await t.http().get('/clinics').set(owner).expect(200)).body,
    ).toEqual([]);

    await reopen(id, staff).expect(404);
    const back = await reopen(id, owner).expect(200);
    expect(back.body).toMatchObject({ restored: 1, notRestored: 0 });

    await patients(id, owner).expect(200);
    await patients(id, staff).expect(200);
    expect(
      await db.query(
        `SELECT "role", "clinicId" FROM "users" u WHERE "email" = $1`,
        [`fisio.${id}@example.test`],
      ),
    ).toEqual([{ role: 'professional', clinicId: id }]);
    expect(
      await db.query(`SELECT "isActive" FROM "professionals" WHERE "id" = $1`, [
        professionalId,
      ]),
    ).toEqual([{ isActive: true }]);
    expect(await notices(staff)).toEqual([]);
    expect(await notices(owner)).toEqual([]);
    expect(
      await db.query(
        `SELECT count(*)::int AS n FROM "clinic_closure_members" WHERE "clinicId" = $1`,
        [id],
      ),
    ).toEqual([{ n: 0 }]);
    await reopen(id, owner).expect(404);

    // And it can be closed again.
    await close(id, owner, name).expect(200);
    await patients(id, staff).expect(403);
  });

  it('does not pull back who went to another clinic meanwhile', async () => {
    const { id, name, owner, staff } = await open('Saiu');
    await close(id, owner, name).expect(200);
    await post('/clinics', staff, { name: 'Consultório da Ana' });

    const back = await reopen(id, owner).expect(200);
    expect(back.body).toMatchObject({ restored: 0 });
    await patients(id, staff).expect(403);
    await patients(id, owner).expect(200);
  });

  it('refuses to reopen once the owner opened another or after 30 days', async () => {
    const first = await open('Nova');
    await close(first.id, first.owner, first.name).expect(200);
    await post('/clinics', first.owner, { name: 'Outra do dono' });
    const busy = await reopen(first.id, first.owner).expect(409);
    expect((busy.body as { message: string }).message).toBe(
      'Sua conta já está vinculada a uma clínica',
    );

    const late = await open('Tarde');
    await close(late.id, late.owner, late.name).expect(200);
    await db.query(
      `UPDATE "clinics" SET "closedAt" = now() - interval '31 days' WHERE "id" = $1`,
      [late.id],
    );
    expect(await notices(late.owner)).toEqual([]);
    expect(await notices(late.staff)).toEqual([]);
    const expired = await reopen(late.id, late.owner).expect(409);
    expect((expired.body as { message: string }).message).toBe(
      'O prazo de 30 dias para reabrir esta clínica terminou.',
    );
    await patients(late.id, late.staff).expect(403);
  });

  it('gives nothing back to a login another clinic took in and let go', async () => {
    const closed = await open('Tomada');
    await close(closed.id, closed.owner, closed.name).expect(200);
    const other = await open('Outra');
    const [{ email: ownerEmail }]: Array<{ email: string }> = await db.query(
      `SELECT u."email" FROM "users" u JOIN "clinics" c ON c."ownerUserId" = u."id"::text WHERE c."id" = $1`,
      [closed.id],
    );
    const staffEmail = `fisio.${closed.id}@example.test`;
    // The other clinic hires both, so its owner knows their passwords, then lets them go.
    for (const email of [ownerEmail, staffEmail]) {
      const hired = await post(
        `/clinics/${other.id}/professionals`,
        other.owner,
        {
          firstName: 'Ex',
          lastName: 'Equipe',
          specialty: 'Pilates',
          email,
        },
      );
      await t
        .http()
        .delete(`/clinics/${other.id}/professionals/${hired.id}`)
        .set(other.owner)
        .expect(200);
      if (email === ownerEmail) {
        const taken: Auth = {
          Authorization: `Bearer ${await firstAccess(t, email, hired.tempPassword)}`,
        };
        expect(await notices(taken)).toEqual([]);
        await reopen(closed.id, taken).expect(404);
      }
    }
    expect(
      await db.query(
        `SELECT count(*)::int AS n FROM "clinic_closure_members" WHERE "clinicId" = $1`,
        [closed.id],
      ),
    ).toEqual([{ n: 0 }]);
  });

  it('answers 400 for an id that is not one', async () => {
    const { owner } = await open('Id');
    await reopen('nao-e-id', owner).expect(400);
    await close('nao-e-id', owner, 'x').expect(400);
  });

  it('forgets who was in the team once the 30 days to reopen are over', async () => {
    const members = async (id: string) =>
      (
        await db.query<Array<{ n: number }>>(
          `SELECT count(*)::int AS "n" FROM "clinic_closure_members" WHERE "clinicId" = $1`,
          [id],
        )
      )[0].n;

    const expired = await open('Vencida');
    await close(expired.id, expired.owner, expired.name).expect(200);
    const recent = await open('Recente');
    await close(recent.id, recent.owner, recent.name).expect(200);
    await db.query(
      `UPDATE "clinics" SET "closedAt" = now() - interval '30 days 1 minute' WHERE "id" = $1`,
      [expired.id],
    );
    await db.query(
      `UPDATE "clinics" SET "closedAt" = now() - interval '29 days 23 hours' WHERE "id" = $1`,
      [recent.id],
    );
    expect(await members(expired.id)).toBe(2);
    expect(await members(recent.id)).toBe(2);

    const sweeper = t.app.get(ClinicClosureSweeper);
    expect(await sweeper.sweep()).toBeGreaterThanOrEqual(2);
    expect(await members(expired.id)).toBe(0);
    expect(await members(recent.id)).toBe(2);
    // A second pass finds nothing of this clinic left.
    await sweeper.sweep();
    expect(await members(recent.id)).toBe(2);

    // Past the deadline it stays refused, and the clinic itself is kept.
    await reopen(expired.id, expired.owner).expect(409);
    const [kept] = await db.query<
      Array<{ isActive: boolean; closed: boolean }>
    >(
      `SELECT "isActive", "closedAt" IS NOT NULL AS "closed" FROM "clinics" WHERE "id" = $1`,
      [expired.id],
    );
    expect(kept).toEqual({ isActive: false, closed: true });

    // Within it, everyone still comes back.
    const back = await reopen(recent.id, recent.owner).expect(200);
    expect(back.body).toMatchObject({ restored: 1, notRestored: 0 });
    await patients(recent.id, recent.staff).expect(200);
  });

  it('shows nothing to whom is in a clinic', async () => {
    const { owner, staff } = await open('Aberta');
    expect(await notices(owner)).toEqual([]);
    expect(await notices(staff)).toEqual([]);
  });
});
