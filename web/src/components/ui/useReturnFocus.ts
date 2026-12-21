import { useRef, type RefObject } from 'react';

/** Where the keyboard was before the first of a chain of dialogs (form → password) opened. */
let origin: HTMLElement | null = null;

/**
 * Radix gives the focus back only to a `Dialog.Trigger`. Ours open from state,
 * so without this, closing one would drop keyboard and screen reader users at
 * the top of the page. When the origin is gone (a removed item), the focus
 * goes to the main content, as after a click on the agenda, which focuses nothing.
 */
export function useReturnFocus(initialFocus?: RefObject<HTMLElement | null>) {
  const target = useRef<HTMLElement | null>(null);
  /** The control that opened this dialog from inside another one, and that dialog. */
  const opener = useRef<{ control: HTMLElement; dialog: HTMLElement } | null>(null);
  return {
    onOpenAutoFocus: (event: Event) => {
      const current = document.activeElement;
      const below = current?.closest<HTMLElement>('[role="dialog"]');
      opener.current = below && current instanceof HTMLElement ? { control: current, dialog: below } : null;
      if (current instanceof HTMLElement && current !== document.body && !current.closest('[role="dialog"]')) {
        origin = current;
      }
      target.current = origin;
      if (initialFocus?.current) {
        event.preventDefault();
        initialFocus.current.focus();
      }
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      // Stacked dialogs: back to the one below, on the same control unless it is gone (a removed item).
      if (opener.current?.dialog.isConnected && opener.current.dialog.dataset.state === 'open') {
        const { control, dialog } = opener.current;
        (control.isConnected ? control : dialog).focus({ preventScroll: true });
        return;
      }
      // Another dialog took over and already holds the focus.
      if (document.querySelector('[role="dialog"]')) return;
      const back = target.current?.isConnected ? target.current : document.getElementById('conteudo');
      origin = null;
      // Back where the person was, without moving the page under a mouse user.
      back?.focus({ preventScroll: true });
    },
  };
}
