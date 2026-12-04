import React from 'react';
import { cn } from '../../utils/cn';
import { controlClass } from './controlStyles';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, type = 'text', ...props }, ref) => (
  <input ref={ref} type={type} className={cn(controlClass, 'h-10 py-2', className)} {...props} />
));
Input.displayName = 'Input';

export { Input };
