import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn';
import { controlClass } from './controlStyles';

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

/**
 * Native select with the design-system look. Native keeps keyboard,
 * screen-reader and mobile pickers working without extra code.
 */
const Select = React.forwardRef<HTMLSelectElement, SelectProps>(({ className, children, ...props }, ref) => (
  <div className="relative">
    <select ref={ref} className={cn(controlClass, 'h-10 cursor-pointer appearance-none py-2 pr-10', className)} {...props}>
      {children}
    </select>
    <ChevronDown
      className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle"
      aria-hidden="true"
    />
  </div>
));
Select.displayName = 'Select';

export { Select };
