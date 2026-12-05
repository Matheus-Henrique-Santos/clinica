import {
  ChunkSource,
  PatientRecordChunk,
} from '../entities/patient-record-chunk.entity';
import { EMBEDDING_DIMENSIONS, HashingEmbedder, terms } from './embeddings';
import { cite } from './patient-chat.service';

const cosine = (a: number[], b: number[]) =>
  a.reduce((sum, v, i) => sum + v * b[i], 0);

describe('HashingEmbedder', () => {
  const embedder = new HashingEmbedder();

  it('produces normalised vectors of the stored size', async () => {
    const [v] = await embedder.embed(['Dor lombar ao sentar']);
    expect(v).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(cosine(v, v)).toBeCloseTo(1, 5);
  });

  it('ranks the note about the asked topic above an unrelated one', async () => {
    const [question, lumbar, ankle] = await embedder.embed([
      'Como está a dor lombar?',
      'S: dores lombares melhores, EVA 4. P: mobilização lombar.',
      'Entorse de tornozelo, treino proprioceptivo em prancha.',
    ]);
    expect(cosine(question, lumbar)).toBeGreaterThan(cosine(question, ankle));
  });

  it('folds accents, plurals and stopwords into the same terms', () => {
    expect(terms('As DORES lombares não pioraram')).toEqual([
      'dore',
      'lombare',
      'pioraram',
    ]);
    expect(terms('dor lombar')).toEqual(['dor', 'lombar']);
  });
});

describe('cite', () => {
  const chunk = (n: number, type: ChunkSource, date: string) =>
    ({
      id: `c${n}`,
      sourceType: type,
      sourceId: `s${n}`,
      sourceDate: date,
    }) as PatientRecordChunk;
  const excerpts = [
    chunk(1, ChunkSource.EVOLUTION, '2027-03-01'),
    chunk(2, ChunkSource.ASSESSMENT, '2027-02-20'),
  ];

  it('keeps markers of real excerpts and labels them by origin and date', () => {
    const result = cite(
      'Dor caiu para 4/10 [1], queixa inicial era 7/10 [2].',
      [1],
      excerpts,
    );
    expect(result.text).toBe(
      'Dor caiu para 4/10 [1], queixa inicial era 7/10 [2].',
    );
    expect(result.citations).toEqual([
      {
        n: 1,
        sourceType: 'evolution',
        sourceId: 's1',
        date: '2027-03-01',
        label: 'Evolução de 01/03/2027',
      },
      {
        n: 2,
        sourceType: 'assessment',
        sourceId: 's2',
        date: '2027-02-20',
        label: 'Avaliação de 20/02/2027',
      },
    ]);
  });

  it('drops markers that point to nothing', () => {
    const result = cite(
      'Melhorou [7]. Faltou duas vezes [2].',
      [7, 'x'],
      excerpts,
    );
    expect(result.text).toBe('Melhorou. Faltou duas vezes [2].');
    expect(result.citations.map((c) => c.n)).toEqual([2]);
  });

  it('ignores declared numbers that the text does not use', () => {
    const result = cite('Faltou duas vezes [2].', [1, 2], excerpts);
    expect(result.citations.map((c) => c.n)).toEqual([2]);
  });

  it('splits grouped and ranged markers', () => {
    expect(cite('Ver [1, 2] e [1-3].', [], excerpts).text).toBe(
      'Ver [1][2] e [1][2].',
    );
  });

  it('falls back to the declared list when the text has no marker', () => {
    expect(
      cite('Sem marcadores.', [2, 9], excerpts).citations.map((c) => c.n),
    ).toEqual([2]);
  });
});
