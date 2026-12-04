import React, { useId } from 'react';
import { cn } from '../../utils/cn';
import { Label } from './Label';

type ControlProps = {
  id: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'aria-required'?: boolean;
};

export interface FieldProps {
  label: string;
  /** Validation message; marks the control as invalid and announces it. */
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  /** A single Input/Select/Textarea; ids and aria attributes are injected. */
  children: React.ReactElement<ControlProps>;
}

/**
 * Wires a label, hint and error message to a form control so that every
 * form gets the same accessible markup without repeating ids by hand.
 */
export function Field({ label, error, hint, required = false, className, children }: FieldProps) {
  const generatedId = useId();
  const id = children.props.id ?? generatedId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [children.props['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined;

  const control = React.cloneElement(children, {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    'aria-required': required || undefined,
  });

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id}>
        {label}
        {required && (
          <span className="ml-0.5 text-danger-600 dark:text-danger-400" aria-hidden="true">
            *
          </span>
        )}
      </Label>
      {control}
      {hint && !error && (
        <p id={hintId} className="text-xs text-fg-subtle">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger-600 dark:text-danger-400">
          {error}
        </p>
      )}
    </div>
  );
}
