import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('lets a later design-token radius override an earlier one', () => {
    expect(cn('rounded-control', 'rounded-card')).toBe('rounded-card');
  });

  it('lets a later shadow token override an earlier one', () => {
    expect(cn('shadow-card', 'shadow-overlay')).toBe('shadow-overlay');
  });

  it('resolves conflicting padding and drops falsy values', () => {
    expect(cn('px-4', false, undefined, 'px-6')).toBe('px-6');
  });

  it('keeps text colour and text size side by side', () => {
    expect(cn('text-sm', 'text-fg')).toBe('text-sm text-fg');
  });
});
