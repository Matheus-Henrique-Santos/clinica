import { cva } from 'class-variance-authority';

/**
 * Single source of truth for actions. `primary` is the only filled teal
 * button; use it once per view for the main action and `outline`/`ghost`
 * for the rest. `danger` is reserved for destructive confirmations; row-level
 * destructive actions (cancel, no-show, delete) use `danger-soft`.
 */
export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary:
          'bg-primary-700 text-white shadow-sm hover:bg-primary-800 active:bg-primary-900 dark:bg-primary-500 dark:text-primary-950 dark:hover:bg-primary-400',
        secondary:
          'bg-primary-50 text-primary-800 hover:bg-primary-100 dark:bg-primary-950 dark:text-primary-200 dark:hover:bg-primary-900',
        outline: 'border border-line bg-surface text-fg hover:bg-surface-muted',
        ghost: 'text-fg-muted hover:bg-surface-muted hover:text-fg',
        'danger-soft':
          'bg-danger-50 text-danger-700 hover:bg-danger-100 dark:bg-danger-950 dark:text-danger-300 dark:hover:bg-danger-900',
        danger:
          'bg-danger-600 text-white shadow-sm hover:bg-danger-700 active:bg-danger-800 dark:bg-danger-500 dark:text-danger-950 dark:hover:bg-danger-400',
      },
      size: {
        sm: 'h-9 px-3',
        md: 'h-10 px-4',
        lg: 'h-12 px-6 text-base',
        icon: 'size-10',
        'icon-sm': 'size-8 rounded-lg',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);
