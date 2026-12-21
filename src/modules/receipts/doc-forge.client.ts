import { Injectable } from '@nestjs/common';
import { appConfig } from '../../config';

type Fetch = typeof globalThis.fetch;

/** Messages are written here and safe to log: never the key, the address or what was sent. */
export class DocForgeError extends Error {}

/**
 * HTML → PDF by the shared doc-forge service.
 *
 * Contract (doc-forge v1, bearer key "df_…" with renders:write and
 * files:read): POST /v1/renders {html, filename, options} → 201 {id, …}; the
 * PDF comes from GET /v1/files/{id}/content, through the API itself, since the
 * signed storage address may not be reachable from here. Errors are
 * application/problem+json with `code` at the top.
 */
@Injectable()
export class DocForgeClient {
  /** Swappable in tests; resolved at call time so a spied global fetch is seen too. */
  fetch: Fetch = (input: Parameters<Fetch>[0], init?: RequestInit) =>
    globalThis.fetch(input, init);

  /** @throws DocForgeError */
  async render(html: string, filename: string): Promise<Buffer> {
    try {
      return await this.request(html, filename);
    } catch (error) {
      throw error instanceof DocForgeError
        ? error
        : new DocForgeError(reasonOf(error));
    }
  }

  private async request(html: string, filename: string): Promise<Buffer> {
    const { docForgeUrl, docForgeKey, timeoutMs } = appConfig().pdf;
    if (!docForgeUrl || !docForgeKey) {
      throw new DocForgeError('DOC_FORGE_URL/DOC_FORGE_KEY ausentes');
    }
    const base = docForgeUrl.replace(/\/+$/, '');
    const headers = { Authorization: `Bearer ${docForgeKey}` };
    // One deadline for both calls: somebody is waiting for the download.
    const signal = AbortSignal.timeout(timeoutMs);

    const rendered = await this.fetch(`${base}/v1/renders`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        html,
        filename,
        options: {
          format: 'A5',
          landscape: true,
          margin: { top: '14mm', right: '14mm', bottom: '14mm', left: '14mm' },
        },
      }),
      signal,
    });
    if (!rendered.ok) throw new DocForgeError(await problemOf(rendered));
    const id = ((await rendered.json()) as { id?: unknown } | null)?.id;
    if (typeof id !== 'string') {
      throw new DocForgeError('resposta sem o id do arquivo');
    }

    const content = await this.fetch(
      `${base}/v1/files/${encodeURIComponent(id)}/content`,
      { headers, signal },
    );
    if (!content.ok) throw new DocForgeError(await problemOf(content));
    const pdf = Buffer.from(await content.arrayBuffer());
    if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new DocForgeError('o conteúdo devolvido não é um PDF');
    }
    return pdf;
  }
}

function reasonOf(error: unknown): string {
  const { name, cause } = error as {
    name?: string;
    cause?: { code?: unknown };
  };
  if (name === 'TimeoutError') return 'tempo esgotado';
  if (name === 'SyntaxError') return 'resposta que não é JSON';
  // fetch only says "fetch failed"; what happened is in the cause.
  return `fora do ar: ${typeof cause?.code === 'string' ? cause.code : name}`;
}

async function problemOf(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    code?: unknown;
  } | null;
  // Only the stable code: the detail could repeat what was sent.
  const code = typeof body?.code === 'string' ? body.code : 'sem código';
  return `HTTP ${response.status} ${code}`;
}
