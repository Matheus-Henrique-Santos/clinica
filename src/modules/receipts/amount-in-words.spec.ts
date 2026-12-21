import { amountInWords } from './amount-in-words';

describe('amountInWords', () => {
  it.each([
    [0, 'zero reais'],
    [0.01, 'um centavo'],
    [0.5, 'cinquenta centavos'],
    [1, 'um real'],
    [1.01, 'um real e um centavo'],
    [16, 'dezesseis reais'],
    [21, 'vinte e um reais'],
    [100, 'cem reais'],
    [101, 'cento e um reais'],
    [120.5, 'cento e vinte reais e cinquenta centavos'],
    [150, 'cento e cinquenta reais'],
    [999.99, 'novecentos e noventa e nove reais e noventa e nove centavos'],
    [1000, 'mil reais'],
    [1020, 'mil e vinte reais'],
    [1100, 'mil e cem reais'],
    [
      1234.56,
      'mil, duzentos e trinta e quatro reais e cinquenta e seis centavos',
    ],
    [2500, 'dois mil e quinhentos reais'],
    [1_000_000, 'um milhão de reais'],
    [1_000_001, 'um milhão e um reais'],
    [2_300_000, 'dois milhões e trezentos mil reais'],
    [
      99_999_999.99,
      'noventa e nove milhões, novecentos e noventa e nove mil, novecentos e noventa e nove reais e noventa e nove centavos',
    ],
  ])('%d → %s', (amount, words) => {
    expect(amountInWords(amount)).toBe(words);
  });

  it('does not lose a cent to binary fractions', () => {
    expect(amountInWords(0.1 + 0.2)).toBe('trinta centavos');
    expect(amountInWords(1.15)).toBe('um real e quinze centavos');
  });
});
