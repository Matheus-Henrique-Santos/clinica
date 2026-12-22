import {
  ChunkSource,
  PatientRecordChunk,
} from '../entities/patient-record-chunk.entity';
import { EMBEDDING_DIMENSIONS, HashingEmbedder, terms } from './embeddings';
import { cite, fitExcerpts, fitHistory } from './patient-chat.service';

const cosine = (a: number[], b: number[]) =>
  a.reduce((sum, v, i) => sum + v * b[i], 0);

describe('HashingEmbedder', () => {
  const embedder = new HashingEmbedder();

  it('produces normalised vectors of the stored size', async () => {
    const {
      vectors: [v],
    } = await embedder.embed(['Dor lombar ao sentar']);
    expect(v).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(cosine(v, v)).toBeCloseTo(1, 5);
  });

  it('ranks the note about the asked topic above an unrelated one', async () => {
    const {
      vectors: [question, lumbar, ankle],
    } = await embedder.embed([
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

describe('fitExcerpts', () => {
  const excerpt = (n: number, size: number) => ({ n, text: 'x'.repeat(size) });

  it('keeps the most relevant excerpts that fit and cuts the next one', () => {
    const fitted = fitExcerpts(
      [excerpt(1, 3000), excerpt(2, 3000), excerpt(3, 3000), excerpt(4, 10)],
      7000,
    );
    expect(fitted.included.map((e) => e.n)).toEqual([1, 2, 3]);
    expect(fitted.included[2].text).toHaveLength(1000);
    expect(fitted.included[2].text.endsWith('…')).toBe(true);
    // Nothing after the cut goes, even if small: relevance order is kept.
    expect(fitted).toMatchObject({ omitted: 1, cut: true });
    expect(
      fitted.included.reduce((sum, e) => sum + e.text.length, 0),
    ).toBeLessThanOrEqual(7000);
  });

  it('leaves out a piece too short to say anything', () => {
    const fitted = fitExcerpts([excerpt(1, 5000), excerpt(2, 5000)], 5100);
    expect(fitted).toMatchObject({ omitted: 1, cut: false });
    expect(fitted.included.map((e) => e.n)).toEqual([1]);
  });

  it('cuts even the first excerpt when it alone passes the budget', () => {
    const fitted = fitExcerpts([excerpt(1, 600_000)], 24_000);
    expect(fitted.included[0].text).toHaveLength(24_000);
    expect(fitted).toMatchObject({ omitted: 0, cut: true });
  });

  it('sends everything when it fits', () => {
    expect(fitExcerpts([excerpt(1, 10), excerpt(2, 10)], 100)).toMatchObject({
      omitted: 0,
      cut: false,
    });
  });
});

describe('fitHistory', () => {
  const turn = (n: number, size: number) => ({ n, text: 'y'.repeat(size) });

  it('keeps the newest turns that fit, in chronological order', () => {
    // Newest first, as read from the database.
    const kept = fitHistory([turn(3, 200), turn(2, 200), turn(1, 200)], 450);
    expect(kept.map((t) => t.n)).toEqual([2, 3]);
  });

  it('cuts the newest turn when it alone passes its share', () => {
    const [only] = fitHistory([turn(2, 3000), turn(1, 10)], 500);
    expect(only.n).toBe(2);
    expect(only.text.length).toBeLessThanOrEqual(500);
  });

  it('cuts at a space so a marker like [PACIENTE_1] stays whole', () => {
    const text = `${'palavra '.repeat(60)}[PACIENTE_1] ${'fim '.repeat(100)}`;
    const [only] = fitHistory([{ text }], 495);
    expect(only.text).not.toMatch(/\[PACIENTE_[^\]]*…$/);
    expect(only.text.endsWith('…')).toBe(true);
  });
});
