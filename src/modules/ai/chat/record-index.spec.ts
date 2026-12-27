import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { Redactor } from '../domain/redaction';
import { embeddingFailure } from '../domain/provider-errors';
import { AiProviderError } from '../providers/ai-provider';
import { AiGatewayService } from '../services/ai-gateway.service';
import { Embedder, EMBEDDING_DIMENSIONS } from './embeddings';
import { RecordIndexService } from './record-index.service';

const vector = () => new Array<number>(EMBEDDING_DIMENSIONS).fill(0.1);

/** Remote embedder that answers with `size`-long vectors and 10 tokens/text. */
function remoteEmbedder(size = EMBEDDING_DIMENSIONS) {
  const calls: string[][] = [];
  const embedder: Embedder = {
    name: 'openai:emb',
    embed: (texts) => {
      calls.push(texts);
      return Promise.resolve({
        vectors: texts.map(() => new Array<number>(size).fill(0.1)),
        inputTokens: 10 * texts.length,
      });
    },
  };
  return { embedder, calls };
}

function fakeGateway(capHitAfterChecks = Infinity) {
  const recorded: Array<{ inputTokens: number; error?: string }> = [];
  let checks = 0;
  const gateway = {
    assertSpendWithinCap: jest.fn(() => {
      checks++;
      if (checks > capHitAfterChecks) {
        return Promise.reject(
          new HttpException(
            'Limite diário de gasto com a IA atingido para esta clínica',
            HttpStatus.TOO_MANY_REQUESTS,
          ),
        );
      }
      return Promise.resolve();
    }),
    recordEmbeddings: jest.fn(
      (_usage: unknown, outcome: { inputTokens: number; error?: string }) => {
        recorded.push(outcome);
        return Promise.resolve();
      },
    ),
  };
  return {
    service: gateway as unknown as AiGatewayService,
    spy: gateway,
    recorded,
  };
}

const usage = { clinicId: 'c1', userId: 'u1' };
const now = new Date('2027-03-10T12:00:00Z');
const asIs = { redact: (text: string) => text } as unknown as Redactor;

/**
 * Runs sync() over `count` changed documents, with the database reads
 * stubbed: returns what reached the write (by position) and the outcome.
 */
async function syncOf(service: RecordIndexService, count: number) {
  const pending = Array.from({ length: count }, (_v, i) => ({
    content: `nota ${i}`,
  }));
  jest
    .spyOn(service as never, 'changedDocuments')
    .mockResolvedValue(pending as never);
  const written: Array<Map<string, number[]>> = [];
  jest
    .spyOn(service as never, 'syncLocked')
    .mockImplementation((...args: unknown[]) => {
      written.push(args[3] as Map<string, number[]>);
      return Promise.resolve() as never;
    });
  const dataSource = {
    manager: {},
    transaction: (work: (m: unknown) => Promise<void>) =>
      work({ query: () => Promise.resolve() }),
  } as unknown as DataSource;
  const failure = await service
    .sync(dataSource, 'c1', 'p1', asIs, usage, now)
    .then(() => undefined)
    .catch((e: unknown) => e);
  const hashes = pending.map((d) =>
    (service as unknown as { hash(c: string): string }).hash(d.content),
  );
  return { failure, written, hashes };
}

