import axe from 'axe-core';
import { expect } from 'vitest';

/**
 * Runs axe-core against a rendered tree and fails with a readable list of
 * violations. Colour contrast is skipped because jsdom does not compute
 * styles; the palette contrast is checked in tokens.test.ts instead.
 */
export async function expectNoAxeViolations(container: Element = document.body): Promise<void> {
  const results = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  const summary = results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nó(s))`);
  expect(summary).toEqual([]);
}
