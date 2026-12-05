import { DataSource } from 'typeorm';
import { User, UserRole } from '../src/modules/auth/entities/user.entity';
import { createTestApp, signUp, TestApp } from './support/test-app';

type Body = Record<string, unknown> & { id: string };

interface Professional {
  id: string;
  token: string;
}

/**
 * Patient chart on a real Postgres: drafts private to their author, SOAP
 * required to sign, signed records frozen (service and trigger), addenda,
 * integrity hash and the LGPD access trail.
 */
describe('Clinical records (e2e)', () => {
  let t: TestApp;
  let db: DataSource;
  let owner: string;
  let receptionist: string;
  let clinic: string;
  let patient: string;
  let ana: Professional;
  let bruno: Professional;
  let outsider: Professional;
  let otherClinic: string;
  let anaSession: string;
  let brunoSession: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const url = (path: string) => `/clinics/${clinic}${path}`;

  const login = async (email: string, password: string) =>
    (
      (await t.http().post('/auth/login').send({ email, password }).expect(201))
        .body as { access_token: string }
    ).access_token;

  const createClinic = async (token: string, name: string) =>
    (
      (
        await t
          .http()
          .post('/clinics')
          .set(auth(token))
          .send({ name })
          .expect(201)
      ).body as Body
    ).id;

  const createProfessional = async (
    clinicId: string,
    ownerToken: string,
    firstName: string,
  ): Promise<Professional> => {
    const email = `${firstName.toLowerCase()}.${clinicId}@example.test`;
    const created = await t
      .http()
      .post(`/clinics/${clinicId}/professionals`)
      .set(auth(ownerToken))
      .send({
        firstName,
        lastName: 'Fisio',
        specialty: 'Fisioterapia',
        email,
        workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
        workStartTime: '08:00',
        workEndTime: '18:00',
      })
      .expect(201);
    const body = created.body as { id: string; tempPassword: string };
    return { id: body.id, token: await login(email, body.tempPassword) };
  };

  const book = async (
    clinicId: string,
    ownerToken: string,
    professionalId: string,
    patientId: string,
    start: string,
  ) => {
    const startTime = new Date(start);
    const response = await t
      .http()
      .post(`/clinics/${clinicId}/appointments`)
      .set(auth(ownerToken))
      .send({
        professionalId,
        patientId,
        startTime: startTime.toISOString(),
        endTime: new Date(startTime.getTime() + 50 * 60_000).toISOString(),
      })
      .expect(201);
    return (response.body as Body).id;
  };

  const soap = {
    subjective: 'Relata dor lombar 6/10 ao levantar.',
    objective: 'Flexão de tronco limitada; Lasègue negativo.',
    assessment: 'Lombalgia mecânica com boa resposta à terapia manual.',
    plan: 'Mobilização lombar, core e orientações posturais.',
  };

  beforeAll(async () => {
    t = await createTestApp();
    db = t.app.get(DataSource);

    owner = (await signUp(t, 'Olga')).token;
    clinic = await createClinic(owner, 'Clínica Prontuário');
    ana = await createProfessional(clinic, owner, 'Ana');
    bruno = await createProfessional(clinic, owner, 'Bruno');
    patient = (
      (
        await t
          .http()
          .post(url('/patients'))
          .set(auth(owner))
          .send({ firstName: 'Paula', lastName: 'Paciente' })
          .expect(201)
      ).body as Body
    ).id;

    // Reception joins the clinic like the demo seed does.
    const front = await signUp(t, 'Rita');
    await db
      .getRepository(User)
      .update(
        { id: front.userId },
        { role: UserRole.RECEPTIONIST, clinicId: clinic },
      );
    receptionist = await login(front.email, 'senha-forte-123');

    const otherOwner = (await signUp(t, 'Otto')).token;
    otherClinic = await createClinic(otherOwner, 'Outra Clínica');
    outsider = await createProfessional(otherClinic, otherOwner, 'Davi');

    // Tuesday 2027-04-06, São Paulo (UTC−3).
    anaSession = await book(
      clinic,
      owner,
      ana.id,
      patient,
      '2027-04-06T11:00:00.000Z',
    );
    brunoSession = await book(
      clinic,
      owner,
      bruno.id,
      patient,
      '2027-04-06T13:00:00.000Z',
    );
  });

  afterAll(async () => {
    await t?.close();
  });

  describe('evolutions', () => {
    let evolution: string;

    it('creates a draft from the professional’s own appointment', async () => {
      const response = await t
        .http()
        .post(url('/evolutions'))
        .set(auth(ana.token))
        .send({ appointmentId: anaSession, subjective: soap.subjective })
        .expect(201);
      const body = response.body as Body;
      evolution = body.id;

      expect(body).toMatchObject({
        status: 'draft',
        patientId: patient,
        professionalId: ana.id,
        evolutionDate: '2027-04-06',
        integrity: 'unsigned',
        addenda: [],
      });
    });

    it('takes patient and professional from the appointment only', async () => {
      await t
        .http()
        .post(url('/evolutions'))
        .set(auth(ana.token))
        .send({ appointmentId: anaSession, patientId: patient })
        .expect(400);
    });

    it('keeps one evolution per appointment', async () => {
      await t
        .http()
        .post(url('/evolutions'))
        .set(auth(ana.token))
        .send({ appointmentId: anaSession })
        .expect(409);
    });

    it('refuses someone else’s appointment and non-professionals', async () => {
      await t
        .http()
        .post(url('/evolutions'))
        .set(auth(bruno.token))
        .send({ appointmentId: anaSession })
        .expect(403);
      await t
        .http()
        .post(url('/evolutions'))
        .set(auth(owner))
        .send({ appointmentId: anaSession })
        .expect(403);
    });

    it('refuses an appointment of another clinic', async () => {
      await t
        .http()
        .post(`/clinics/${otherClinic}/evolutions`)
        .set(auth(outsider.token))
        .send({ appointmentId: anaSession })
        .expect(422);
      await t
        .http()
        .get(url(`/evolutions/${evolution}`))
        .set(auth(outsider.token))
        .expect(403);
    });

    it('keeps reception out of the chart', async () => {
      await t
        .http()
        .get(url('/evolutions'))
        .set(auth(receptionist))
        .expect(403);
      await t
        .http()
        .get(url(`/patients/${patient}/record`))
        .set(auth(receptionist))
        .expect(403);
    });

    it('hides a draft from everyone but its author', async () => {
      await t
        .http()
        .get(url(`/evolutions/${evolution}`))
        .set(auth(bruno.token))
        .expect(404);
      await t
        .http()
        .put(url(`/evolutions/${evolution}`))
        .set(auth(bruno.token))
        .send({ plan: 'Outra conduta' })
        .expect(404);
      const listed = await t
        .http()
        .get(url('/evolutions'))
        .query({ patientId: patient })
        .set(auth(owner))
        .expect(200);
      expect(listed.body).toEqual([]);
    });

    it('will not sign while a SOAP section is blank', async () => {
      const response = await t
        .http()
        .post(url(`/evolutions/${evolution}/sign`))
        .set(auth(ana.token))
        .expect(422);
      expect(response.body).toMatchObject({
        missing: ['objective', 'assessment', 'plan'],
      });
    });

    it('signs a complete note and verifies its hash', async () => {
      await t
        .http()
        .put(url(`/evolutions/${evolution}`))
        .set(auth(ana.token))
        .send({ ...soap, painLevel: 6 })
        .expect(200);

      const signed = await t
        .http()
        .post(url(`/evolutions/${evolution}/sign`))
        .set(auth(ana.token))
        .expect(200);
      expect(signed.body).toMatchObject({
        status: 'signed',
        painLevel: 6,
        integrity: 'verified',
      });
      expect((signed.body as Body).contentHash).toMatch(/^[0-9a-f]{64}$/);

      const seen = await t
        .http()
        .get(url(`/evolutions/${evolution}`))
        .set(auth(bruno.token))
        .expect(200);
      expect(seen.body).toMatchObject({ integrity: 'verified' });
    });

    it('freezes a signed note, even for its author', async () => {
      await t
        .http()
        .put(url(`/evolutions/${evolution}`))
        .set(auth(ana.token))
        .send({ plan: 'Reescrita' })
        .expect(409);
      await t
        .http()
        .post(url(`/evolutions/${evolution}/sign`))
        .set(auth(ana.token))
        .expect(409);
      await t
        .http()
        .delete(url(`/evolutions/${evolution}`))
        .set(auth(ana.token))
        .expect(409);
    });

    it('takes addenda from any professional of the clinic', async () => {
      const response = await t
        .http()
        .post(url(`/evolutions/${evolution}/addenda`))
        .set(auth(bruno.token))
        .send({ text: '  Paciente ligou relatando melhora no dia seguinte. ' })
        .expect(201);
      expect(response.body).toMatchObject({
        authorName: 'Bruno Fisio',
        text: 'Paciente ligou relatando melhora no dia seguinte.',
      });

      const evolutionNow = await t
        .http()
        .get(url(`/evolutions/${evolution}`))
        .set(auth(ana.token))
        .expect(200);
      expect((evolutionNow.body as { addenda: Body[] }).addenda).toHaveLength(
        1,
      );
    });

    it('rejects changes made behind the API at the database', async () => {
      await expect(
        db.query(`UPDATE "evolutions" SET "plan" = 'x' WHERE "id" = $1`, [
          evolution,
        ]),
      ).rejects.toThrow(/immutable/);
      await expect(
        db.query(`DELETE FROM "evolutions" WHERE "id" = $1`, [evolution]),
      ).rejects.toThrow(/immutable/);
      await expect(
        db.query(`UPDATE "clinical_addenda" SET "text" = 'x'`),
      ).rejects.toThrow(/append-only/);
      await expect(
        db.query(`DELETE FROM "clinical_access_logs"`),
      ).rejects.toThrow(/append-only/);
    });

    it('flags a signed note whose content no longer matches its hash', async () => {
      await db.query(
        `ALTER TABLE "evolutions" DISABLE TRIGGER "evolutions_signed_immutable"`,
      );
      try {
        await db.query(
          `UPDATE "evolutions" SET "plan" = 'Adulterado' WHERE "id" = $1`,
          [evolution],
        );
      } finally {
        await db.query(
          `ALTER TABLE "evolutions" ENABLE TRIGGER "evolutions_signed_immutable"`,
        );
      }

      const response = await t
        .http()
        .get(url(`/evolutions/${evolution}`))
        .set(auth(ana.token))
        .expect(200);
      expect(response.body).toMatchObject({ integrity: 'mismatch' });
    });

    it('discards a draft and frees the appointment for a new one', async () => {
      const draft = await t
        .http()
        .post(url('/evolutions'))
        .set(auth(bruno.token))
        .send({ appointmentId: brunoSession })
        .expect(201);
      const id = (draft.body as Body).id;

      await t
        .http()
        .post(url(`/evolutions/${id}/addenda`))
        .set(auth(bruno.token))
        .send({ text: 'Adendo em rascunho' })
        .expect(409);
      await t
        .http()
        .delete(url(`/evolutions/${id}`))
        .set(auth(bruno.token))
        .expect(204);
      await t
        .http()
        .post(url('/evolutions'))
        .set(auth(bruno.token))
        .send({ appointmentId: brunoSession, ...soap })
        .expect(201);
    });

    it('does not document a session that did not happen', async () => {
      const missed = await book(
        clinic,
        owner,
        ana.id,
        patient,
        '2027-04-07T11:00:00.000Z',
      );
      await t
        .http()
        .put(url(`/appointments/${missed}/status`))
        .set(auth(owner))
        .send({ status: 'cancelled' })
        .expect(200);
      await t
        .http()
        .post(url('/evolutions'))
        .set(auth(ana.token))
        .send({ appointmentId: missed })
        .expect(422);
    });

    it('hides another author’s draft from sign and discard too', async () => {
      const draft = await t
        .http()
        .post(url('/evolutions'))
        .set(auth(ana.token))
        .send({
          appointmentId: await book(
            clinic,
            owner,
            ana.id,
            patient,
            '2027-04-08T11:00:00.000Z',
          ),
          ...soap,
        })
        .expect(201);
      const id = (draft.body as Body).id;

      for (const call of [
        () => t.http().post(url(`/evolutions/${id}/sign`)),
        () => t.http().delete(url(`/evolutions/${id}`)),
      ]) {
        await call().set(auth(bruno.token)).expect(404);
      }
      // A record id from this clinic means nothing through another clinic.
      await t
        .http()
        .post(`/clinics/${otherClinic}/evolutions/${id}/sign`)
        .set(auth(outsider.token))
        .expect(404);
    });

    it('keeps pre-signature records readable, frozen and open to addenda', async () => {
      const legacySession = await book(
        clinic,
        owner,
        ana.id,
        patient,
        '2027-04-09T11:00:00.000Z',
      );
      const [{ id }] = await db.query<{ id: string }[]>(
        `INSERT INTO "evolutions" ("clinicId", "appointmentId", "patientId", "professionalId", "authorUserId", "evolutionDate", "objective", "legacy")
         SELECT $1, $2, $3, $4::text, p."userId"::uuid, '2027-04-09', 'Texto antigo', true FROM "professionals" p WHERE p."id" = $4::uuid
         RETURNING "id"`,
        [clinic, legacySession, patient, ana.id],
      );

      const seen = await t
        .http()
        .get(url(`/evolutions/${id}`))
        .set(auth(bruno.token))
        .expect(200);
      expect(seen.body).toMatchObject({ status: 'draft', integrity: 'legacy' });

      await t
        .http()
        .put(url(`/evolutions/${id}`))
        .set(auth(ana.token))
        .send({ plan: 'Reescrita' })
        .expect(409);
      await t
        .http()
        .post(url(`/evolutions/${id}/sign`))
        .set(auth(ana.token))
        .expect(409);
      await t
        .http()
        .post(url(`/evolutions/${id}/addenda`))
        .set(auth(bruno.token))
        .send({ text: 'Complemento ao registro antigo.' })
        .expect(201);
      await expect(
        db.query(`UPDATE "evolutions" SET "plan" = 'x' WHERE "id" = $1`, [id]),
      ).rejects.toThrow(/immutable/);
    });

    it('validates the listing filters', async () => {
      await t
        .http()
        .get(url('/evolutions'))
        .query({ from: '2027-04-01' })
        .set(auth(ana.token))
        .expect(400);
      const ranged = await t
        .http()
        .get(url('/evolutions'))
        .query({ from: '2027-04-01', to: '2027-04-30', status: 'signed' })
        .set(auth(ana.token))
        .expect(200);
      expect((ranged.body as Body[]).map((e) => e.id)).toEqual([evolution]);
    });
  });

  describe('assessments and chart', () => {
    let assessment: string;

    it('opens an initial assessment dated today by default', async () => {
      const response = await t
        .http()
        .post(url(`/patients/${patient}/assessments`))
        .set(auth(ana.token))
        .send({ kind: 'initial', chiefComplaint: 'Dor lombar há 3 meses' })
        .expect(201);
      const body = response.body as Body;
      assessment = body.id;
      expect(body).toMatchObject({ status: 'draft', professionalId: ana.id });
      expect(body.assessmentDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('dates an assessment by its appointment and checks the patient', async () => {
      const other = (
        (
          await t
            .http()
            .post(url('/patients'))
            .set(auth(owner))
            .send({ firstName: 'Outro', lastName: 'Paciente' })
            .expect(201)
        ).body as Body
      ).id;
      await t
        .http()
        .post(url(`/patients/${other}/assessments`))
        .set(auth(ana.token))
        .send({ kind: 'initial', appointmentId: anaSession })
        .expect(422);

      const dated = await t
        .http()
        .post(url(`/patients/${patient}/assessments`))
        .set(auth(ana.token))
        .send({ kind: 'reassessment', appointmentId: anaSession })
        .expect(201);
      expect(dated.body).toMatchObject({ assessmentDate: '2027-04-06' });
    });

    it('signs an assessment once the core sections are filled', async () => {
      const refused = await t
        .http()
        .post(url(`/assessments/${assessment}/sign`))
        .set(auth(ana.token))
        .expect(422);
      expect((refused.body as { message: string }).message).toContain(
        'Exame físico',
      );

      await t
        .http()
        .put(url(`/assessments/${assessment}`))
        .set(auth(ana.token))
        .send({
          physicalExam: 'Retificação lombar; dor à palpação de L4–L5.',
          functionalDiagnosis: 'Disfunção do movimento lombar.',
          goals: 'Reduzir dor para 2/10 em 6 semanas.',
          treatmentPlan: '10 sessões, 2x por semana.',
          painLevel: 7,
        })
        .expect(200);
      const signed = await t
        .http()
        .post(url(`/assessments/${assessment}/sign`))
        .set(auth(ana.token))
        .expect(200);
      expect(signed.body).toMatchObject({
        status: 'signed',
        integrity: 'verified',
      });
    });

    it('shows the whole chart with signed records to colleagues', async () => {
      const response = await t
        .http()
        .get(url(`/patients/${patient}/record`))
        .set(auth(bruno.token))
        .expect(200);
      const chart = response.body as {
        patient: { firstName: string };
        assessments: Body[];
        evolutions: Body[];
      };
      expect(chart.patient.firstName).toBe('Paula');
      // Ana's reassessment and draft stay private; the legacy note is shared.
      expect(chart.assessments.map((a) => a.id)).toEqual([assessment]);
      expect(chart.evolutions).toHaveLength(3);
    });

    it('answers 404 for a patient of another clinic', async () => {
      await t
        .http()
        .get(url(`/patients/00000000-0000-4000-8000-000000000000/record`))
        .set(auth(ana.token))
        .expect(404);
    });

    it('lets only the owner read the access trail', async () => {
      await t
        .http()
        .get(url(`/patients/${patient}/record/access-log`))
        .set(auth(ana.token))
        .expect(403);

      const response = await t
        .http()
        .get(url(`/patients/${patient}/record/access-log`))
        .set(auth(owner))
        .expect(200);
      const trail = response.body as {
        action: string;
        recordType: string;
        userName: string;
      }[];

      expect(trail[0]).toMatchObject({
        action: 'view',
        recordType: 'patient_record',
        userName: 'Bruno Fisio',
      });
      const actions = new Set(trail.map((e) => `${e.recordType}:${e.action}`));
      for (const expected of [
        'evolution:create',
        'evolution:update',
        'evolution:sign',
        'evolution:addendum',
        'evolution:discard',
        'evolution:view',
        'assessment:sign',
      ]) {
        expect(actions).toContain(expected);
      }
    });

    it('records clinic-wide listings in each listed patient’s trail', async () => {
      await t.http().get(url('/evolutions')).set(auth(bruno.token)).expect(200);

      const trail = (
        await t
          .http()
          .get(url(`/patients/${patient}/record/access-log`))
          .set(auth(owner))
          .expect(200)
      ).body as { action: string; recordType: string; userName: string }[];
      expect(trail[0]).toMatchObject({
        action: 'list',
        recordType: 'evolution',
        userName: 'Bruno Fisio',
      });
    });

    it('cuts chart access when the professional is removed', async () => {
      await t
        .http()
        .delete(url(`/professionals/${bruno.id}`))
        .set(auth(owner))
        .expect((r) => expect(r.status).toBeLessThan(300));

      await t
        .http()
        .get(url(`/patients/${patient}/record`))
        .set(auth(bruno.token))
        .expect(403);
      await t.http().get(url('/evolutions')).set(auth(bruno.token)).expect(403);
      await t
        .http()
        .post(url(`/patients/${patient}/assessments`))
        .set(auth(bruno.token))
        .send({ kind: 'initial' })
        .expect(403);
    });
  });
});
