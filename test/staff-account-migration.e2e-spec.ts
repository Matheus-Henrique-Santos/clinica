import { DataSource } from 'typeorm';
import { StaffAccountLifecycle1797705600000 } from '../src/database/migrations/1797705600000-StaffAccountLifecycle';
import { ReleaseFormerStaff1797707400000 } from '../src/database/migrations/1797707400000-ReleaseFormerStaff';
import { MustChangePassword1797710400000 } from '../src/database/migrations/1797710400000-MustChangePassword';
import { createTestApp, signUp, TestApp } from './support/test-app';

/** Accounts left in the state older versions produced. */
describe('Staff account migration (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  it('settles who left, who was promoted and who is only a patient', async () => {
    const db = t.app.get(DataSource);
    const clinic = '00000000-0000-4000-8000-00000000000a';
    const set = async (name: string, role: string, clinicId: string | null) => {
      const { userId } = await signUp(t, name);
      await db.query(
        `UPDATE "users" SET "role" = $2, "clinicId" = $3 WHERE "id" = $1`,
        [userId, role, clinicId],
      );
      return userId;
    };
    const left = await set('Saiu', 'professional', null);
    const promoted = await set('Promovida', 'receptionist', clinic);
    const desk = await set('Balcao', 'receptionist', clinic);
    const patient = await set('Paciente', 'patient', clinic);
    const owner = await set('Dona', 'clinic_owner', clinic);
    await db.query(
      `INSERT INTO "professionals" ("userId", "clinicId", "firstName", "lastName", "specialty", "isActive") VALUES ($1, $2, 'P', 'P', 'x', true)`,
      [promoted, clinic],
    );

    const runner = db.createQueryRunner();
    try {
      const migration = new StaffAccountLifecycle1797705600000();
      await migration.down(runner);
      await migration.up(runner);
    } finally {
      await runner.release();
    }

    const rows = await db.query<
      Array<{ id: string; role: string; clinicId: string | null }>
    >(`SELECT "id", "role", "clinicId" FROM "users"`);
    const of = (id: string) => {
      const { role, clinicId } = rows.find((row) => row.id === id)!;
      return [role, clinicId];
    };
    expect(of(left)).toEqual(['patient', null]);
    expect(of(promoted)).toEqual(['professional', clinic]);
    expect(of(desk)).toEqual(['receptionist', clinic]);
    expect(of(patient)).toEqual(['patient', null]);
    expect(of(owner)).toEqual(['clinic_owner', clinic]);
  });

  it('releases who came back as a patient with the role of a professional', async () => {
    const db = t.app.get(DataSource);
    const clinic = '00000000-0000-4000-8000-00000000000b';
    const join = async (name: string, isActive: boolean) => {
      const { userId } = await signUp(t, name);
      await db.query(
        `UPDATE "users" SET "role" = 'professional', "clinicId" = $2 WHERE "id" = $1`,
        [userId, clinic],
      );
      await db.query(
        `INSERT INTO "professionals" ("userId", "clinicId", "firstName", "lastName", "specialty", "isActive") VALUES ($1, $2, 'P', 'P', 'x', $3)`,
        [userId, clinic, isActive],
      );
      return userId;
    };
    const former = await join('Antiga', false);
    // Never worked here: a former professional of another clinic, now a patient.
    const elsewhere = await join('Vizinha', false);
    await db.query(
      `UPDATE "professionals" SET "clinicId" = 'outra' WHERE "userId" = $1`,
      [elsewhere],
    );
    const current = await join('Atual', true);

    const runner = db.createQueryRunner();
    try {
      await new ReleaseFormerStaff1797707400000().up(runner);
    } finally {
      await runner.release();
    }

    const roles = await db.query<Array<{ id: string; role: string }>>(
      `SELECT "id", "role" FROM "users" WHERE "id" IN ($1, $2, $3)`,
      [former, elsewhere, current],
    );
    expect(Object.fromEntries(roles.map(({ id, role }) => [id, role]))).toEqual(
      {
        [former]: 'patient',
        [elsewhere]: 'patient',
        [current]: 'professional',
      },
    );
  });

  it('asks a new password from everyone who still has one an owner handed out', async () => {
    const db = t.app.get(DataSource);
    const account = async (name: string, changes: Record<string, unknown>) => {
      const { userId } = await signUp(t, name);
      const set = Object.keys(changes).map((key, i) => `"${key}" = $${i + 2}`);
      if (set.length) {
        await db.query(`UPDATE "users" SET ${set.join(', ')} WHERE "id" = $1`, [
          userId,
          ...Object.values(changes),
        ]);
      }
      return userId;
    };
    const handed = { passwordChangedAt: new Date() };
    const desk = await account('Mesa', { role: 'receptionist' });
    const physio = await account('Fisio', { role: 'professional', ...handed });
    const left = await account('Exequipe', handed);
    // Left the team, then opened a clinic of her own with the same password.
    const opened = await account('Abriu', { role: 'clinic_owner', ...handed });
    const longGone = await account('Antes', { role: 'clinic_owner' });
    await db.query(
      `INSERT INTO "professionals" ("userId", "clinicId", "firstName", "lastName", "specialty", "isActive") VALUES ($1, 'antiga', 'P', 'P', 'x', false)`,
      [longGone],
    );
    // Registered as a patient when that still opened an account.
    const treated = await account('Tratada', { role: 'clinic_owner' });
    await db.query(
      `INSERT INTO "patients" ("userId", "clinicId", "firstName") VALUES ($1, 'antiga', 'T')`,
      [treated],
    );
    const owner = await account('Propria', { role: 'clinic_owner' });
    const patient = await account('Cadastro', {});

    const runner = db.createQueryRunner();
    try {
      const migration = new MustChangePassword1797710400000();
      await migration.down(runner);
      await migration.up(runner);
    } finally {
      await runner.release();
    }

    const rows = await db.query<
      Array<{ id: string; mustChangePassword: boolean }>
    >(`SELECT "id", "mustChangePassword" FROM "users"`);
    const asked = (id: string) =>
      rows.find((row) => row.id === id)?.mustChangePassword;
    expect([desk, physio, left, opened, longGone, treated].map(asked)).toEqual(
      Array(6).fill(true),
    );
    expect([owner, patient].map(asked)).toEqual([false, false]);
  });
});
