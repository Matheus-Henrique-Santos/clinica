import { apiErrorMessage } from './agendaModel';

export interface RescheduleChange {
  id: string;
  start: Date | null;
  end: Date | null;
  /** Puts the event back where it was (FullCalendar's `revert`). */
  revert: () => void;
}

export interface RescheduleDeps {
  update: (id: string, start: Date, end: Date) => Promise<unknown>;
  onSuccess: () => void;
  onError: (message: string) => void;
  onSettled: () => void;
}

/**
 * Persists a drag or resize. Each change keeps its own `revert`, so a
 * refusal always puts that event back even when several moves overlap.
 */
export async function reschedule(change: RescheduleChange, deps: RescheduleDeps): Promise<void> {
  if (!change.start || !change.end) {
    change.revert();
    return;
  }
  try {
    await deps.update(change.id, change.start, change.end);
    deps.onSuccess();
  } catch (error) {
    change.revert();
    deps.onError(apiErrorMessage(error));
  } finally {
    deps.onSettled();
  }
}
