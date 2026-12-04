import { Modal } from './Modal';
import { Button } from './Button';

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  /** Destructive by default; `primary` for confirmations that are not. */
  confirmVariant?: 'danger' | 'primary';
  confirmDisabled?: boolean;
  isLoading?: boolean;
  /** Shown inside the dialog, where a screen reader can still reach it. */
  error?: string | null;
  /** Body text; defaults to the irreversible-action warning. */
  children?: React.ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirmar',
  confirmVariant = 'danger',
  confirmDisabled = false,
  isLoading = false,
  error,
  children,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={() => !isLoading && onClose()}
      title={title}
      description={description}
      className="max-w-md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            Cancelar
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} loading={isLoading} disabled={confirmDisabled}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children ?? <p className="text-sm text-fg-muted">Esta ação não pode ser desfeita.</p>}
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger-600 dark:text-danger-400">
          {error}
        </p>
      )}
    </Modal>
  );
}
