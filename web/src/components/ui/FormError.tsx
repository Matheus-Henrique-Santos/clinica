import { useEffect, useRef } from 'react';
import { AlertCircle } from 'lucide-react';

/**
 * Why the API refused a form. It stays inside the dialog: a toast vanishes in
 * seconds and the page behind the dialog is hidden from screen readers.
 */
export function FormError({ message }: { message: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  // The button is at the end of a form that scrolls; the reason is at the top.
  useEffect(() => {
    if (message) box.current?.scrollIntoView?.({ block: 'nearest' });
  }, [message]);

  if (!message) return null;
  return (
    <div
      ref={box}
      role="alert"
      className="flex items-start gap-2 rounded-control border border-danger-200 bg-danger-50 px-3.5 py-3 text-sm text-danger-800 dark:border-danger-800 dark:bg-danger-950 dark:text-danger-200"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
