import { DataSource } from 'typeorm';
import { AI_PROVIDER } from '../src/modules/ai/providers/ai-provider';
import { FakeAiProvider } from '../src/modules/ai/providers/fake.provider';
import {
  createTestApp,
  signUp,
  TestApp,
  firstAccess,
} from './support/test-app';

interface Evolution {
  id: string;
  patientId: string;
  professionalId: string;
  evolutionDate: string;
  status: 'draft' | 'signed';
  subjective: string | null;
  contentHash: string | null;
}

interface Timeline {
  evolutions: Array<
    Evolution & {
      integrity: 'ok' | 'altered' | null;
      professionalName: string;
      addenda: Array<{ text: string; authorName: string }>;
    }
  >;
  assessments: Array<{ id: string; status: string; kind: string }>;
}

/**
 * Patient record over HTTP on Postgres, including the triggers that keep
 * signed records and the audit tables unchangeable.
 */
describe('Patient record (e2e)', () => {
  let t: TestApp;
  let db: DataSource;
  let owner: string;
  let clinic: string;
  let ana: { id: string; token: string };
  let beto: { id: string; token: string };
  let patient: string;
  let appointment: string;
  let evolution: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const professional = async (firstName: string, day: string) => {
    const email = `${firstName.toLowerCase()}.${Date.now()}@example.test`;
    const created = await t
      .http()
      .post(`/clinics/${clinic}/professionals`)
      .set(auth(owner))
      .send({
        firstName,
        lastName: 'Fisio',
        specialty: 'Fisioterapia',
        email,
        workDays: [day],
        workStartTime: '08:00',
        workEndTime: '22:00',
      })
      .expect(201);
    const body = created.body as { id: string; tempPassword: string };
    const accessToken = await firstAccess(t, email, body.tempPassword);
    return {
      id: body.id,
      token: accessToken,
    };
  };

  const book = async (
    professionalId: string,
    start: string,
    end: string,
    patientId?: string,
  ) =>
    (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/appointments`)
          .set(auth(owner))
          .send({ professionalId, patientId, startTime: start, endTime: end })
          .expect(201)
      ).body as { id: string }
    ).id;

  const timeline = async (token = owner) =>
    (
      await t
        .http()
        .get(`/clinics/${clinic}/patients/${patient}/record`)
        .set(auth(token))
        .expect(200)
    ).body as Timeline;

  beforeAll(async () => {
    t = await createTestApp();
    db = t.app.get(DataSource);
    owner = (await signUp(t, 'Dona')).token;
    clinic = (
      (
        await t
          .http()
          .post('/clinics')
          .set(auth(owner))
          .send({ name: 'Clínica Prontuário' })
          .expect(201)
      ).body as { id: string }
    ).id;
    ana = await professional('Ana', 'monday');
    beto = await professional('Beto', 'monday');
    patient = (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/patients`)
          .set(auth(owner))
          .send({ firstName: 'Carla', lastName: 'Paciente' })
          .expect(201)
      ).body as { id: string }
    ).id;
    // Monday 2027-03-01 21:00 local is already the 2nd in UTC.
    appointment = await book(
      ana.id,
      '2027-03-01T21:00:00-03:00',
      '2027-03-01T21:50:00-03:00',
      patient,
    );
  });

  afterAll(async () => {
    await t?.close();
  });

  it('lets only the professional of the appointment write its evolution', async () => {
    await t
      .http()
      .post(`/clinics/${clinic}/evolutions`)
      .set(auth(owner))
      .send({ appointmentId: appointment, subjective: 'x' })
      .expect(403);
    await t
      .http()
      .post(`/clinics/${clinic}/evolutions`)
      .set(auth(beto.token))
      .send({ appointmentId: appointment, subjective: 'x' })
      .expect(403);

    // The patient comes from the appointment, never from the body.
    await t
      .http()
      .post(`/clinics/${clinic}/evolutions`)
      .set(auth(ana.token))
      .send({ appointmentId: appointment, patientId: patient })
      .expect(400);

    const ok = await t
      .http()
      .post(`/clinics/${clinic}/evolutions`)
      .set(auth(ana.token))
      .send({
        appointmentId: appointment,
        subjective: 'Dor lombar 6/10, pior ao sentar.',
      })
      .expect(201);
    const body = ok.body as Evolution;
    evolution = body.id;
    expect(body).toMatchObject({
      patientId: patient,
      professionalId: ana.id,
      evolutionDate: '2027-03-01',
      status: 'draft',
    });

    await t
      .http()
      .post(`/clinics/${clinic}/evolutions`)
      .set(auth(ana.token))
      .send({ appointmentId: appointment })
      .expect(409);
  });

  it('keeps drafts editable only by the author', async () => {
    await t
      .http()
      .put(`/clinics/${clinic}/evolutions/${evolution}`)
      .set(auth(beto.token))
      .send({ plan: 'Outra conduta' })
      .expect(403);
    await t
      .http()
      .put(`/clinics/${clinic}/evolutions/${evolution}`)
      .set(auth(ana.token))
      .send({
        objective: 'Flexão lombar limitada, Lasègue negativo.',
        plan: 'Mobilização e core.',
      })
      .expect(200);
  });

  it('freezes the evolution once signed and takes corrections as addenda', async () => {
    const signed = await t
      .http()
      .post(`/clinics/${clinic}/evolutions/${evolution}/sign`)
      .set(auth(ana.token))
      .expect(200);
    expect(signed.body).toMatchObject({ status: 'signed' });
    expect((signed.body as Evolution).contentHash).toMatch(/^[0-9a-f]{64}$/);

    await t
      .http()
      .put(`/clinics/${clinic}/evolutions/${evolution}`)
      .set(auth(ana.token))
      .send({ plan: 'mudou' })
      .expect(409);
    await t
      .http()
      .delete(`/clinics/${clinic}/evolutions/${evolution}`)
      .set(auth(ana.token))
      .expect(409);

    await t
      .http()
      .post(`/clinics/${clinic}/evolutions/${evolution}/addenda`)
      .set(auth(beto.token))
      .send({ text: 'Paciente trouxe ressonância: protrusão L4-L5.' })
      .expect(201);

    const record = await timeline(ana.token);
    expect(record.evolutions).toHaveLength(1);
    expect(record.evolutions[0]).toMatchObject({
      integrity: 'ok',
      professionalName: 'Ana Fisio',
      addenda: [
        {
          text: 'Paciente trouxe ressonância: protrusão L4-L5.',
          authorName: 'Beto Fisio',
        },
      ],
    });
  });

  it('refuses blank signatures and addenda on drafts', async () => {
    const other = await book(
      ana.id,
      '2027-03-08T10:00:00-03:00',
      '2027-03-08T11:00:00-03:00',
      patient,
    );
    const draft = (
      (
        await t
          .http()
          .post(`/clinics/${clinic}/evolutions`)
          .set(auth(ana.token))
          .send({ appointmentId: other, subjective: '   ' })
          .expect(201)
      ).body as Evolution
    ).id;
    await t
      .http()
      .post(`/clinics/${clinic}/evolutions/${draft}/sign`)
      .set(auth(ana.token))
      .expect(422);
    await t
      .http()
      .post(`/clinics/${clinic}/evolutions/${draft}/addenda`)
      .set(auth(ana.token))
      .send({ text: 'nota' })
      .expect(422);
    await t
      .http()
      .delete(`/clinics/${clinic}/evolutions/${draft}`)
      .set(auth(ana.token))
      .expect(204);
  });

  it('refuses an evolution for a booking without patient', async () => {
    const contact = await book(
      ana.id,
      '2027-03-15T10:00:00-03:00',
      '2027-03-15T11:00:00-03:00',
    );
    await t
      .http()
      .post(`/clinics/${clinic}/evolutions`)
      .set(auth(ana.token))
      .send({ appointmentId: contact, subjective: 'x' })
      .expect(422);
  });

  it('records assessments with the same signing rules', async () => {
    const created = await t
      .http()
      .post(`/clinics/${clinic}/assessments`)
      .set(auth(ana.token))
      .send({
        patientId: patient,
        kind: 'initial',
        assessmentDate: '2027-03-01',
        chiefComplaint: 'Lombalgia há 3 meses',
        allergies: 'Dipirona',
      })
      .expect(201);
    const id = (created.body as { id: string }).id;
    await t
      .http()
      .post(`/clinics/${clinic}/assessments/${id}/sign`)
      .set(auth(ana.token))
      .expect(200);
    await t
      .http()
      .put(`/clinics/${clinic}/assessments/${id}`)
      .set(auth(ana.token))
      .send({ goals: 'x' })
      .expect(409);
    expect((await timeline()).assessments).toMatchObject([
      { id, status: 'signed', kind: 'initial' },
    ]);
    await t
      .http()
      .post(`/clinics/${clinic}/assessments`)
      .set(auth(ana.token))
      .send({
        patientId: '00000000-0000-4000-8000-000000000000',
        kind: 'initial',
        assessmentDate: '2027-03-01',
      })
      .expect(422);
  });

  it('lets the database refuse edits to signed records and audit rows', async () => {
    await expect(
      db.query(
        `UPDATE "evolutions" SET "plan" = 'adulterado' WHERE "id" = $1`,
        [evolution],
      ),
    ).rejects.toThrow(/immutable/);
    await expect(
      db.query(`DELETE FROM "clinical_access_logs"`),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.query(`UPDATE "clinical_addenda" SET "text" = 'x'`),
    ).rejects.toThrow(/append-only/);
  });

  it('flags a signed record whose content no longer matches its hash', async () => {
    await db.query(
      `ALTER TABLE "evolutions" DISABLE TRIGGER "evolutions_signed_immutable"`,
    );
    await db.query(
      `UPDATE "evolutions" SET "plan" = 'adulterado' WHERE "id" = $1`,
      [evolution],
    );
    await db.query(
      `ALTER TABLE "evolutions" ENABLE TRIGGER "evolutions_signed_immutable"`,
    );
    expect((await timeline()).evolutions[0].integrity).toBe('altered');
  });

  it('sends nothing to the AI until the clinic owner turns it on', async () => {
    const fake = t.app.get<FakeAiProvider>(AI_PROVIDER);
    fake.lastRequest = undefined;
    const refused = await t
      .http()
      .post(`/clinics/${clinic}/ai/record-assist`)
      .set(auth(ana.token))
      .send({ action: 'correct', patientId: patient, fields: { plan: 'x' } })
      .expect(403);
    expect((refused.body as { message: string }).message).toMatch(
      /Configurações/,
    );
    await t
      .http()
      .post(`/clinics/${clinic}/patients/${patient}/chat`)
      .set(auth(ana.token))
      .send({ question: 'Como está?' })
      .expect(403);
    expect(fake.lastRequest).toBeUndefined();
    const [{ n }]: Array<{ n: number }> = await db.query(
      `SELECT count(*)::int AS n FROM "patient_record_chunks" WHERE "patientId" = $1`,
      [patient],
    );
    expect(n).toBe(0);

    // A professional cannot give the consent; the owner can.
    await t
      .http()
      .put(`/clinics/${clinic}`)
      .set(auth(ana.token))
      .send({ aiEnabled: true })
      .expect((res) => expect([403, 404]).toContain(res.status));
    const on = await t
      .http()
      .put(`/clinics/${clinic}`)
      .set(auth(owner))
      .send({ aiEnabled: true })
      .expect(200);
    expect(on.body).toMatchObject({ aiEnabled: true });
    expect((on.body as { aiEnabledAt: string }).aiEnabledAt).toEqual(
      expect.any(String),
    );
  });

  it('proposes corrections through the AI assistant and logs usage, not text', async () => {
    const res = await t
      .http()
      .post(`/clinics/${clinic}/ai/record-assist`)
      .set(auth(ana.token))
      .send({
        action: 'correct',
        patientId: patient,
        fields: { subjective: 'carla  relata dor menor', plan: 'manter' },
      })
      .expect(200);
    expect(res.body).toMatchObject({
      action: 'correct',
      // The name goes out as a placeholder and comes back as written.
      fields: { subjective: 'carla relata dor menor.', plan: 'Manter.' },
    });

    await t
      .http()
      .post(`/clinics/${clinic}/ai/record-assist`)
      .set(auth(owner))
      .send({ action: 'suggest', patientId: patient, fields: {} })
      .expect(403);
    await t
      .http()
      .post(`/clinics/${clinic}/ai/record-assist`)
      .set(auth(ana.token))
      .send({ action: 'rewrite', patientId: patient })
      .expect(400);

    const usage = (
      await t
        .http()
        .get(`/clinics/${clinic}/ai/usage`)
        .set(auth(owner))
        .expect(200)
    ).body as { features: Array<{ feature: string; requests: number }> };
    expect(usage.features).toEqual([
      expect.objectContaining({ feature: 'record.correct', requests: 1 }),
    ]);
  });

  it('finds evidence citing only the articles the search returned', async () => {
    const res = await t
      .http()
      .post(`/clinics/${clinic}/ai/evidence`)
      .set(auth(ana.token))
      .send({
        patientId: patient,
        question: 'Exercício reduz lombalgia crônica?',
      })
      .expect(200);
    const body = res.body as {
      query: string;
      articles: Array<{ pmid: string; url: string }>;
      points: Array<{ pmids: string[] }>;
    };
    const returned = new Set(body.articles.map((a) => a.pmid));
    expect(body.articles.length).toBeGreaterThan(0);
    expect(body.articles[0].url).toMatch(
      /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\//,
    );
    expect(body.points.length).toBeGreaterThan(0);
    expect(
      body.points.every((p) => p.pmids.every((id) => returned.has(id))),
    ).toBe(true);

    await t
      .http()
      .post(`/clinics/${clinic}/ai/evidence`)
      .set(auth(ana.token))
      .send({ patientId: patient })
      .expect(422);
  });

  it('answers questions about the patient from the record, with sources', async () => {
    const ask = (token: string, question: string) =>
      t
        .http()
        .post(`/clinics/${clinic}/patients/${patient}/chat`)
        .set(auth(token))
        .send({ question });

    const res = await ask(ana.token, 'Como está a dor lombar?').expect(201);
    const body = res.body as {
      notice: string;
      replied: {
        role: string;
        content: string;
        citations: Array<{ n: number; label: string; sourceId: string }>;
      };
    };
    expect(body.notice).toMatch(/Apoio à decisão/);
    expect(body.replied.role).toBe('assistant');
    expect(body.replied.content).toContain('[1]');
    expect(body.replied.citations[0]).toMatchObject({ n: 1 });
    expect(body.replied.citations[0].label).toMatch(
      /^(Evolução|Avaliação|Adendo|Agenda) de \d{2}\/\d{2}\/\d{4}$/,
    );

    // The patient's name goes to the model only as a placeholder.
    const sent = JSON.stringify(
      t.app.get<FakeAiProvider>(AI_PROVIDER).lastRequest,
    );
    expect(sent).toContain('[PACIENTE_');
    expect(sent).not.toMatch(/Carla|Paciente Pacote/);

    const history = (
      await t
        .http()
        .get(`/clinics/${clinic}/patients/${patient}/chat`)
        .set(auth(ana.token))
        .expect(200)
    ).body as { messages: Array<{ role: string; content: string }> };
    expect(history.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(history.messages[0].content).toBe('Como está a dor lombar?');

    // Threads are per professional; only those who care for the patient.
    await ask(beto.token, 'E a dor?').expect(403);
    await ask(owner, 'E a dor?').expect(403);
    await ask(ana.token, '').expect(400);
    await ask(ana.token, '   ').expect(400);

    // Emoji before the name used to shift the redaction and send the name.
    await ask(ana.token, '👍👍👍👍👍👍 Carla melhorou?').expect(201);
    const withEmoji = JSON.stringify(
      t.app.get<FakeAiProvider>(AI_PROVIDER).lastRequest,
    );
    expect(withEmoji).toContain('👍👍👍👍👍👍 [PACIENTE_');
    expect(withEmoji).not.toMatch(/Carla|arla/);

    // A patient who refused the assistant: nothing goes out, for anyone.
    await t
      .http()
      .put(`/clinics/${clinic}/patients/${patient}`)
      .set(auth(owner))
      .send({ aiOptOut: true })
      .expect(200);
    const fake = t.app.get<FakeAiProvider>(AI_PROVIDER);
    fake.lastRequest = undefined;
    const optedOut = await ask(ana.token, 'E a dor?').expect(403);
    expect((optedOut.body as { message: string }).message).toMatch(
      /O paciente não autorizou o uso de IA/,
    );
    await t
      .http()
      .post(`/clinics/${clinic}/ai/record-assist`)
      .set(auth(ana.token))
      .send({ action: 'correct', patientId: patient, fields: { plan: 'x' } })
      .expect(403);
    expect(fake.lastRequest).toBeUndefined();
    // The record tells the screen, which then offers no assistant at all.
    const refused = await t
      .http()
      .get(`/clinics/${clinic}/patients/${patient}/record`)
      .set(auth(ana.token))
      .expect(200);
    expect(
      (refused.body as { patient: { aiOptOut: boolean } }).patient.aiOptOut,
    ).toBe(true);
    await t
      .http()
      .put(`/clinics/${clinic}/patients/${patient}`)
      .set(auth(owner))
      .send({ aiOptOut: false })
      .expect(200);

    const chunks: Array<{ sourceType: string }> = await db.query(
      `SELECT "sourceType", count(*)::int AS n FROM "patient_record_chunks" WHERE "patientId" = $1 GROUP BY 1 ORDER BY 1`,
      [patient],
    );
    expect(chunks.map((c) => c.sourceType)).toEqual(
      expect.arrayContaining([
        'evolution',
        'assessment',
        'addendum',
        'schedule',
      ]),
    );
  });

  it('keeps reception and platform admins out of health data', async () => {
    const staff = async (name: string, role: string) => {
      const account = await signUp(t, name);
      await db.query(
        `UPDATE "users" SET "role" = $1, "clinicId" = $2 WHERE "id" = $3`,
        [role, clinic, account.userId],
      );
      return account.token;
    };
    const reception = await staff('Recepcao', 'receptionist');
    const admin = await staff('Admin', 'admin');

    for (const token of [reception, admin]) {
      await t
        .http()
        .get(`/clinics/${clinic}/patients/${patient}/record`)
        .set(auth(token))
        .expect(403);
      await t
        .http()
        .get(`/clinics/${clinic}/evolutions/${evolution}`)
        .set(auth(token))
        .expect(403);
    }
    await t
      .http()
      .post(`/clinics/${clinic}/assessments`)
      .set(auth(reception))
      .send({
        patientId: patient,
        kind: 'initial',
        assessmentDate: '2027-03-01',
      })
      .expect(403);
    // Nor can reception mint a professional login to get in.
    await t
      .http()
      .post(`/clinics/${clinic}/professionals`)
      .set(auth(reception))
      .send({
        firstName: 'Falso',
        lastName: 'Fisio',
        specialty: 'Fisioterapia',
        email: 'falso@example.test',
      })
      .expect(403);
  });

  it('shows the owner who opened or changed the record', async () => {
    await t
      .http()
      .get(`/clinics/${clinic}/patients/${patient}/record/access-log`)
      .set(auth(ana.token))
      .expect(403);
    const log = (
      await t
        .http()
        .get(`/clinics/${clinic}/patients/${patient}/record/access-log`)
        .set(auth(owner))
        .expect(200)
    ).body as Array<{ action: string; userName: string }>;

    const actions = log.map((e) => `${e.userName}:${e.action}`);
    expect(actions).toEqual(
      expect.arrayContaining([
        'Ana Fisio:create',
        'Ana Fisio:update',
        'Ana Fisio:sign',
        'Beto Fisio:addendum',
        'Ana Fisio:view',
        'Dona Teste:view',
      ]),
    );
  });
});
