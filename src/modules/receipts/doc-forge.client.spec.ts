import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { resetAppConfig } from '../../config';
import { DocForgeClient } from './doc-forge.client';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const PDF = '%PDF-1.7\nrecibo';

describe('DocForgeClient', () => {
  const env = { ...process.env };
  let client: DocForgeClient;
  let calls: { url: string; init: RequestInit }[];

  const respond = (...responses: (Response | Error)[]) => {
    calls = [];
    client.fetch = (url: unknown, init?: RequestInit) => {
      calls.push({ url: url as string, init: init! });
      const next = responses.shift()!;
      return next instanceof Error
        ? Promise.reject(next)
        : Promise.resolve(next);
    };
  };

  beforeEach(() => {
    Object.assign(process.env, {
      DATABASE_USERNAME: 'u',
      DATABASE_PASSWORD: 'p',
      DATABASE_NAME: 'd',
      JWT_SECRET: 'segredo-de-teste-123',
      PDF_DRIVER: 'doc-forge',
      DOC_FORGE_URL: 'http://forge:8100/',
      DOC_FORGE_KEY: 'df_teste',
    });
    resetAppConfig();
    client = new DocForgeClient();
  });

  afterAll(() => {
    process.env = env;
    resetAppConfig();
  });

  it('renders the page and downloads the file through the API', async () => {
    respond(json(201, { id: 'f-1' }), new Response(PDF));

    const pdf = await client.render('<p>oi</p>', 'recibo.pdf');

    expect(pdf.toString()).toBe(PDF);
    expect(calls.map(({ url }) => url)).toEqual([
      'http://forge:8100/v1/renders',
      'http://forge:8100/v1/files/f-1/content',
    ]);
    for (const { init } of calls) {
      expect(init.headers).toMatchObject({ Authorization: 'Bearer df_teste' });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({
      html: '<p>oi</p>',
      filename: 'recibo.pdf',
      options: { format: 'A5', landscape: true },
    });
  });

  it.each<[string, (Response | Error)[], RegExp]>([
    [
      'a refused key',
      [json(401, { code: 'unauthorized', detail: 'x' })],
      /^HTTP 401 unauthorized$/,
    ],
    [
      'a failing gateway',
      [new Response('<html>', { status: 502 })],
      /^HTTP 502 sem código$/,
    ],
    [
      'a refused connection, without the address or the key',
      [
        new TypeError('fetch failed http://u:senha@forge df_teste', {
          cause: { code: 'ECONNREFUSED' },
        }),
      ],
      /^fora do ar: ECONNREFUSED$/,
    ],
    [
      'an answer that is not JSON, without repeating it',
      [new Response('"Carla Dias" <html>', { status: 201 })],
      /^resposta que não é JSON$/,
    ],
    ['an answer without the file', [json(201, {})], /sem o id/],
    [
      'a file already gone',
      [json(201, { id: 'f' }), json(404, { code: 'file_not_found' })],
      /^HTTP 404 file_not_found$/,
    ],
    [
      'something that is not a PDF',
      [json(201, { id: 'f' }), new Response('<html>')],
      /não é um PDF/,
    ],
  ])('fails on %s', async (_, responses, message) => {
    respond(...responses);
    await expect(client.render('<p>', 'r.pdf')).rejects.toThrow(message);
  });

  it('gives up when the file stops halfway', async () => {
    process.env.DOC_FORGE_TIMEOUT_MS = '500';
    resetAppConfig();
    const server = createServer((request, response) => {
      if (request.url === '/v1/renders') {
        response.writeHead(201, { 'Content-Type': 'application/json' });
        response.end('{"id":"f-1"}');
        return;
      }
      response.writeHead(200, { 'Content-Length': '1000' });
      response.write('%PDF-1.7');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    process.env.DOC_FORGE_URL = `http://127.0.0.1:${port}`;
    resetAppConfig();
    try {
      await expect(client.render('<p>', 'r.pdf')).rejects.toThrow(
        /^tempo esgotado$/,
      );
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
