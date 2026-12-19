/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8');

function token(name: string): string {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'));
  if (!match) throw new Error(`token --${name} not found`);
  return match[1];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE = '#ffffff';

describe('design tokens', () => {
  it('uses the brand teal and coral defined for controlador_agendas', () => {
    expect(token('color-primary-700')).toBe('#0f766e');
    expect(token('color-primary-500')).toBe('#14b8a6');
    expect(token('color-accent-500')).toBe('#f97362');
  });

  it.each([
    ['primary button (light)', 'color-primary-700', WHITE],
    ['danger button (light)', 'color-danger-600', WHITE],
    ['primary button (dark)', 'color-primary-500', '#042f2e'],
    ['danger button (dark)', 'color-danger-400', '#450a0a'],
    ['primary text/links (light)', 'color-primary-700', WHITE],
    ['warning text (light)', 'color-warning-700', WHITE],
    ['danger text (light)', 'color-danger-600', WHITE],
  ])('%s text meets WCAG AA (4.5:1)', (_label, bg, fg) => {
    expect(contrast(token(bg), fg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['light', /:root\s*\{([^}]*)\}/],
    ['dark', /\.dark\s*\{([^}]*)\}/],
  ])('%s theme text, field edges and focus ring meet WCAG AA', (_theme, block) => {
    const body = css.match(block)?.[1] ?? '';
    const value = (name: string) => body.match(new RegExp(`--ca-${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1] ?? '';
    for (const text of ['fg', 'fg-muted', 'fg-subtle']) {
      expect(contrast(value(text), value('surface'))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(value(text), value('canvas'))).toBeGreaterThanOrEqual(4.5);
    }
    // Form field edges and the focus ring.
    for (const edge of ['control', 'focus']) {
      expect(contrast(value(edge), value('surface'))).toBeGreaterThanOrEqual(3);
      expect(contrast(value(edge), value('canvas'))).toBeGreaterThanOrEqual(3);
    }
  });
});
