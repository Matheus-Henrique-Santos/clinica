import { AlertTriangle, CalendarCheck2, CalendarX2 } from 'lucide-react';
import { cn } from '../../utils/cn';
import { Input } from '../ui/Input';
import { Skeleton } from '../ui/Skeleton';
import type { SeriesPreview } from '../../services/series.service';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEKDAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export interface SeriesPanelProps {
  weekdays: number[];
  onWeekdaysChange: (weekdays: number[]) => void;
  sessions: number;
  onSessionsChange: (sessions: number) => void;
  preview?: SeriesPreview;
  isLoading: boolean;
  error?: string;
}

function formatDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

function formatTime(instant: string): string {
  return new Date(instant).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Package settings (weekdays and number of sessions) and the preview of
 * where each session lands, with the reason for every skipped day.
 */
export function SeriesPanel({
  weekdays,
  onWeekdaysChange,
  sessions,
  onSessionsChange,
  preview,
  isLoading,
  error,
}: SeriesPanelProps) {
  const toggle = (day: number) =>
    onWeekdaysChange(weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day].sort());

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-fg">Dias da semana</legend>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((label, day) => (
              <button
                key={label}
                type="button"
                aria-pressed={weekdays.includes(day)}
                aria-label={WEEKDAY_NAMES[day]}
                onClick={() => toggle(day)}
                className={cn(
                  'h-9 min-w-11 rounded-lg border px-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                  weekdays.includes(day)
                    ? 'border-primary-700 bg-primary-700 text-white dark:border-primary-400 dark:bg-primary-500 dark:text-primary-950'
                    : 'border-line bg-surface text-fg-muted hover:bg-surface-muted',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="w-28">
          <label htmlFor="series-sessions" className="mb-1.5 block text-sm font-medium text-fg">
            Sessões
          </label>
          <Input
            id="series-sessions"
            type="number"
            min={1}
            max={60}
            value={sessions}
            onChange={(e) => onSessionsChange(Number(e.target.value))}
          />
        </div>
      </div>

      <div aria-live="polite">
        {weekdays.length === 0 ? (
          <p className="text-sm text-fg-subtle">Escolha ao menos um dia da semana.</p>
        ) : isLoading ? (
          <div className="space-y-2" aria-busy="true">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-8 w-full rounded-lg" />
            ))}
          </div>
        ) : error ? (
          <p className="text-sm text-danger-700 dark:text-danger-300">{error}</p>
        ) : preview ? (
          <>
            <p className={cn('mb-2 flex items-center gap-2 text-sm font-medium', preview.complete ? 'text-fg' : 'text-warning-800 dark:text-warning-200')}>
              {!preview.complete && <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />}
              {preview.complete
                ? `${preview.scheduled} sessões de ${preview.durationMinutes} min até ${formatDate(preview.until)}`
                : `Só ${preview.scheduled} de ${sessions} sessões cabem nos próximos 6 meses`}
            </p>
            <ol className="max-h-56 space-y-1 overflow-auto pr-1" aria-label="Prévia das sessões">
              {preview.occurrences.map((o) => (
                <li
                  key={o.start}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm',
                    o.status === 'scheduled' ? 'bg-surface text-fg' : 'text-fg-subtle',
                  )}
                >
                  {o.status === 'scheduled' ? (
                    <CalendarCheck2 className="size-4 shrink-0 text-success-600 dark:text-success-400" aria-hidden="true" />
                  ) : (
                    <CalendarX2 className="size-4 shrink-0 text-accent-600 dark:text-accent-400" aria-hidden="true" />
                  )}
                  <span className={cn('tabular-nums', o.status === 'skipped' && 'line-through')}>
                    {formatDate(o.date)} · {formatTime(o.start)}
                  </span>
                  {o.status === 'skipped' && <span className="truncate text-xs">— pulada: {o.reason}</span>}
                </li>
              ))}
            </ol>
          </>
        ) : null}
      </div>
    </div>
  );
}
