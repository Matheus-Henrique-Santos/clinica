import { CheckCircle2, XCircle, Info, X } from 'lucide-react';
import { useToastStore } from '../../store/toastStore';
import { cn } from '../../utils/cn';
import type { ToastVariant } from '../../store/toastStore';

const variantStyles: Record<ToastVariant, string> = {
  success: 'text-success-600 dark:text-success-400',
  error: 'text-danger-600 dark:text-danger-400',
  info: 'text-primary-700 dark:text-primary-400',
};

const variantIcons: Record<ToastVariant, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
};

/**
 * The polite live region is always mounted so screen readers announce toasts
 * added later; errors additionally use role="alert" to interrupt.
 */
export function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  return (
    <div
      aria-live="polite"
      data-toaster=""
      // Radix decides whether a click was outside the dialog only after the click, when the
      // dismissed toast is already gone and cannot be recognised; it ignores a stopped one.
      onClick={(event) => event.stopPropagation()}
      className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
    >
      {toasts.map((t) => {
        const Icon = variantIcons[t.variant];
        return (
          <div
            key={t.id}
            role={t.variant === 'error' ? 'alert' : undefined}
            className="pointer-events-auto flex items-start gap-3 rounded-card border border-line bg-surface p-4 text-fg shadow-overlay animate-fade-in"
          >
            <Icon className={cn('mt-0.5 size-5 shrink-0', variantStyles[t.variant])} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{t.title}</p>
              {t.description && <p className="mt-0.5 text-sm text-fg-muted">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="shrink-0 rounded-md p-1 text-fg-subtle hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              aria-label="Fechar notificação"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
