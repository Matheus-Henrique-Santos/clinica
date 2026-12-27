import { APPOINTMENTS_CLOCK } from '../src/modules/appointments/services/appointments/appointments.service';
import {
  createTestApp,
  signUp,
  TestApp,
  firstAccess,
} from './support/test-app';

interface Slot {
  start: string;
  end: string;
  date: string;
  time: string;
  remaining: number;
}

interface Availability {
  timeZone: string;
  durationMinutes: number;
  capacity: number;
  scheduleConfigured: boolean;
  slots: Slot[];
}

/**
 * Weekly hours, closed days, time off and simultaneous capacity, exercised
 * through the HTTP API on a real Postgres (advisory locks included).
 * Times are São Paulo wall clock (UTC−3): 08:00 local = 11:00Z.
 */
describe('Availability (e2e)', () => {
  let t: TestApp;
  let owner: string;
  let otherOwner: string;
  let clinic: string;
  let otherClinic: string;
  let solo: { id: string; token: string };
  let pilates: { id: string; token: string };

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const createProfessional = async (
    firstName: string,
    extra: Record<string, unknown>,
  ) => {
    const email = `${firstName.toLowerCase()}.${clinic}@example.test`;
    const created = await t
      .http()
      .post(`/clinics/${clinic}/professionals`)
      .set(auth(owner))
      .send({
        firstName,
        lastName: 'Teste',
        specialty: 'Fisioterapia',
        email,
        workDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
        workStartTime: '08:00',
        workEndTime: '12:00',
        ...extra,
      })
      .expect(201);
    const body = created.body as { id: string; tempPassword: string };
    const accessToken = await firstAccess(t, email, body.tempPassword);
    return {
      id: body.id,
      token: accessToken,
    };
  };

  const search = async (query: Record<string, unknown>, token = owner) =>
    (
      await t
        .http()
        .get(`/clinics/${clinic}/availability`)
        .query(query)
        .set(auth(token))
        .expect(200)
    ).body as Availability;

  const book = (professionalId: string, start: string, end: string) =>
    t
      .http()
      .post(`/clinics/${clinic}/appointments`)
      .set(auth(owner))
      .send({ professionalId, startTime: start, endTime: end });

  beforeAll(async () => {
    t = await createTestApp({
      // Between the "past" (2026) and "ahead" (2027-03-30) sessions below,
      // whatever day the suite runs.
      override: (builder) =>
        builder
          .overrideProvider(APPOINTMENTS_CLOCK)
          .useValue(() => new Date('2027-01-01T00:00:00Z')),
    });
    owner = (await signUp(t, 'Ana')).token;
    otherOwner = (await signUp(t, 'Beto')).token;

    const createClinic = async (token: string, name: string) =>
      (
        await t
          .http()
          .post('/clinics')
          .set(auth(token))
          .send({ name })
          .expect(201)
      ).body as { id: string };
    clinic = (await createClinic(owner, 'Clínica Agenda')).id;
    otherClinic = (await createClinic(otherOwner, 'Outra Clínica')).id;

    solo = await createProfessional('Solo', {});
    pilates = await createProfessional('Pilates', {
      maxConcurrentAppointments: 2,
    });
  });

  afterAll(async () => {
    await t?.close();
  });

  it('lists free slots skipping the weekend and Carnaval', async () => {
    const result = await search({
      professionalId: solo.id,
      from: '2027-02-05',
      days: 6,
      durationMinutes: 60,
      stepMinutes: 60,
    });

    expect(result).toMatchObject({
      timeZone: 'America/Sao_Paulo',
      capacity: 1,
      scheduleConfigured: true,
    });
    // Fri 05/02, then Sat/Sun off, Mon/Tue Carnaval closed, Wed 10/02.
    expect([...new Set(result.slots.map((s) => s.date))]).toEqual([
      '2027-02-05',
      '2027-02-10',
    ]);
    expect(result.slots.slice(0, 4).map((s) => s.time)).toEqual([
      '08:00',
      '09:00',
      '10:00',
      '11:00',
    ]);
    expect(result.slots[0].start).toBe('2027-02-05T11:00:00.000Z');
  });

  it('lists a whole week for the agenda, Saturday included', async () => {
    const long = await createProfessional('Longa', {
      workDays: [
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
      ],
      workStartTime: '08:00',
      workEndTime: '18:00',
    });
    const { slots } = await search({
      professionalId: long.id,
      from: '2027-03-07',
      days: 7,
      durationMinutes: 30,
      stepMinutes: 30,
      limit: 336,
    });

    expect(slots).toHaveLength(6 * 20);
    expect(slots.at(-1)).toMatchObject({ date: '2027-03-13', time: '17:30' });
  });

  it('refuses bookings on closed days and outside working hours', async () => {
    const carnaval = await book(
      solo.id,
      '2027-02-08T12:00:00.000Z',
      '2027-02-08T13:00:00.000Z',
    ).expect(422);
    expect((carnaval.body as { message: string }).message).toBe(
      'Clínica fechada em 08/02/2027: Carnaval (segunda-feira)',
    );

    await book(
      solo.id,
      '2027-02-10T14:30:00.000Z',
      '2027-02-10T15:30:00.000Z',
    ).expect(422);
  });

  it('lets only one of two simultaneous requests take a single place', async () => {
    const results = await Promise.all([
      book(solo.id, '2027-03-01T12:00:00.000Z', '2027-03-01T13:00:00.000Z'),
      book(solo.id, '2027-03-01T12:30:00.000Z', '2027-03-01T13:30:00.000Z'),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('accepts overlap up to the professional capacity', async () => {
    const results = await Promise.all(
      [0, 1, 2].map(() =>
        book(
          pilates.id,
          '2027-03-01T12:00:00.000Z',
          '2027-03-01T13:00:00.000Z',
        ),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 409]);

    const result = await search({
      professionalId: pilates.id,
      from: '2027-03-01',
      days: 1,
      stepMinutes: 60,
    });
    expect(result.slots.map((s) => [s.time, s.remaining])).toEqual([
      ['08:00', 2],
      ['10:00', 2],
      ['11:00', 2],
    ]);
  });

  it('frees the place when an appointment is cancelled', async () => {
    const first = await book(
      solo.id,
      '2027-03-02T12:00:00.000Z',
      '2027-03-02T13:00:00.000Z',
    ).expect(201);
    await book(
      solo.id,
      '2027-03-02T12:00:00.000Z',
      '2027-03-02T13:00:00.000Z',
    ).expect(409);

    await t
      .http()
      .delete(
        `/clinics/${clinic}/appointments/${(first.body as { id: string }).id}`,
      )
      .set(auth(owner))
      .expect(200);

    await book(
      solo.id,
      '2027-03-02T12:00:00.000Z',
      '2027-03-02T13:00:00.000Z',
    ).expect(201);
  });

  it('keeps the place of a session that happened and refuses to finish one ahead of time', async () => {
    const finish = async (day: string) => {
      const start = `${day}T12:00:00.000Z`;
      const end = `${day}T13:00:00.000Z`;
      const booked = await book(solo.id, start, end).expect(201);
      const { id } = booked.body as { id: string };
      const status = (next: string) =>
        t
          .http()
          .put(`/clinics/${clinic}/appointments/${id}/status`)
          .set(auth(owner))
          .send({ status: next });
      await status('confirmed').expect(200);
      return { start, end, finished: await status('completed') };
    };

    const past = await finish('2026-03-03');
    expect(past.finished.status).toBe(200);
    expect((await book(solo.id, past.start, past.end)).status).toBe(409);

    const ahead = await finish('2027-03-30');
    expect(ahead.finished.status).toBe(409);
    expect((ahead.finished.body as { message: string }).message).toMatch(
      /ainda não começou/,
    );
    // Still confirmed: the slot stays taken.
    expect((await book(solo.id, ahead.start, ahead.end)).status).toBe(409);
  });

  it('re-checks the agenda when an appointment is moved', async () => {
    const moving = await book(
      solo.id,
      '2027-03-03T11:00:00.000Z',
      '2027-03-03T12:00:00.000Z',
    ).expect(201);
    await book(
      solo.id,
      '2027-03-03T13:00:00.000Z',
      '2027-03-03T14:00:00.000Z',
    ).expect(201);

    const url = `/clinics/${clinic}/appointments/${(moving.body as { id: string }).id}`;
    await t
      .http()
      .put(url)
      .set(auth(owner))
      .send({ startTime: '2027-03-03T13:30:00.000Z' })
      .expect(409);

    const moved = await t
      .http()
      .put(url)
      .set(auth(owner))
      .send({ startTime: '2027-03-03T12:00:00.000Z' })
      .expect(200);
    // Duration kept: 1h.
    expect(moved.body).toMatchObject({
      startTime: '2027-03-03T12:00:00.000Z',
      endTime: '2027-03-03T13:00:00.000Z',
    });
  });

  describe('appointment types', () => {
    let evaluation: string;

    it('managers create types; names are unique per clinic', async () => {
      const created = await t
        .http()
        .post(`/clinics/${clinic}/appointment-types`)
        .set(auth(owner))
        .send({ name: 'Avaliação', durationMinutes: 45 })
        .expect(201);
      evaluation = (created.body as { id: string }).id;

      await t
        .http()
        .post(`/clinics/${clinic}/appointment-types`)
        .set(auth(owner))
        .send({ name: 'Avaliação', durationMinutes: 30 })
        .expect(409);
      await t
        .http()
        .post(`/clinics/${clinic}/appointment-types`)
        .set(auth(owner))
        .send({ name: 'Sessão', durationMinutes: 47 })
        .expect(400);
      await t
        .http()
        .post(`/clinics/${clinic}/appointment-types`)
        .set(auth(solo.token))
        .send({ name: 'RPG', durationMinutes: 50 })
        .expect(403);
    });

    it('sizes slots and fills in the end of an appointment', async () => {
      const result = await search({
        professionalId: solo.id,
        from: '2027-03-04',
        days: 1,
        appointmentTypeId: evaluation,
        stepMinutes: 15,
      });
      expect(result.durationMinutes).toBe(45);
      expect(result.slots.at(-1)?.time).toBe('11:15');

      const booked = await t
        .http()
        .post(`/clinics/${clinic}/appointments`)
        .set(auth(owner))
        .send({
          professionalId: solo.id,
          appointmentTypeId: evaluation,
          startTime: '2027-03-04T11:00:00.000Z',
        })
        .expect(201);
      expect((booked.body as { endTime: string }).endTime).toBe(
        '2027-03-04T11:45:00.000Z',
      );
    });

    it('suggests a price, which can be changed and cleared', async () => {
      const path = `/clinics/${clinic}/appointment-types/${evaluation}`;
      const put = (body: object, status = 200) =>
        t.http().put(path).set(auth(owner)).send(body).expect(status);

      expect((await put({ defaultPrice: 180.5 })).body).toMatchObject({
        name: 'Avaliação',
        defaultPrice: 180.5,
      });
      await put({ defaultPrice: -1 }, 400);
      await put({ defaultPrice: 10.999 }, 400);
      await put({ name: '   ' }, 400);
      const listed = await t
        .http()
        .get(`/clinics/${clinic}/appointment-types`)
        .set(auth(owner))
        .expect(200);
      expect(listed.body).toEqual([
        expect.objectContaining({ id: evaluation, defaultPrice: 180.5 }),
      ]);
      expect((await put({ defaultPrice: null })).body).toMatchObject({
        defaultPrice: null,
      });
    });

    it('keeps a booked appointment editable after its type is deactivated', async () => {
      const type = (
        await t
          .http()
          .post(`/clinics/${clinic}/appointment-types`)
          .set(auth(owner))
          .send({ name: 'Antigo', durationMinutes: 30 })
          .expect(201)
      ).body as { id: string };
      const times = {
        startTime: '2027-03-11T12:00:00.000Z',
        endTime: '2027-03-11T12:30:00.000Z',
      };
      const book = (body: object, status: number) =>
        t
          .http()
          .post(`/clinics/${clinic}/appointments`)
          .set(auth(owner))
          .send({ professionalId: solo.id, ...times, ...body })
          .expect(status);
      const booked = (await book({ appointmentTypeId: type.id }, 201)).body as {
        id: string;
      };
      const other = (
        await book(
          {
            startTime: '2027-03-11T13:00:00.000Z',
            endTime: '2027-03-11T13:30:00.000Z',
          },
          201,
        )
      ).body as { id: string };
      await t
        .http()
        .put(`/clinics/${clinic}/appointment-types/${type.id}`)
        .set(auth(owner))
        .send({ isActive: false })
        .expect(200);

      const edit = (id: string, status: number) =>
        t
          .http()
          .put(`/clinics/${clinic}/appointments/${id}`)
          .set(auth(owner))
          .send({ appointmentTypeId: type.id, notes: 'Trazer exames' })
          .expect(status);
      expect((await edit(booked.id, 200)).body).toMatchObject({
        appointmentTypeId: type.id,
        notes: 'Trazer exames',
      });
      // Whoever did not have it cannot start using it.
      await edit(other.id, 422);
    });

    it('cannot be used by another clinic', async () => {
      const foreign = await t
        .http()
        .get(`/clinics/${otherClinic}/availability`)
        .query({ professionalId: solo.id })
        .set(auth(otherOwner))
        .expect(422);
      expect((foreign.body as { message: string }).message).toBe(
        'Profissional não encontrado nesta clínica',
      );
    });
  });

  describe('time off', () => {
    const base = () => `/clinics/${clinic}/professionals/${solo.id}/time-off`;

    it('is managed by the professional and blocks the agenda', async () => {
      const booked = await book(
        solo.id,
        '2027-03-09T12:00:00.000Z',
        '2027-03-09T13:00:00.000Z',
      ).expect(201);

      await t
        .http()
        .post(base())
        .set(auth(pilates.token))
        .send({
          startsAt: '2027-03-08T03:00:00.000Z',
          endsAt: '2027-03-11T03:00:00.000Z',
          reason: 'Congresso',
        })
        .expect(403);

      const created = await t
        .http()
        .post(base())
        .set(auth(solo.token))
        .send({
          startsAt: '2027-03-08T03:00:00.000Z',
          endsAt: '2027-03-11T03:00:00.000Z',
          reason: 'Congresso',
        })
        .expect(201);
      expect(created.body).toMatchObject({
        reason: 'Congresso',
        conflictingAppointments: 1,
        // The notice opens the agenda on this one.
        firstConflict: {
          id: (booked.body as { id: string }).id,
          startTime: '2027-03-09T12:00:00.000Z',
        },
      });

      const result = await search({
        professionalId: solo.id,
        from: '2027-03-08',
        days: 4,
        stepMinutes: 60,
      });
      expect([...new Set(result.slots.map((s) => s.date))]).toEqual([
        '2027-03-11',
      ]);

      const refused = await book(
        solo.id,
        '2027-03-10T12:00:00.000Z',
        '2027-03-10T13:00:00.000Z',
      ).expect(422);
      expect((refused.body as { message: string }).message).toBe(
        'Profissional ausente neste horário (Congresso)',
      );

      const listed = await t
        .http()
        .get(base())
        .query({ from: '2027-03-01', to: '2027-03-31' })
        .set(auth(owner))
        .expect(200);
      expect(listed.body).toHaveLength(1);

      await t
        .http()
        .delete(`${base()}/${(created.body as { id: string }).id}`)
        .set(auth(owner))
        .expect(204);
      await book(
        solo.id,
        '2027-03-10T12:00:00.000Z',
        '2027-03-10T13:00:00.000Z',
      ).expect(201);
    });
  });

  describe('time off over booked sessions', () => {
    const base = () => `/clinics/${clinic}/professionals/${solo.id}/time-off`;
    const absence = (startsAt: string, endsAt: string) =>
      t
        .http()
        .post(base())
        .set(auth(owner))
        .send({ startsAt, endsAt, reason: 'Curso' })
        .expect(201);

    it('points at the earliest session it falls on, and at none when it is clear', async () => {
      // Booked out of order: the later one first.
      await book(
        solo.id,
        '2027-04-14T12:00:00.000Z',
        '2027-04-14T13:00:00.000Z',
      ).expect(201);
      const earliest = await book(
        solo.id,
        '2027-04-13T13:00:00.000Z',
        '2027-04-13T14:00:00.000Z',
      ).expect(201);

      const both = await absence(
        '2027-04-13T03:00:00.000Z',
        '2027-04-15T03:00:00.000Z',
      );
      expect(both.body).toMatchObject({
        conflictingAppointments: 2,
        firstConflict: {
          id: (earliest.body as { id: string }).id,
          startTime: '2027-04-13T13:00:00.000Z',
        },
      });

      const clear = await absence(
        '2027-04-20T03:00:00.000Z',
        '2027-04-21T03:00:00.000Z',
      );
      expect(clear.body).toMatchObject({
        conflictingAppointments: 0,
        firstConflict: null,
      });

      for (const created of [both, clear]) {
        await t
          .http()
          .delete(`${base()}/${(created.body as { id: string }).id}`)
          .set(auth(owner))
          .expect(204);
      }
    });
  });

  describe('time off managed by the reception', () => {
    const base = () =>
      `/clinics/${clinic}/professionals/${pilates.id}/time-off`;

    it("registers and removes anyone's absence, and the list drops what is over", async () => {
      const email = `recepcao.ausencias.${clinic}@example.test`;
      const desk = await t
        .http()
        .post(`/clinics/${clinic}/receptionists`)
        .set(auth(owner))
        .send({ firstName: 'Rita', lastName: 'Teste', email })
        .expect(201);
      const accessToken = await firstAccess(
        t,
        email,
        (desk.body as { tempPassword: string }).tempPassword,
      );
      const token = accessToken;

      const created = await t
        .http()
        .post(base())
        .set(auth(token))
        .send({
          startsAt: '2027-05-10T03:00:00.000Z',
          endsAt: '2027-05-12T03:00:00.000Z',
          reason: 'Férias',
        })
        .expect(201);
      const { id } = created.body as { id: string };

      // The screen asks from today on: 11 May is the last day away, 12 May is work.
      const from = async (day: string) =>
        (
          await t
            .http()
            .get(base())
            .query({ from: day })
            .set(auth(solo.token))
            .expect(200)
        ).body as { id: string }[];
      expect((await from('2027-05-11')).map((e) => e.id)).toEqual([id]);
      expect(await from('2027-05-12')).toEqual([]);

      await t
        .http()
        .delete(`${base()}/${id}`)
        .set(auth(solo.token))
        .expect(403);
      await t.http().delete(`${base()}/${id}`).set(auth(token)).expect(204);
    });
  });

  describe('review hardening', () => {
    const appointmentUrl = (id: string) =>
      `/clinics/${clinic}/appointments/${id}`;

    it('edits notes of an appointment now under time off without re-checking it', async () => {
      const booked = await book(
        solo.id,
        '2027-03-15T12:00:00.000Z',
        '2027-03-15T13:00:00.000Z',
      ).expect(201);
      await t
        .http()
        .post(`/clinics/${clinic}/professionals/${solo.id}/time-off`)
        .set(auth(owner))
        .send({
          startsAt: '2027-03-15T03:00:00.000Z',
          endsAt: '2027-03-16T03:00:00.000Z',
          reason: 'Atestado',
        })
        .expect(201);

      // The web form resends start and end on every save.
      await t
        .http()
        .put(appointmentUrl((booked.body as { id: string }).id))
        .set(auth(owner))
        .send({
          notes: 'Remarcar',
          startTime: '2027-03-15T12:00:00.000Z',
          endTime: '2027-03-15T13:00:00.000Z',
        })
        .expect(200);
    });

    it('does not move cancelled appointments', async () => {
      const booked = await book(
        solo.id,
        '2027-03-16T12:00:00.000Z',
        '2027-03-16T13:00:00.000Z',
      ).expect(201);
      const url = appointmentUrl((booked.body as { id: string }).id);
      await t.http().delete(url).set(auth(owner)).expect(200);

      await t
        .http()
        .put(url)
        .set(auth(owner))
        .send({ startTime: '2027-03-16T13:00:00.000Z' })
        .expect(422);
    });

    it('lets only one of two professionals take the same room at once', async () => {
      const room = '6f1c1f8e-2b7a-4c55-9a43-0d9a9c3d1e01';
      const results = await Promise.all(
        [solo.id, pilates.id].map((professionalId) =>
          t
            .http()
            .post(`/clinics/${clinic}/appointments`)
            .set(auth(owner))
            .send({
              professionalId,
              roomId: room,
              startTime: '2027-03-17T12:00:00.000Z',
              endTime: '2027-03-17T13:00:00.000Z',
            }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    });

    it("rejects another clinic's appointment type even with an explicit end", async () => {
      const foreign = await t
        .http()
        .post(`/clinics/${otherClinic}/appointment-types`)
        .set(auth(otherOwner))
        .send({ name: 'Externo', durationMinutes: 30 })
        .expect(201);

      await t
        .http()
        .post(`/clinics/${clinic}/appointments`)
        .set(auth(owner))
        .send({
          professionalId: solo.id,
          appointmentTypeId: (foreign.body as { id: string }).id,
          startTime: '2027-03-18T12:00:00.000Z',
          endTime: '2027-03-18T13:00:00.000Z',
        })
        .expect(422);
    });

    it('requires instants with an explicit offset', async () => {
      await t
        .http()
        .post(`/clinics/${clinic}/professionals/${solo.id}/time-off`)
        .set(auth(owner))
        .send({
          startsAt: '2027-04-01',
          endsAt: '2027-04-10',
          reason: 'Férias',
        })
        .expect(400);
      await book(solo.id, '2027-03-18T09:00:00', '2027-03-18T10:00:00').expect(
        400,
      );
    });
  });

  describe('agenda listing', () => {
    const list = (query: Record<string, string>) =>
      t
        .http()
        .get(`/clinics/${clinic}/appointments`)
        .query(query)
        .set(auth(owner));

    it('returns every appointment that overlaps the window', async () => {
      const morning = await book(
        solo.id,
        '2027-04-05T11:00:00.000Z',
        '2027-04-05T12:00:00.000Z',
      ).expect(201);
      await book(
        solo.id,
        '2027-04-06T11:00:00.000Z',
        '2027-04-06T12:00:00.000Z',
      ).expect(201);

      const listed = await list({
        professionalId: solo.id,
        startDate: '2027-04-05T11:30:00.000Z',
        endDate: '2027-04-06T11:00:00.000Z',
      }).expect(200);

      expect((listed.body as { id: string }[]).map((a) => a.id)).toEqual([
        (morning.body as { id: string }).id,
      ]);
    });

    it('labels each listed appointment with the patient name', async () => {
      const patient = await t
        .http()
        .post(`/clinics/${clinic}/patients`)
        .set(auth(owner))
        .send({ firstName: 'Lúcia', lastName: 'Rótulo' })
        .expect(201);
      const named = await t
        .http()
        .post(`/clinics/${clinic}/appointments`)
        .set(auth(owner))
        .send({
          professionalId: solo.id,
          patientId: (patient.body as { id: string }).id,
          startTime: '2027-04-08T11:00:00.000Z',
          endTime: '2027-04-08T12:00:00.000Z',
        })
        .expect(201);
      const pending = await book(
        solo.id,
        '2027-04-08T12:00:00.000Z',
        '2027-04-08T13:00:00.000Z',
      ).expect(201);

      const listed = await list({
        professionalId: solo.id,
        startDate: '2027-04-08T00:00:00.000Z',
        endDate: '2027-04-09T00:00:00.000Z',
      }).expect(200);

      const names = new Map(
        (listed.body as { id: string; patientName: string | null }[]).map(
          (a) => [a.id, a.patientName],
        ),
      );
      expect(names.get((named.body as { id: string }).id)).toBe('Lúcia Rótulo');
      expect(names.get((pending.body as { id: string }).id)).toBeNull();
    });

    it('clears the patient of a booking when the agenda sends null', async () => {
      const patient = await t
        .http()
        .post(`/clinics/${clinic}/patients`)
        .set(auth(owner))
        .send({ firstName: 'Paciente', lastName: 'Agenda' })
        .expect(201);
      const booked = await t
        .http()
        .post(`/clinics/${clinic}/appointments`)
        .set(auth(owner))
        .send({
          professionalId: solo.id,
          patientId: (patient.body as { id: string }).id,
          startTime: '2027-04-07T11:00:00.000Z',
          endTime: '2027-04-07T12:00:00.000Z',
        })
        .expect(201);
      const id = (booked.body as { id: string }).id;

      await t
        .http()
        .put(`/clinics/${clinic}/appointments/${id}`)
        .set(auth(owner))
        .send({ patientId: null })
        .expect(200);

      const after = await t
        .http()
        .get(`/clinics/${clinic}/appointments/${id}`)
        .set(auth(owner))
        .expect(200);
      expect((after.body as { patientId: string | null }).patientId).toBeNull();
    });

    it('rejects half-open, inverted or oversized windows', async () => {
      await list({ startDate: '2027-04-05T00:00:00.000Z' }).expect(400);
      await list({
        startDate: '2027-04-06T00:00:00.000Z',
        endDate: '2027-04-05T00:00:00.000Z',
      }).expect(400);
      await list({
        startDate: '2027-01-01T00:00:00.000Z',
        endDate: '2027-04-01T00:00:00.000Z',
      }).expect(400);
      await list({ status: 'unknown' }).expect(400);
      await list({ professionalId: 'not-a-uuid' }).expect(400);
    });
  });

  it('validates working hours on the professional', async () => {
    await t
      .http()
      .put(`/clinics/${clinic}/professionals/${solo.id}`)
      .set(auth(owner))
      .send({ workStartTime: '18:00', workEndTime: '08:00' })
      .expect(400);
    await t
      .http()
      .put(`/clinics/${clinic}/professionals/${solo.id}`)
      .set(auth(owner))
      .send({ workEndTime: '07:00' })
      .expect(400);
    await t
      .http()
      .put(`/clinics/${clinic}/professionals/${solo.id}`)
      .set(auth(owner))
      .send({ workDays: ['segunda'] })
      .expect(400);
    await t
      .http()
      .put(`/clinics/${clinic}/professionals/${solo.id}`)
      .set(auth(owner))
      .send({ workSchedule: { friday: { start: '13:00', end: '12:00' } } })
      .expect(400);
  });
});
