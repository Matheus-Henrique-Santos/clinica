import { cva } from 'class-variance-authority';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset',
  {
    variants: {
      tone: {
        neutral: 'bg-surface-muted text-fg-muted ring-line',
        primary: 'bg-primary-50 text-primary-800 ring-primary-200 dark:bg-primary-950 dark:text-primary-200 dark:ring-primary-800',
        accent: 'bg-accent-50 text-accent-800 ring-accent-200 dark:bg-accent-950 dark:text-accent-200 dark:ring-accent-800',
        success: 'bg-success-50 text-success-800 ring-success-200 dark:bg-success-950 dark:text-success-200 dark:ring-success-800',
        warning: 'bg-warning-50 text-warning-800 ring-warning-200 dark:bg-warning-950 dark:text-warning-200 dark:ring-warning-800',
        danger: 'bg-danger-50 text-danger-800 ring-danger-200 dark:bg-danger-950 dark:text-danger-200 dark:ring-danger-800',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);
