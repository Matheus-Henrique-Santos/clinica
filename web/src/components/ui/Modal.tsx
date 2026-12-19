import { useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { keepOpenOnToastClick } from './dialogGuards';
import { useReturnFocus } from './useReturnFocus';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  /** Action row pinned to the bottom of the dialog. */
  footer?: React.ReactNode;
  className?: string;
  /** Closes only by its buttons: for what cannot be shown again. */
  persistent?: boolean;
  /** Gets the focus on opening, instead of the first control. */
  initialFocus?: React.RefObject<HTMLElement | null>;
}

/**
 * Centered dialog built on Radix Dialog: focus trap, Escape/overlay close,
 * scroll lock and aria wiring come from Radix. A click outside does not close
 * a dialog with a form, which would throw away what was typed.
 */
export function Modal({ open, onClose, title, description, children, footer, className, persistent = false, initialFocus }: ModalProps) {
  const focus = useReturnFocus(initialFocus);
  const content = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <Dialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          {...focus}
          ref={content}
          onEscapeKeyDown={(event) => persistent && event.preventDefault()}
          onInteractOutside={(event) => {
            if (persistent || content.current?.querySelector('form')) event.preventDefault();
            else keepOpenOnToastClick(event);
          }}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-panel border border-line bg-surface text-fg shadow-overlay focus:outline-none data-[state=open]:animate-pop-in',
            className,
          )}
        >
          <div className={cn('flex items-start justify-between gap-4 px-6 pt-6', !children && 'pb-6')}>
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-semibold tracking-tight">{title}</Dialog.Title>
              {description && (
                <Dialog.Description className="mt-1 text-sm text-fg-subtle">{description}</Dialog.Description>
              )}
            </div>
            <Dialog.Close
              className="-mr-2 -mt-1 shrink-0 rounded-lg p-2 text-fg-subtle transition-colors hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              aria-label="Fechar"
            >
              <X className="size-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          {children && <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-4">{children}</div>}
          {footer && (
            <div className="flex flex-col-reverse gap-2 border-t border-line px-6 py-4 sm:flex-row sm:justify-end">
              {footer}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
