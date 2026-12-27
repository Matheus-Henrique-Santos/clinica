import { createHash } from 'node:crypto';
import { HttpOptions, postJson } from '../providers/http';

/** Fixed size of every stored vector (column `vector(256)`). */
export const EMBEDDING_DIMENSIONS = 256;

export interface EmbeddingBatch {
  vectors: number[][];
  /** Tokens billed by a remote model (0 for the local one). */
  inputTokens: number;
}

export interface Embedder {
  readonly name: string;
  embed(texts: string[]): Promise<EmbeddingBatch>;
}

export const EMBEDDER = Symbol('EMBEDDER');

const STOPWORDS = new Set(
  'a o as os de da das do dos e em no na nos nas um uma uns umas por para com sem que se ao aos à às foi é ser está são pelo pela mais menos muito pouco já não sim'
    .split(' ')
    .map((w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '')),
);

/** Lower-case, accent-free word stems of 3+ letters. */
export function terms(text: string): string[] {
  return (
    text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
      // Crude Portuguese stemming: plural and common verb endings.
      .map((w) => w.replace(/(oes|aes|ais|eis|ns|s)$/, '').slice(0, 8))
  );
}

function normalise(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  return norm === 0 ? vector : vector.map((v) => v / norm);
}

/**
 * Local embedder: signed feature hashing of word stems and bigrams. Runs
 * in-process, so no patient text leaves the server; good enough to rank a
 * single patient's few dozen notes. A semantic model can replace it via
 * EMBEDDINGS_PROVIDER without schema changes.
 */
export class HashingEmbedder implements Embedder {
  readonly name = 'local-hashing-v1';

  embed(texts: string[]): Promise<EmbeddingBatch> {
    return Promise.resolve({
      vectors: texts.map((text) => this.vector(text)),
      inputTokens: 0,
    });
  }

  private vector(text: string): number[] {
    const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
    const words = terms(text);
    const features = [
      ...words,
      ...words.slice(1).map((w, i) => `${words[i]}_${w}`),
    ];
    for (const feature of features) {
      const digest = createHash('md5').update(feature).digest();
      const index = digest.readUInt16BE(0) % EMBEDDING_DIMENSIONS;
      vector[index] += digest[2] & 1 ? 1 : -1;
    }
    return normalise(vector);
  }
}

function tokenCount(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : 0;
}

interface EmbeddingsResponse {
  data: Array<{ index: number; embedding: number[] }>;
  usage?: { prompt_tokens?: number; total_tokens?: number };
}

/** OpenAI-compatible /embeddings, asking for the stored dimension. */
export class OpenAiEmbedder implements Embedder {
  readonly name: string;

  constructor(
    private readonly config: {
      apiKey: string;
      model: string;
      baseUrl?: string;
    },
    private readonly http: HttpOptions,
  ) {
    this.name = `openai:${config.model}`;
  }

  async embed(texts: string[]): Promise<EmbeddingBatch> {
    if (texts.length === 0) return { vectors: [], inputTokens: 0 };
    const base = this.config.baseUrl ?? 'https://api.openai.com/v1';
    const data = await postJson<EmbeddingsResponse>(
      `${base.replace(/\/$/, '')}/embeddings`,
      { authorization: `Bearer ${this.config.apiKey}` },
      {
        model: this.config.model,
        input: texts,
        dimensions: EMBEDDING_DIMENSIONS,
      },
      this.http,
    );
    // A body off the documented shape still reports the tokens billed:
    // what is missing or malformed goes on as is, for the caller's check
    // to turn into a failure logged with them.
    const items: Array<Partial<EmbeddingsResponse['data'][number]> | null> =
      Array.isArray(data?.data) ? [...data.data] : [];
    return {
      vectors: items
        .sort((a, b) => Number(a?.index ?? 0) - Number(b?.index ?? 0))
        .map((d) =>
          Array.isArray(d?.embedding)
            ? normalise(d.embedding)
            : (d?.embedding as unknown as number[]),
        ),
      // Only a whole, non-negative count is believed (0: the caller
      // estimates), so an odd value never breaks the usage row.
      inputTokens: tokenCount(
        data?.usage?.prompt_tokens ?? data?.usage?.total_tokens,
      ),
    };
  }
}
