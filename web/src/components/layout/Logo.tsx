import { cn } from '../../utils/cn';

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5 text-lg font-bold tracking-tight text-fg', className)}>
      <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary-500 to-primary-700 text-white shadow-sm">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M5 7h14L5 17h14" />
        </svg>
      </span>
      <span>
        Zen<span className="text-primary-700 dark:text-primary-400">Fisio</span>
      </span>
    </span>
  );
}
