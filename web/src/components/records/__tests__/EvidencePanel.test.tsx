import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EvidencePanel } from '../EvidencePanel';
import { aiService, evidenceService } from '../../../services/ai.service';
import { expectNoAxeViolations } from '../../../test/axe';

const result = {
  query: 'low back pain AND exercise therapy',
  summary: 'Exercício reduz a dor no curto prazo.',
  points: [{ text: 'Controle motor é comparável a outros exercícios.', pmids: ['222'] }],
  articles: [
    { pmid: '111', title: 'Exercise for low back pain', abstract: '', journal: 'J Physiother', year: '2021', authors: ['Silva AB'], url: 'https://pubmed.ncbi.nlm.nih.gov/111/' },
    { pmid: '222', title: 'Motor control exercise', abstract: '', journal: 'Phys Ther', year: '2019', authors: [], url: 'https://pubmed.ncbi.nlm.nih.gov/222/' },
  ],
};

function renderPanel(fields: Record<string, string> = {}, onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <form onSubmit={onSubmit}>
        <EvidencePanel clinicId="c" patientId="pat-1" fields={fields} />
      </form>
    </QueryClientProvider>,
  );
  return onSubmit;
}

beforeEach(() => {
  vi.spyOn(aiService, 'status').mockResolvedValue({ enabled: true });
});

describe('EvidencePanel', () => {
  it('searches with the typed question and numbers the citations', async () => {
    const find = vi.spyOn(evidenceService, 'find').mockResolvedValue(result);
    const outerSubmit = renderPanel({ subjective: 'dor lombar' });

    const input = await screen.findByLabelText(/Pergunta clínica/);
    await userEvent.type(input, 'Controle motor ajuda?{Enter}');

    expect(find).toHaveBeenCalledWith('c', { patientId: 'pat-1', question: 'Controle motor ajuda?', fields: { subjective: 'dor lombar' } });
    // Enter searched; it did not submit the editor's form.
    expect(outerSubmit).not.toHaveBeenCalled();

    const citation = await screen.findByRole('link', { name: 'Artigo 2 (PMID 222)' });
    expect(citation).toHaveAttribute('href', '#evidence-222');
    const list = screen.getByRole('list', { name: 'Artigos encontrados' });
    expect(within(list).getByRole('link', { name: /Motor control exercise/ })).toHaveAttribute('href', 'https://pubmed.ncbi.nlm.nih.gov/222/');
    await expectNoAxeViolations(list);
  });

  it('needs a question or a written note to search', async () => {
    renderPanel({});
    expect(await screen.findByRole('button', { name: 'Buscar no PubMed' })).toBeDisabled();
  });

  it('shows when PubMed is unavailable', async () => {
    vi.spyOn(evidenceService, 'find').mockRejectedValue({ response: { data: { message: 'PubMed respondeu 503. Tente de novo em instantes.' } } });
    renderPanel({ plan: 'cinesioterapia' });
    await userEvent.click(await screen.findByRole('button', { name: 'Buscar no PubMed' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('PubMed respondeu 503');
  });
});