describe('RecordIndexService (embeddings spend)', () => {
  it('records a batch of the wrong size as a failure, with its tokens', async () => {
    const { embedder } = remoteEmbedder(128);
    const { service: gateway, recorded } = fakeGateway();
    const service = new RecordIndexService(embedder, gateway);

    await expect(service.embedQuery('dor lombar', asIs, usage)).rejects.toThrow(
      AiProviderError,
    );
    expect(recorded).toEqual([
      expect.objectContaining({
        inputTokens: 10,
        error: `O modelo de embeddings não devolveu vetores de ${EMBEDDING_DIMENSIONS} dimensões`,
      }),
    ]);
  });

  it('records a batch with fewer vectors than texts as a failure', async () => {
    const embedder: Embedder = {
      name: 'openai:emb',
      embed: () => Promise.resolve({ vectors: [vector()], inputTokens: 20 }),
    };
    const { service: gateway, recorded } = fakeGateway();
    const service = new RecordIndexService(embedder, gateway);

    const { failure, written } = await syncOf(service, 2);
    expect(failure).toBeInstanceOf(AiProviderError);
    expect(recorded).toEqual([
      expect.objectContaining({
        inputTokens: 20,
        error: 'O modelo de embeddings devolveu 1 vetores para 2 textos',
      }),
    ]);
    // Nothing was usable: no write at all.
    expect(written).toHaveLength(0);
  });

  it('checks the spend cap before every remote batch, stops at it and keeps what was paid', async () => {
    const { embedder, calls } = remoteEmbedder();
    // The first two checks pass; the third (before batch 3) is over the cap.
    const { service: gateway, recorded, spy } = fakeGateway(2);
    const service = new RecordIndexService(embedder, gateway);

    const { failure, written, hashes } = await syncOf(service, 64 * 2 + 5);
    expect(failure).toBeInstanceOf(HttpException);
    expect((failure as HttpException).getStatus()).toBe(429);
    // Two batches went out and were logged; the third never left.
    expect(calls.map((c) => c.length)).toEqual([64, 64]);
    expect(recorded.map((r) => r.error)).toEqual([undefined, undefined]);
    expect(spy.assertSpendWithinCap).toHaveBeenCalledTimes(3);
    expect(spy.assertSpendWithinCap).toHaveBeenCalledWith('c1', now);
    // The 128 vectors already paid for are written, the rest waits.
    expect(written).toHaveLength(1);
    expect([...written[0].keys()]).toEqual(hashes.slice(0, 128));
  });

  it('keeps the batches paid before a provider failure', async () => {
    let call = 0;
    const embedder: Embedder = {
      name: 'openai:emb',
      embed: (texts) => {
        call++;
        if (call === 2) {
          return Promise.reject(new AiProviderError('Fora do ar', true, 503));
        }
        return Promise.resolve({
          vectors: texts.map(vector),
          inputTokens: texts.length,
        });
      },
    };
    const { service: gateway, recorded } = fakeGateway();
    const service = new RecordIndexService(embedder, gateway);

    const { failure, written, hashes } = await syncOf(service, 70);
    expect(failure).toBeInstanceOf(AiProviderError);
    expect(recorded.map((r) => r.error)).toEqual([undefined, 'Fora do ar']);
    expect([...written[0].keys()]).toEqual(hashes.slice(0, 64));
  });

  it('sends every batch while under the cap and writes them all', async () => {
    const { embedder, calls } = remoteEmbedder();
    const { service: gateway } = fakeGateway();
    const service = new RecordIndexService(embedder, gateway);

    const { failure, written } = await syncOf(service, 130);
    expect(failure).toBeUndefined();
    expect(calls.map((c) => c.length)).toEqual([64, 64, 2]);
    expect(written[0].size).toBe(130);
  });

  it('neither checks the cap nor logs for the local embedder', async () => {
    const embedder: Embedder = {
      name: 'local-hashing',
      embed: (texts) =>
        Promise.resolve({ vectors: texts.map(vector), inputTokens: 0 }),
    };
    const { service: gateway, recorded, spy } = fakeGateway(0);
    const service = new RecordIndexService(embedder, gateway);

    const { failure, written } = await syncOf(service, 2);
    expect(failure).toBeUndefined();
    expect(written[0].size).toBe(2);
    expect(spy.assertSpendWithinCap).not.toHaveBeenCalled();
    expect(recorded).toHaveLength(0);
  });

  it('records a body off the documented shape as a failure, with its tokens', async () => {
    const embedder: Embedder = {
      name: 'openai:emb',
      embed: (texts) =>
        Promise.resolve({
          // One item without `embedding`, one with a NaN.
          vectors: [
            undefined as unknown as number[],
            [Number.NaN, ...vector().slice(1)],
          ],
          inputTokens: 7 * texts.length,
        }),
    };
    const { service: gateway, recorded } = fakeGateway();
    const service = new RecordIndexService(embedder, gateway);

    const { failure, written } = await syncOf(service, 2);
    expect(failure).toBeInstanceOf(AiProviderError);
    expect(recorded).toEqual([
      expect.objectContaining({
        inputTokens: 14,
        error: `O modelo de embeddings não devolveu vetores de ${EMBEDDING_DIMENSIONS} dimensões`,
      }),
    ]);
    expect(written).toHaveLength(0);
  });

  it('turns an unexpected error of the model call into a provider failure', async () => {
    const embedder: Embedder = {
      name: 'openai:emb',
      embed: () => Promise.reject(new TypeError('data.data is not iterable')),
    };
    const { service: gateway, recorded } = fakeGateway();
    const service = new RecordIndexService(embedder, gateway);

    const failure = await service
      .embedQuery('dor', asIs, usage)
      .catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(AiProviderError);
    expect(recorded).toEqual([
      expect.objectContaining({
        error: 'O modelo de embeddings devolveu uma resposta inesperada',
      }),
    ]);
    expect(embeddingFailure(failure)).toBeInstanceOf(HttpException);
  });

  it('logs a usage row that could not be written and answers as ours', async () => {
    const { embedder } = remoteEmbedder();
    const { service: gateway, spy } = fakeGateway();
    const lost = new Error('Connection terminated unexpectedly');
    spy.recordEmbeddings.mockRejectedValue(lost);
    const service = new RecordIndexService(embedder, gateway);
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    const failure = await service
      .embedQuery('dor lombar', asIs, usage)
      .catch((e: unknown) => e);
    // The provider answered: the failure is our database's (500).
    expect(failure).toBe(lost);
    expect(embeddingFailure(failure)).toBe(lost);
    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(
        /Uso de embeddings não registrado \(clínica c1, modelo openai:emb, 10 tokens\): Connection terminated/,
      ),
    );
    // Never the text that went to the model.
    expect(String(log.mock.calls[0][0])).not.toMatch(/dor lombar/);
    log.mockRestore();
  });

  it('keeps the provider error when its usage row cannot be written either', async () => {
    const embedder = remoteEmbedder(128).embedder;
    const { service: gateway, spy } = fakeGateway();
    spy.recordEmbeddings.mockRejectedValue(new Error('deadlock detected'));
    const service = new RecordIndexService(embedder, gateway);
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    const failure = await service
      .embedQuery('dor', asIs, usage)
      .catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(AiProviderError);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  it('passes a database failure of the spend check through, not as the provider', async () => {
    const { embedder, calls } = remoteEmbedder();
    const { service: gateway, spy } = fakeGateway();
    const lost = new Error('Connection terminated unexpectedly');
    spy.assertSpendWithinCap.mockRejectedValue(lost);
    const service = new RecordIndexService(embedder, gateway);

    const { failure, written } = await syncOf(service, 2);
    expect(failure).toBe(lost);
    expect(embeddingFailure(failure)).toBe(lost);
    expect(calls).toHaveLength(0);
    expect(written).toHaveLength(0);
  });

  it('records a vector with an infinite value as a failure', async () => {
    const embedder: Embedder = {
      name: 'openai:emb',
      // JSON.parse('1e999') is Infinity: pgvector would refuse it.
      embed: () =>
        Promise.resolve({
          vectors: [[Number.POSITIVE_INFINITY, ...vector().slice(1)]],
          inputTokens: 5,
        }),
    };
    const { service: gateway, recorded } = fakeGateway();
    const service = new RecordIndexService(embedder, gateway);

    await expect(service.embedQuery('dor', asIs, usage)).rejects.toThrow(
      AiProviderError,
    );
    expect(recorded).toEqual([
      expect.objectContaining({
        inputTokens: 5,
        error: `O modelo de embeddings não devolveu vetores de ${EMBEDDING_DIMENSIONS} dimensões`,
      }),
    ]);
  });
});
