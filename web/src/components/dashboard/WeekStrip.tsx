import { cn } from '../../utils/cn';
import { formatShortDay } from './dashboardModel';

interface WeekStripProps {
  days: Array<{ date: string; count: number }>;
  selected: string;
  onSelect: (date: string) => void;
}

/** Appointments per day for the coming week, as clickable bars. */
export function WeekStrip({ days, selected, onSelect }: WeekStripProps) {
  const max = Math.max(1, ...days.map((d) => d.count));

  return (
    <ol className="grid grid-cols-7 gap-1.5" aria-label="Atendimentos nos próximos 7 dias">
      {days.map((day) => {
        const { weekday, day: dayOfMonth } = formatShortDay(day.date);
        const isSelected = day.date === selected;
        return (
          <li key={day.date}>
            <button
              type="button"
              onClick={() => onSelect(day.date)}
              aria-pressed={isSelected}
              className={cn(
                'group flex w-full flex-col items-center gap-1.5 rounded-xl px-1 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                isSelected ? 'bg-primary-50 dark:bg-primary-950' : 'hover:bg-surface-muted',
              )}
            >
              <span className="text-xs font-semibold text-fg">
                {day.count}
                <span className="sr-only"> {day.count === 1 ? 'atendimento' : 'atendimentos'}, </span>
              </span>
              <span className="flex h-20 w-full items-end justify-center">
                <span
                  className={cn(
                    'w-3/5 rounded-full transition-colors',
                    day.count === 0
                      ? 'bg-line'
                      : isSelected
                        ? 'bg-primary-600 dark:bg-primary-400'
                        : 'bg-primary-300 group-hover:bg-primary-400 dark:bg-primary-700',
                  )}
                  style={{ height: `${Math.max(8, (day.count / max) * 100)}%` }}
                />
              </span>
              <span className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{weekday}</span>{' '}
              <span className={cn('text-sm font-semibold', isSelected ? 'text-primary-700 dark:text-primary-300' : 'text-fg-muted')}>
                {dayOfMonth}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
