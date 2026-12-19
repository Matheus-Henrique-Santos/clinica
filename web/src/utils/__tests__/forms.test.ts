import { expect, it } from 'vitest';
import { moneyText, parseMoney } from '../forms';

it.each([
  ['', null],
  ['150', 150],
  ['150,00', 150],
  ['R$ 1.250,50', 1250.5],
  ['1.250', 1250],
  ['1250.50', 1250.5],
  ['0', 0],
])('reads %s as an amount', (text, expected) => {
  expect(parseMoney(text)).toBe(expected);
});

it.each(['abc', '-10', '1,234', '12.34,5', '1.25.0'])('refuses %s', (text) => {
  expect(parseMoney(text)).toBeNaN();
});

it('writes amounts the way they are typed', () => {
  expect(moneyText(1250.5)).toBe('1.250,50');
  expect(moneyText(null)).toBe('');
  expect(parseMoney(moneyText(98765.43))).toBe(98765.43);
});
