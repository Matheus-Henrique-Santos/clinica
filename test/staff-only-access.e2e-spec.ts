import { DataSource } from 'typeorm';
import { seedDemoData } from '../src/database/seeds/demo.seed';
import { ReportService } from '../src/modules/reports/services/report.service';
import { createTestApp, signUp, TestApp } from './support/test-app';

describe('Clinic routes are for staff only; reports add money (e2e)', () => {
  let t: TestApp;
  let ownerToken: string;
  let clinic: string;

  beforeAll(async () => {
    t = await createTestApp();
    ownerToken = (await signUp(t, 'Olga')).token;
    const created = await t
      .http()
      .post('/clinics')
      .set({ Authorization: `Bearer ${ownerToken}` })
      .send({ name: 'Clínica Acesso' })
      .expect(201);
    clinic = (created.body as { id: string }).id;
  });

  afterAll(async () => {
    await t?.close();
  });

  it('a patient account linked by the clinic cannot read or change its data', async () => {
    const registered = await t
      .http()
      .post(`/clinics/${clinic}/patients`)
      .set({ Authorization: `Bearer ${ownerToken}` })
      .send({ firstName: 'Pietra', email: 'pietra@example.test' })
      .expect(201);
    const { tempPassword } = registered.body as { tempPassword: string };

    const login = await t
      .http()
      .post('/auth/login')
      .send({ login: 'pietra@example.test', password: tempPassword })
      .expect(201);
    const patient = {
      Authorization: `Bearer ${(login.body as { access_token: string }).access_token}`,
    };
    const base = `/clinics/${clinic}`;

    for (const path of [
      `${base}/patients`,
      `${base}/patients/search?q=a`,
      `${base}/appointments`,
      `${base}/reports/financial/excel?startDate=2026-01-01&endDate=2026-12-31`,
      `${base}/professionals`,
    ]) {
      await t.http().get(path).set(patient).expect(403);
    }
    await t
      .http()
      .post(`${base}/patients`)
      .set(patient)
      .send({ firstName: 'Intrusa' })
      .expect(403);
  });

  it('sums session values as numbers in the financial report', async () => {
    const dataSource = t.app.get(DataSource);
    const { clinicId } = await seedDemoData(dataSource);
    const now = Date.now();

    const report = await t.app
      .get(ReportService)
      .generateFinancialReport(
        clinicId,
        new Date(now - 30 * 86_400_000),
        new Date(now + 86_400_000),
      );

    expect(report.summary.totalAppointments).toBeGreaterThan(0);
    expect(report.summary.totalRevenue).toBe(
      150 * report.summary.totalAppointments,
    );
    expect(report.summary.averageRevenue).toBe(150);
    for (const row of report.data) {
      expect(typeof row['Valor Total']).toBe('number');
    }
  });
});
