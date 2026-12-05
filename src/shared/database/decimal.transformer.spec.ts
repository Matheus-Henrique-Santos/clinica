import { decimalToNumber } from './decimal.transformer';

describe('decimalToNumber', () => {
  it('reads the driver strings as numbers and keeps null', () => {
    expect(decimalToNumber.from('150.00')).toBe(150);
    expect(decimalToNumber.from('0.10')).toBeCloseTo(0.1);
    expect(decimalToNumber.from(null)).toBeNull();
  });

  it('writes numbers unchanged', () => {
    expect(decimalToNumber.to(199.9)).toBe(199.9);
    expect(decimalToNumber.to(null)).toBeNull();
  });
});
