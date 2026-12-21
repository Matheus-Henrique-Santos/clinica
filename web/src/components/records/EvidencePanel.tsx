import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookOpenCheck, ExternalLink, Search } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { apiErrorMessage } from '../agenda/agendaModel';
import { aiService, evidenceService, type EvidenceResult } from '../../services/ai.service';
import { SOAP_FIELDS } from '../../services/records.service';

export interface EvidencePanelProps {
  clinicId: string;
  patientId: string;
  fields: Record<string, string>;
}

/**
 * Evidence from PubMed for the case at hand. Every point links to the
 * articles it cites; nothing here goes into the record by itself.
 */
export function EvidencePanel({ clinicId, patientId, fields }: EvidencePanelProps) {
  const inputId = useId();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<EvidenceResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: status } = useQuery({
    queryKey: ['ai-status', clinicId],
    queryFn: () => aiService.status(clinicId),
    enabled: !!clinicId,
    staleTime: 5 * 60 * 1000,
  });
  if (!status?.enabled) {
    return null;
  }

  const hasNote = SOAP_FIELDS.some((f) => fields[f.key]?.trim());
  const canSearch = !!question.trim() || hasNote;

  const search = async () => {
    setLoading(true);
    setError(null);
    try {
      const filled = Object.fromEntries(SOAP_FIELDS.filter((f) => fields[f.key]?.trim()).map((f) => [f.key, fields[f.key]]));
      setResult(await evidenceService.find(clinicId, { patientId, question: question.trim() || undefined, fields: filled }));
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const number = new Map(result?.articles.map((a, i) => [a.pmid, i + 1]));

  return (
    <section aria-labelledby="evidence-title" className="rounded-card border border-line bg-surface-muted/60 p-4">
      <h3 id="evidence-title" className="flex items-center gap-2 text-sm font-semibold text-fg">
        <BookOpenCheck className="size-4 text-primary-600 dark:text-primary-400" aria-hidden="true" />
        Embasamento científico
      </h3>
      {/* Not a <form>: this panel lives inside the editor's form. */}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-60 flex-1">
          <label htmlFor={inputId} className="mb-1 block text-xs font-medium text-fg-muted">
            Pergunta clínica (opcional — sem ela, a busca usa a evolução)
          </label>
          <Input
            id={inputId}
            value={question}
            maxLength={500}
            placeholder="Ex.: exercício de controle motor reduz lombalgia crônica?"
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              // Enter searches instead of saving the draft.
              if (e.key === 'Enter') {
                e.preventDefault();
                if (canSearch && !loading) void search();
              }
            }}
          />
        </div>
        <Button type="button" variant="outline" size="md" loading={loading} disabled={!canSearch} onClick={() => void search()}>
          <Search aria-hidden="true" />
          Buscar no PubMed
        </Button>
      </div>
      <p className="mt-2 text-xs text-fg-subtle">
        A IA lê a pergunta ou, sem ela, a evolução, com os mesmos cuidados acima, e manda ao PubMed só os termos da busca.
      </p>

      <div aria-live="polite">
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger-700 dark:text-danger-300">
            {error}
          </p>
        )}
        {result && (
          <div className="mt-4 space-y-3">
            <p className="text-xs text-fg-subtle">
              Busca: <code className="rounded bg-surface px-1 py-0.5">{result.query}</code>
            </p>
            {result.summary && <p className="text-sm leading-relaxed text-fg">{result.summary}</p>}
            {result.points.length > 0 && (
              <ul className="space-y-1.5 text-sm text-fg">
                {result.points.map((p, i) => (
                  <li key={i} className="flex gap-2">
                    <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-primary-600" />
                    <span>
                      {p.text}{' '}
                      {p.pmids.map((id) => (
                        <a
                          key={id}
                          href={`#evidence-${id}`}
                          className="ml-0.5 rounded bg-primary-50 px-1 text-xs font-semibold text-primary-800 hover:underline dark:bg-primary-950 dark:text-primary-200"
                          aria-label={`Artigo ${number.get(id)} (PMID ${id})`}
                        >
                          [{number.get(id)}]
                        </a>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {result.articles.length > 0 && (
              <ol aria-label="Artigos encontrados" className="space-y-2 border-t border-line pt-3">
                {result.articles.map((a, i) => (
                  <li key={a.pmid} id={`evidence-${a.pmid}`} className="text-sm">
                    <span className="mr-1 font-semibold text-fg-subtle">[{i + 1}]</span>
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="font-medium text-fg hover:underline">
                      {a.title}
                      <ExternalLink className="ml-1 inline size-3.5 align-[-2px] text-fg-subtle" aria-label="(abre o PubMed em nova aba)" />
                    </a>
                    <span className="block text-xs text-fg-subtle">
                      {[a.authors.join(', '), a.journal, a.year, `PMID ${a.pmid}`].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <p className="text-xs text-fg-subtle">Apoio à decisão clínica: leia os artigos antes de mudar a conduta.</p>
          </div>
        )}
      </div>
    </section>
  );
}
