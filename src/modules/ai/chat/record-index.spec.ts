import { HttpException, HttpStatus } from '@nestjs/common';
import { Redactor } from '../domain/redaction';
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
const asIs = { redact: (text: string) => text } as unknown as Redactor;
const embedAll = (service: RecordIndexService, texts: string[]) =>
  service['embedAll'](texts, usage);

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

    await expect(embedAll(service, ['a', 'b'])).rejects.toThrow(
      AiProviderError,
    );
    expect(recorded).toHaveLength(1);
    expect(recorded[0].error).toMatch(/dimensões/);
  });

  it('checks the spend cap before every remote batch and stops at it', async () => {
    const { embedder, calls } = remoteEmbedder();
    // The first two checks pass; the third (before batch 3) is over the cap.
    const { service: gateway, recorded, spy } = fakeGateway(2);
    const service = new RecordIndexService(embedder, gateway);
    const texts = Array.from({ length: 64 * 2 + 5 }, (_v, i) => `nota ${i}`);

    const failure = await embedAll(service, texts).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(HttpException);
    expect((failure as HttpException).getStatus()).toBe(429);
    // Two batches went out and were logged; the third never left.
    expect(calls.map((c) => c.length)).toEqual([64, 64]);
    expect(recorded.map((r) => r.error)).toEqual([undefined, undefined]);
    expect(spy.assertSpendWithinCap).toHaveBeenCalledTimes(3);
    expect(spy.assertSpendWithinCap).toHaveBeenCalledWith('c1');
  });

  it('sends every batch while under the cap', async () => {
    const { embedder, calls } = remoteEmbedder();
    const { service: gateway } = fakeGateway();
    const service = new RecordIndexService(embedder, gateway);

    const vectors = await embedAll(
      service,
      Array.from({ length: 130 }, (_v, i) => `nota ${i}`),
    );
    expect(vectors).toHaveLength(130);
    expect(calls.map((c) => c.length)).toEqual([64, 64, 2]);
  });

  it('neither checks the cap nor logs for the local embedder', async () => {
    const embedder: Embedder = {
      name: 'local-hashing',
      embed: (texts) =>
        Promise.resolve({ vectors: texts.map(vector), inputTokens: 0 }),
    };
    const { service: gateway, recorded, spy } = fakeGateway(0);
    const service = new RecordIndexService(embedder, gateway);

    await expect(embedAll(service, ['a', 'b'])).resolves.toHaveLength(2);
    expect(spy.assertSpendWithinCap).not.toHaveBeenCalled();
    expect(recorded).toHaveLength(0);
  });
});
