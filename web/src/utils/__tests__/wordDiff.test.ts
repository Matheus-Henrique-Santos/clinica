import { describe, expect, it } from 'vitest';
import { diffWords } from '../wordDiff';

describe('diffWords', () => {
  it('marks only the words that changed', () => {
    expect(diffWords('paciente relata dor', 'Paciente relata dor.')).toEqual([
      { type: 'removed', text: 'paciente' },
      { type: 'added', text: 'Paciente' },
      { type: 'same', text: ' relata ' },
      { type: 'removed', text: 'dor' },
      { type: 'added', text: 'dor.' },
    ]);
  });

  it('handles empty sides and identical text', () => {
    expect(diffWords('', 'novo texto')).toEqual([{ type: 'added', text: 'novo texto' }]);
    expect(diffWords('igual', 'igual')).toEqual([{ type: 'same', text: 'igual' }]);
  });

  it('falls back to before/after for very long texts', () => {
    const long = 'a '.repeat(2000);
    expect(diffWords(long, `${long}b`).map((p) => p.type)).toEqual(['removed', 'added']);
  });
});
