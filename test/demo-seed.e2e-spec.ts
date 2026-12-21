import { AppointmentType } from '../src/modules/availability/entities/appointment-type.entity';
import { DataSource } from 'typeorm';
import { Appointment } from '../src/modules/appointments/entities/appointment.entity';
import { Evolution } from '../src/modules/evolution/entities/evolution.entity';
import { DEMO_PASSWORD, seedDemoData } from '../src/database/seeds/demo.seed';
import { createTestApp, TestApp } from './support/test-app';

describe('Demo seed (e2e)', () => {
  let t: TestApp;
  let dataSource: DataSource;

  beforeAll(async () => {
    t = await createTestApp();
    dataSource = t.app.get(DataSource);
  });

  afterAll(async () => {
    await t?.close();
  });

  it('creates a usable clinic once and is idempotent', async () => {
    const today = new Date('2027-03-10T12:00:00.000Z');
    const first = await seedDemoData(dataSource, today);
    const counts = async () => ({
      appointments: await dataSource.getRepository(Appointment).count(),
      evolutions: await dataSource.getRepository(Evolution).count(),
      types: await dataSource.getRepository(AppointmentType).count(),
    });
    const afterFirst = await counts();

    const second = await seedDemoData(dataSource, today);

    expect(first.created).toBe(true);
    expect(second).toEqual({ created: false, clinicId: first.clinicId });
    expect(await counts()).toEqual(afterFirst);
    expect(afterFirst.appointments).toBeGreaterThan(0);
    expect(afterFirst.evolutions).toBeGreaterThan(0);
    expect(afterFirst.types).toBe(4);
  });

  it('books nobody on a national holiday', async () => {
    await dataSource.query(
      'TRUNCATE "appointments", "clinics", "users" CASCADE',
    );
    await seedDemoData(dataSource, new Date('2026-12-22T12:00:00.000Z'));
    const days = await dataSource.query<Array<{ day: string }>>(
      `SELECT DISTINCT to_char("startTime", 'YYYY-MM-DD') AS day FROM "appointments" ORDER BY 1`,
    );
    const list = days.map(({ day }) => day);
    expect(list).toContain('2026-12-24');
    expect(list).not.toContain('2026-12-25');
  });

  it('lets the demo owner log in and read only the demo clinic', async () => {
    const login = await t
      .http()
      .post('/auth/login')
      .send({
        email: 'dona@controlador-agendas.local',
        password: DEMO_PASSWORD,
      })
      .expect(201);
    const { access_token: token, user } = login.body as {
      access_token: string;
      user: { clinicId: string };
    };

    const patients = await t
      .http()
      .get(`/clinics/${user.clinicId}/patients`)
      .set({ Authorization: `Bearer ${token}` })
      .expect(200);

    expect(patients.body).toHaveLength(6);
  });
});
