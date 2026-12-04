import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Clock } from 'lucide-react';
import { appointmentsService } from '../../services/appointments.service';
import type { AvailableSlot } from '../../services/appointments.service';
import { cn } from '../../utils/cn';
import { Button } from '../ui/Button';
import { Skeleton } from '../ui/Skeleton';

export interface FreeSlotPickerProps {
  clinicId: string;
  professionalId: string;
  durationMinutes?: number;
  appointmentTypeId?: string;
  /** First day searched (YYYY-MM-DD). */
  from: string;
  /** Start instant currently chosen in the form, highlighted when listed. */
  selectedStart?: string;
  onPick: (slot: AvailableSlot) => void;
}

const SLOTS_PER_PAGE = 24;

function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });
}

function nextDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(y, m - 1, d + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

/**
 * The professional's next free times (up to 60 days ahead, so next month
 * included), already skipping holidays, closures, time off and full times.
 */
export function FreeSlotPicker({
  clinicId,
  professionalId,
  durationMinutes,
  appointmentTypeId,
  from,
  selectedStart,
  onPick,
}: FreeSlotPickerProps) {
  const [cursor, setCursor] = useState<{ base: string; from: string }>({ base: from, from });
  // Restart from the form's date whenever it changes.
  const searchFrom = cursor.base === from ? cursor.from : from;

  const { data, isLoading, isError } = useQuery({
    queryKey: ['availability', clinicId, professionalId, appointmentTypeId ?? durationMinutes, searchFrom],
    queryFn: () =>
      appointmentsService.availability(clinicId, {
        professionalId,
        from: searchFrom,
        ...(appointmentTypeId ? { appointmentTypeId } : { durationMinutes }),
        stepMinutes: 30,
        limit: SLOTS_PER_PAGE,
      }),
    enabled: !!clinicId && !!professionalId && (!!appointmentTypeId || !!durationMinutes),
  });

  if (!professionalId) {
    return <p className="text-sm text-fg-subtle">Escolha o profissional para ver os horários livres.</p>;
  }
  if (isLoading) {
    return (
      <div className="flex flex-wrap gap-2" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-16 rounded-lg" />
        ))}
      </div>
    );
  }
  if (isError || !data) {
    return <p className="text-sm text-danger-600 dark:text-danger-400">Não foi possível buscar os horários livres.</p>;
  }
  if (!data.scheduleConfigured) {
    return <p className="text-sm text-fg-subtle">Este profissional ainda não tem jornada de trabalho cadastrada.</p>;
  }
  if (data.slots.length === 0) {
    return <p className="text-sm text-fg-subtle">Nenhum horário livre nos próximos 60 dias a partir desta data.</p>;
  }

  const byDay = new Map<string, AvailableSlot[]>();
  data.slots.forEach((slot) => byDay.set(slot.date, [...(byDay.get(slot.date) ?? []), slot]));
  const lastDate = data.slots[data.slots.length - 1].date;

  return (
    <div className="space-y-3">
      {[...byDay.entries()].map(([date, slots]) => (
        <div key={date} role="group" aria-label={dayLabel(date)}>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-fg-subtle">{dayLabel(date)}</p>
          <div className="flex flex-wrap gap-1.5">
            {slots.map((slot) => {
              const active = slot.start === selectedStart;
              return (
                <button
                  key={slot.start}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPick(slot)}
                  title={data.capacity > 1 ? `${slot.remaining} de ${data.capacity} vagas` : undefined}
                  className={cn(
                    'inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                    active
                      ? 'border-primary-700 bg-primary-700 text-white dark:border-primary-400 dark:bg-primary-500 dark:text-primary-950'
                      : 'border-line bg-surface text-fg hover:border-primary-300 hover:bg-primary-50 dark:hover:border-primary-700 dark:hover:bg-primary-950',
                  )}
                >
                  <Clock className="size-3.5 opacity-60" aria-hidden="true" />
                  {slot.time}
                  {data.capacity > 1 && <span className="text-xs font-medium opacity-70">·{slot.remaining}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {data.slots.length >= SLOTS_PER_PAGE && (
        <Button type="button" variant="ghost" size="sm" // Resume on the last listed day unless the whole page was that day.
          onClick={() => setCursor({ base: from, from: byDay.size > 1 ? lastDate : nextDay(lastDate) })}>
          Ver dias seguintes
          <ChevronRight aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
