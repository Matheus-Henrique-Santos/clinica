import React from 'react';
import { cn } from '../../utils/cn';

export type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement>;

const Label = React.forwardRef<HTMLLabelElement, LabelProps>(({ className, ...props }, ref) => (
  <label ref={ref} className={cn('text-sm font-medium leading-none text-fg', className)} {...props} />
));
Label.displayName = 'Label';

export { Label };
