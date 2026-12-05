import { Archive, FilePen, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge } from '../ui/Badge';
import type { RecordIntegrity, RecordStatus } from '../../types';

export function RecordBadges({ status, integrity }: { status: RecordStatus; integrity: RecordIntegrity }) {
  if (integrity === 'legacy') {
    return (
      <Badge tone="neutral" title="Registrado antes da assinatura eletrônica; somente leitura">
        <Archive className="size-3.5" aria-hidden="true" />
        Registro anterior
      </Badge>
    );
  }
  if (status === 'draft') {
    return (
      <Badge tone="warning">
        <FilePen className="size-3.5" aria-hidden="true" />
        Rascunho
      </Badge>
    );
  }
  if (integrity === 'mismatch') {
    return (
      <Badge tone="danger" title="O conteúdo não confere com o que foi assinado">
        <ShieldAlert className="size-3.5" aria-hidden="true" />
        Conteúdo alterado após a assinatura
      </Badge>
    );
  }
  return (
    <Badge tone="success" title="Conteúdo confere com o que foi assinado">
      <ShieldCheck className="size-3.5" aria-hidden="true" />
      Assinado
    </Badge>
  );
}

/** Pain on the 0–10 visual analogue scale, colour by severity. */
export function PainMeter({ level }: { level: number }) {
  const tone = level >= 7 ? 'bg-danger-500' : level >= 4 ? 'bg-warning-500' : 'bg-success-500';
  return (
    <div className="flex items-center gap-2" role="img" aria-label={`Dor ${level} de 10`}>
      <span className="text-xs font-medium text-fg-muted">Dor</span>
      <span className="h-2 w-24 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${level * 10}%` }} />
      </span>
      <span className="text-xs font-semibold tabular-nums text-fg" aria-hidden="true">
        {level}/10
      </span>
    </div>
  );
}
