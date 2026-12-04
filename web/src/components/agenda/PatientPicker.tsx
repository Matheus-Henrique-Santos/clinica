import { useId, useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { cn } from '../../utils/cn';
import { controlClass } from '../ui/controlStyles';
import type { Patient } from '../../types';
import { matchesPatient, personName } from './agendaModel';

const MAX_OPTIONS = 8;

export interface PatientPickerProps {
  id?: string;
  patients: Patient[];
  /** Selected patient id; empty string means "no patient yet". */
  value: string;
  onChange: (patientId: string) => void;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  'aria-required'?: boolean;
}

/**
 * Searchable patient field (WAI-ARIA combobox with a listbox popup). Typing
 * filters by name, CPF or phone; arrows + Enter pick without the mouse.
 */
export function PatientPicker({ id, patients, value, onChange, ...aria }: PatientPickerProps) {
  const listId = useId();
  const selected = patients.find((p) => p.id === value);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const options = useMemo(
    () => patients.filter((p) => p.isActive !== false && matchesPatient(p, query)).slice(0, MAX_OPTIONS),
    [patients, query],
  );

  const choose = (patient: Patient) => {
    onChange(patient.id);
    setQuery('');
    setOpen(false);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter' && open && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Escape' && open) {
      // Close only the list; the dialog around it stays open.
      event.stopPropagation();
      setOpen(false);
    }
  };

  const optionId = (index: number) => `${listId}-option-${index}`;
  const expanded = open && options.length > 0;

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden="true" />
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded ? optionId(active) : undefined}
        className={cn(controlClass, 'h-10 py-2 pl-9')}
        placeholder={selected ? personName(selected) : 'Buscar por nome, CPF ou telefone'}
        value={open ? query : selected ? personName(selected) : query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Text that was not picked from the list is discarded, never kept
          // on screen looking like a chosen patient.
          setOpen(false);
          setQuery('');
        }}
        onKeyDown={onKeyDown}
        {...aria}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Pacientes"
        hidden={!expanded}
        className="absolute inset-x-0 top-full z-10 mt-1.5 max-h-64 overflow-auto rounded-control border border-line bg-surface p-1 shadow-overlay"
      >
        {options.map((patient, index) => (
          <li
            key={patient.id}
            id={optionId(index)}
            role="option"
            aria-selected={patient.id === value}
            // mousedown keeps focus in the input so blur does not close first.
            onMouseDown={(event) => {
              event.preventDefault();
              choose(patient);
            }}
            onMouseEnter={() => setActive(index)}
            className={cn(
              'flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm',
              index === active ? 'bg-primary-50 text-primary-900 dark:bg-primary-950 dark:text-primary-100' : 'text-fg',
            )}
          >
            <span className="min-w-0">
              <span className="block truncate font-medium">{personName(patient)}</span>
              {patient.phone && <span className="block truncate text-xs text-fg-subtle">{patient.phone}</span>}
            </span>
            {patient.id === value && <Check className="size-4 shrink-0" aria-hidden="true" />}
          </li>
        ))}
      </ul>
      {selected && !open && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-semibold text-fg-muted hover:bg-surface-muted hover:text-fg"
        >
          Limpar
        </button>
      )}
    </div>
  );
}
