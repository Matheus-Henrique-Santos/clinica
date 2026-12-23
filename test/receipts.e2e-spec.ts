import { APPOINTMENTS_CLOCK } from '../src/modules/appointments/services/appointments/appointments.service';
import { Logger } from '@nestjs/common';
import { createServer, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { resetAppConfig } from '../src/config';
import {
  createTestApp,
  firstAccess,
  signUp,
  TestApp,
} from './support/test-app';

type Auth = { Authorization: string };
type Created = { id: string; tempPassword: string };

const FORGED = '%PDF-1.7\nfeito pelo doc-forge';

const bodyOf = async (request: IncomingMessage) => {
  let body = '';
  for await (const chunk of request) body += String(chunk);
  return body;
};

describe('Receipt of a session (e2e)', () => {
  const env = { ...process.env };
  let t: TestApp;
  let forge: Server;
  let forgeStatus = 201;
  let rendered: { html: string; filename: string }[] = [];
  let owner: Auth;
  let reception: Auth;
  let professional: Auth;
  let base: string;
  let professionalId: string;
  let patientId: string;
  let hour = 8;

  const post = async (path: string, body: object, status = 201) =>
    (await t.http().post(path).set(owner).send(body).expect(status))
      .body as Created;

  /** A session of the same day, one hour after the last one. */
  const session = async (extra: object, ...statuses: string[]) => {
    const start = `2027-03-09T${String(hour++).padStart(2, '0')}`;
    const { id } = await post(`${base}/appointments`, {
      professionalId,
      patientId,
      value: 120.5,
      startTime: `${start}:00:00-03:00`,
      endTime: `${start}:50:00-03:00`,
      ...extra,
    });
    for (const status of statuses) {
      await t
        .http()
        .put(`${base}/appointments/${id}/status`)
        .set(owner)
        .send({ status })
        .expect(200);
    }
    return id;
  };

  const receipt = (id: string, auth: Auth, of = base) =>
    t
      .http()
      .get(`${of}/appointments/${id}/receipt`)
      .set(auth)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });
  const text = (response: { body: unknown }) =>
    (response.body as Buffer).toString('latin1');

  beforeAll(async () => {
    forge = createServer((request, response) => {
      void (async () => {
        const body = await bodyOf(request);
        if (request.url === '/v1/renders') {
          rendered.push(JSON.parse(body) as { html: string; filename: string });
          response.writeHead(forgeStatus, {
            'Content-Type': 'application/json',
          });
          response.end(JSON.stringify({ id: 'f-1', code: 'renderer_busy' }));
          return;
        }
        response.writeHead(200, { 'Content-Type': 'application/pdf' });
        response.end(FORGED);
      })();
    });
    await new Promise<void>((done) => forge.listen(0, '127.0.0.1', done));

    t = await createTestApp({
      // Sessions in 2027 are finished here: "now" is after all of them.
      override: (builder) =>
        builder
          .overrideProvider(APPOINTMENTS_CLOCK)
          .useValue(() => new Date('2028-01-01T00:00:00Z')),
    });
    owner = { Authorization: `Bearer ${(await signUp(t, 'Dora')).token}` };
    base = `/clinics/${
      (
        await post('/clinics', {
          name: 'Clínica Recibo',
          address: 'Rua das Flores, 10',
        })
      ).id
    }`;
    const hired = await post(`${base}/professionals`, {
      firstName: 'Rafael',
      lastName: 'Souza',
      specialty: 'Pilates',
      email: 'rafael.recibo@example.test',
    });
    professionalId = hired.id;
    professional = {
      Authorization: `Bearer ${await firstAccess(t, 'rafael.recibo@example.test', hired.tempPassword)}`,
    };
    const desk = await post(`${base}/receptionists`, {
      firstName: 'Rita',
      lastName: 'Balcão',
      email: 'rita.recibo@example.test',
    });
    reception = {
      Authorization: `Bearer ${await firstAccess(t, 'rita.recibo@example.test', desk.tempPassword)}`,
    };
    patientId = (
      await post(`${base}/patients`, { firstName: 'Carla', lastName: 'Dias' })
    ).id;
  });

  afterEach(() => {
    process.env = { ...env };
    resetAppConfig();
    forgeStatus = 201;
    rendered = [];
  });

  afterAll(async () => {
    await t?.close();
    await new Promise((done) => forge.close(done));
  });

  const useForge = () => {
    process.env.PDF_DRIVER = 'doc-forge';
    process.env.DOC_FORGE_URL = `http://127.0.0.1:${(forge.address() as AddressInfo).port}`;
    process.env.DOC_FORGE_KEY = 'df_teste';
    resetAppConfig();
  };

  it('is issued by the owner and the reception, not by the professional', async () => {
    const id = await session({}, 'confirmed', 'completed');

    for (const auth of [owner, reception]) {
      const response = await receipt(id, auth).expect(200);
      expect(response.headers).toMatchObject({
        'content-type': 'application/pdf',
        'content-disposition': `attachment; filename="recibo-2027-03-09-${id.slice(0, 8).toUpperCase()}.pdf"`,
        'cache-control': 'private, no-store',
      });
      expect(text(response)).toMatch(/^%PDF-/);
    }
    await receipt(id, professional).expect(403);
    await t.http().get(`${base}/appointments/${id}/receipt`).expect(401);
  });

  it('waits for the session to be finished, priced and linked to a patient', async () => {
    const refusals: [string, RegExp][] = [
      [await session({}, 'confirmed'), /marcada como realizada/],
      [
        await session({ value: undefined }, 'confirmed', 'completed'),
        /Informe o valor/,
      ],
      [
        await session({ patientId: undefined }, 'confirmed', 'completed'),
        /Vincule o paciente/,
      ],
    ];
    for (const [id, message] of refusals) {
      const response = await receipt(id, owner).expect(422);
      expect(JSON.parse((response.body as Buffer).toString())).toMatchObject({
        message: expect.stringMatching(message) as string,
      });
    }
  });

  it('still comes out after the patient left the clinic', async () => {
    const gone = await post(`${base}/patients`, { firstName: 'Bento' });
    const id = await session({ patientId: gone.id }, 'confirmed', 'completed');
    await t
      .http()
      .delete(`${base}/patients/${gone.id}`)
      .set(owner)
      .expect(({ status }) => expect(status).toBeLessThan(300));
    await receipt(id, reception).expect(200);
  });

  it('does not reach the sessions of another clinic', async () => {
    const id = await session({}, 'confirmed', 'completed');
    const other = {
      Authorization: `Bearer ${(await signUp(t, 'Outra')).token}`,
    };
    const created = await t
      .http()
      .post('/clinics')
      .set(other)
      .send({ name: 'Clínica Vizinha' })
      .expect(201);
    const theirs = `/clinics/${(created.body as Created).id}`;

    await receipt(id, other).expect(403);
    await receipt(id, other, theirs).expect(404);
    await receipt('123', owner).expect(400);
  });

  it('comes from doc-forge when configured, and from here when it fails', async () => {
    const id = await session({}, 'confirmed', 'completed');
    useForge();

    expect(text(await receipt(id, owner).expect(200))).toBe(FORGED);
    expect(rendered).toHaveLength(1);
    expect(rendered[0].html).toContain(
      'Recebemos de Carla Dias, a importância de R$ 120,50 (cento e vinte reais e cinquenta centavos), referente à sessão de Pilates realizada em 09/03/2027, às ',
    );
    // The file name is kept by the service: it does not carry who was treated.
    expect(rendered[0].filename).not.toContain('Carla');

    forgeStatus = 503;
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const fallback = await receipt(id, owner).expect(200);
    expect(rendered).toHaveLength(2);
    expect(text(fallback)).toMatch(/^%PDF-/);
    expect(text(fallback)).not.toBe(FORGED);
    expect(warn).toHaveBeenCalledWith(
      `doc-forge não gerou o recibo ${id.slice(0, 8).toUpperCase()} (HTTP 503 renderer_busy); gerado aqui.`,
    );
    warn.mockRestore();
  });
});
