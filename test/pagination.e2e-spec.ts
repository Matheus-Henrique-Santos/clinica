import { DataSource } from 'typeorm';
import { createTestApp, signUp, TestApp } from './support/test-app';

type Named = { id: string; firstName: string };

/**
 * Lists never return a clinic's whole history: patients and professionals
 * come in pages with the total in X-Total-Count, and appointments always
 * cover a bounded window.
 */
describe('Paged listings (e2e)', () => {
  let t: TestApp;
  let db: DataSource;
  let token: string;
  let clinic: string;
  let professionalId: string;
  const patientIds: string[] = [];

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const DAY = 86_400_000;

  beforeAll(async () => {
    t = await createTestApp();
    db = t.app.get(DataSource);
    token = (await signUp(t, 'Pietra')).token;

    clinic = (
      (
        await t
          .http()
          .post('/clinics')
          .set(auth())
          .send({ name: 'Clínica Paginada' })
          .expect(201)
      ).body as { id: string }
    ).id;

    // 105 patients named P000..P104 so name order is predictable.
    for (let i = 0; i < 105; i++) {
      const created = await t
        .http()
        .post(`/clinics/${clinic}/patients`)
        .set(auth())
        .send({
          firstName: `P${String(i).padStart(3, '0')}`,
          lastName:
            i === 9
              ? 'Conceição Teste'
              : i === 11
                ? 'ÉRICA ÂNGELA Teste'
                : 'Teste',
          cpf: i === 7 ? '123.456.789-09' : undefined,
          phone: i === 8 ? '(11) 98888-7777' : undefined,
        })
        .expect(201);
      patientIds.push((created.body as { id: string }).id);
    }
    // An inactive patient never shows up nor counts.
    await db.query(`UPDATE "patients" SET "isActive" = false WHERE "id" = $1`, [
      patientIds[104],
    ]);

    professionalId = (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/professionals`)
          .set(auth())
          .send({
            firstName: 'Rui',
            lastName: 'Fisio',
            specialty: 'Fisioterapia',
            email: `rui.${Date.now()}@example.test`,
          })
          .expect(201)
      ).body as { id: string }
    ).id;

    const appointment = (offsetDays: number) =>
      db.query(
        `INSERT INTO "appointments" ("clinicId", "patientId", "professionalId", "startTime", "endTime")
         VALUES ($1, $2, $3, $4, $5) RETURNING "id"`,
        [
          clinic,
          patientIds[0],
          professionalId,
          new Date(Date.now() + offsetDays * DAY),
          new Date(Date.now() + offsetDays * DAY + 3_000_000),
        ],
      );
    await appointment(-45);
    await appointment(-2);
    await appointment(3);
    await appointment(45);
  });

  afterAll(async () => {
    await t.close();
  });

  const listPatients = (query = '') =>
    t.http().get(`/clinics/${clinic}/patients${query}`).set(auth());

  it('returns the first 50 active patients by name and the total in a header', async () => {
    const response = await listPatients().expect(200);
    const body = response.body as Named[];

    expect(body).toHaveLength(50);
    expect(body[0].firstName).toBe('P000');
    expect(body[49].firstName).toBe('P049');
    expect(response.headers['x-total-count']).toBe('104');
  });

  it('walks the list with limit and offset without repeating anyone', async () => {
    const seen = new Set<string>();
    for (let offset = 0; offset < 104; offset += 40) {
      const page = (
        await listPatients(`?limit=40&offset=${offset}`).expect(200)
      ).body as Named[];
      page.forEach((p) => seen.add(p.id));
    }
    expect(seen.size).toBe(104);
    expect(seen.has(patientIds[104])).toBe(false);

    const last = (await listPatients('?limit=40&offset=80').expect(200))
      .body as Named[];
    expect(last.map((p) => p.firstName)).toEqual(
      Array.from(
        { length: 24 },
        (_, i) => `P${String(80 + i).padStart(3, '0')}`,
      ),
    );
  });

  it.each([
    ['?limit=101'],
    ['?limit=0'],
    ['?offset=-1'],
    ['?limit=abc'],
    ['?page=2'],
  ])('rejects %s with 400', async (query) => {
    await listPatients(query).expect(400);
  });

  it('accepts the maximum page size of 100', async () => {
    const response = await listPatients('?limit=100').expect(200);
    expect(response.body).toHaveLength(100);
  });

  it('pages professionals the same way', async () => {
    const response = await t
      .http()
      .get(`/clinics/${clinic}/professionals?limit=1`)
      .set(auth())
      .expect(200);
    expect(response.body).toHaveLength(1);
    expect(response.headers['x-total-count']).toBe('1');
  });

  describe('patient search', () => {
    const search = (q: string) =>
      t
        .http()
        .get(`/clinics/${clinic}/patients/search`)
        .query({ q })
        .set(auth())
        .expect(200)
        .then((r) => (r.body as Named[]).map((p) => p.firstName));

    it('matches the full name, CPF or phone, by digits too', async () => {
      expect(await search('P010 Teste')).toEqual(['P010']);
      expect(await search('12345678909')).toEqual(['P007']);
      expect(await search('98888-7777')).toEqual(['P008']);
      expect(await search('988887777')).toEqual(['P008']);
    });

    it('ignores accents and case in the name', async () => {
      expect(await search('conceicao')).toEqual(['P009']);
      expect(await search('CONCEIÇÃO teste')).toEqual(['P009']);
      // Upper-case accents fold too, whatever the database locale.
      expect(await search('erica angela')).toEqual(['P011']);
      expect(await search('Érica')).toEqual(['P011']);
    });

    it('rejects a repeated or oversized q with 400', async () => {
      await t
        .http()
        .get(`/clinics/${clinic}/patients/search?q=a&q=b`)
        .set(auth())
        .expect(400);
      await t
        .http()
        .get(`/clinics/${clinic}/patients/search`)
        .query({ q: 'x'.repeat(101) })
        .set(auth())
        .expect(400);
    });

    it('takes wildcards literally and caps results at 20', async () => {
      expect(await search('%')).toEqual([]);
      expect(await search('_')).toEqual([]);
      expect(await search('Teste')).toHaveLength(20);
      expect(await search('   ')).toEqual([]);
    });
  });

  describe('appointments', () => {
    const list = (query = '') =>
      t.http().get(`/clinics/${clinic}/appointments${query}`).set(auth());

    it('without a window covers only 30 days before and after now', async () => {
      const response = await list().expect(200);
      expect(response.body).toHaveLength(2);
    });

    it('still honours an explicit window', async () => {
      const from = new Date(Date.now() + 40 * DAY).toISOString();
      const to = new Date(Date.now() + 50 * DAY).toISOString();
      const response = await list(
        `?startDate=${encodeURIComponent(from)}&endDate=${encodeURIComponent(to)}`,
      ).expect(200);
      expect(response.body).toHaveLength(1);
    });
  });
});
