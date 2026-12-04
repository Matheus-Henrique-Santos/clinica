/**
 * Toasts live outside the dialog portal; dismissing one must not count as an
 * outside click, or the open form (and what the user typed) would be lost.
 */
export function keepOpenOnToastClick(event: { target: EventTarget | null; preventDefault: () => void }): void {
  if (event.target instanceof Element && event.target.closest('[data-toaster]')) {
    event.preventDefault();
  }
}
