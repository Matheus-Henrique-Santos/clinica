import * as ExcelJS from 'exceljs';
import { DataSource } from 'typeorm';
import { DEMO_PASSWORD, seedDemoData } from '../src/database/seeds/demo.seed';
import { ReportService } from '../src/modules/reports/services/report.service';
import { createTestApp, TestApp } from './support/test-app';

describe('Sign-in throttling and owner-only revenue reports (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  async function signIn(login: string, password: string) {
    return t.http().post('/auth/login').send({ login, password });
  }

  it('answers 429 after 10 attempts for the same account, without locking other accounts', async () => {
    for (let attempt = 1; attempt <= 10; attempt++) {
      await signIn('Alvo@Example.test', 'errada').then((r) =>
        expect(r.status).toBe(401),
      );
    }

    const blocked = await signIn('alvo@example.test', 'errada');
    expect(blocked.status).toBe(429);
    expect((blocked.body as { message: string }).message).toContain(
      'Muitas tentativas',
    );

    // Another account from the same address is still answered normally.
    await signIn('outra@example.test', 'errada').then((r) =>
      expect(r.status).toBe(401),
    );
  });

  it('keeps financial and per-professional reports for the owner', async () => {
    const { clinicId } = await seedDemoData(t.app.get(DataSource));
    const tokenOf = async (email: string) => {
      const response = await signIn(email, DEMO_PASSWORD);
      expect(response.status).toBe(201);
      return `Bearer ${(response.body as { access_token: string }).access_token}`;
    };
    const reception = await tokenOf('recepcao@controlador-agendas.local');
    const owner = await tokenOf('dona@controlador-agendas.local');
    const period = 'startDate=2026-01-01&endDate=2026-12-31';
    const base = `/clinics/${clinicId}/reports`;

    for (const path of [
      'financial/excel',
      'financial/pdf',
      'professionals/excel',
      'professionals/pdf',
    ]) {
      await t
        .http()
        .get(`${base}/${path}?${period}`)
        .set({ Authorization: reception })
        .expect(403);
    }
    await t
      .http()
      .get(`${base}/appointments/excel?${period}`)
      .set({ Authorization: reception })
      .expect(200);
    await t
      .http()
      .get(`${base}/financial/excel?${period}`)
      .set({ Authorization: owner })
      .expect(200);
  });

  it('names patients and professionals in the reports instead of showing ids', async () => {
    const dataSource = t.app.get(DataSource);
    const { clinicId } = await seedDemoData(dataSource);
    const now = Date.now();
    const from = new Date(now - 30 * 86_400_000);
    const to = new Date(now + 30 * 86_400_000);
    const reports = t.app.get(ReportService);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;

    const appointments = await reports.generateAppointmentsReport(
      clinicId,
      from,
      to,
    );
    expect(appointments.data.length).toBeGreaterThan(0);
    for (const row of appointments.data) {
      expect(row.Profissional).not.toBe('');
      expect(row.Profissional).not.toMatch(uuid);
      expect(String(row.Paciente)).not.toMatch(uuid);
    }

    const byProfessional = await reports.generateProfessionalReport(
      clinicId,
      from,
      to,
    );
    for (const row of byProfessional.data) {
      expect(row.Profissional).not.toMatch(uuid);
    }
  });

  it('downloads files with the rows filled in, not only the headers', async () => {
    const { clinicId } = await seedDemoData(t.app.get(DataSource));
    const login = await signIn('dona@controlador-agendas.local', DEMO_PASSWORD);
    const owner = {
      Authorization: `Bearer ${(login.body as { access_token: string }).access_token}`,
    };
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const download = async (path: string) => {
      const response = await t
        .http()
        .get(
          `/clinics/${clinicId}/reports/${path}?startDate=${day(-30)}&endDate=${day(0)}`,
        )
        .set(owner)
        .responseType('blob')
        .expect(200);
      return response.body as Buffer;
    };

    for (const report of ['appointments', 'financial', 'professionals']) {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(
        (await download(`${report}/excel`)) as unknown as ArrayBuffer,
      );
      const sheet = workbook.worksheets[0];
      expect(sheet.rowCount).toBeGreaterThan(1);
      sheet.eachRow((row) => {
        expect(row.actualCellCount).toBe(sheet.columnCount);
      });

      const pdf = await download(`${report}/pdf`);
      expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
      // One page object per page: 40 sessions once took more than a hundred.
      const pages = pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g);
      expect(pages?.length).toBeLessThan(6);
    }
  });

  it('rejects a missing, malformed, reversed or over-a-year period with 400', async () => {
    const { clinicId } = await seedDemoData(t.app.get(DataSource));
    const login = await signIn('dona@controlador-agendas.local', DEMO_PASSWORD);
    const owner = {
      Authorization: `Bearer ${(login.body as { access_token: string }).access_token}`,
    };
    const base = `/clinics/${clinicId}/reports/appointments/excel`;

    for (const query of [
      '',
      'startDate=2026-01-01',
      'startDate=01/01/2026&endDate=2026-01-31',
      'startDate=2026-02-30&endDate=2026-03-01',
      'startDate=2026-03-02&endDate=2026-03-01',
      'startDate=2026-01-01&endDate=2027-01-02',
      'startDate=2026-01-01&endDate=2026-01-31&status=inexistente',
    ]) {
      await t.http().get(`${base}?${query}`).set(owner).expect(400);
    }
  });
});
