import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AiAssistPanel } from '../AiAssistPanel';
import { aiService } from '../../../services/ai.service';

function renderPanel(fields: Record<string, string>, onApply = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AiAssistPanel clinicId="c" patientId="pat-1" fields={fields} onApply={onApply} />
    </QueryClientProvider>,
  );
  return onApply;
}

beforeEach(() => {
  vi.spyOn(aiService, 'status').mockResolvedValue({ enabled: true });
});

describe('AiAssistPanel', () => {
  it('shows a correction as a diff and applies only what is accepted', async () => {
    const assist = vi.spyOn(aiService, 'assist').mockResolvedValue({
      action: 'correct',
      model: 'm',
      fields: { subjective: 'Paciente relata dor 4/10.', plan: 'Manter exercícios.' },
    });
    const onApply = renderPanel({ subjective: 'paciente relata dor 4/10', plan: 'manter exercicios', objective: '' });

    await userEvent.click(await screen.findByRole('button', { name: 'Corrigir texto' }));
    expect(assist).toHaveBeenCalledWith('c', {
      action: 'correct',
      patientId: 'pat-1',
      fields: { subjective: 'paciente relata dor 4/10', plan: 'manter exercicios' },
    });

    const subjective = (await screen.findByText('S · Subjetivo')).closest('div.rounded-control') as HTMLElement;
    expect(subjective.querySelector('del')).toHaveTextContent('removido: paciente');
    expect(subjective.querySelector('ins')).toHaveTextContent('incluído: Paciente');

    await userEvent.click(within(subjective).getByRole('button', { name: 'Aplicar' }));
    expect(onApply).toHaveBeenCalledWith({ subjective: 'Paciente relata dor 4/10.' });
    // The plan proposal is still waiting for a decision.
    expect(screen.getByText('P · Plano')).toBeInTheDocument();
    expect(screen.queryByText('S · Subjetivo')).not.toBeInTheDocument();
  });

  it('blocks applying over a field edited after the request and flags changed numbers', async () => {
    vi.spyOn(aiService, 'assist').mockResolvedValue({
      action: 'correct',
      model: 'm',
      fields: { subjective: 'Dor 5/10.', plan: 'Ponte 3x15.' },
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onApply = vi.fn();
    const view = (fields: Record<string, string>) => (
      <QueryClientProvider client={client}>
        <AiAssistPanel clinicId="c" patientId="pat-1" fields={fields} onApply={onApply} />
      </QueryClientProvider>
    );
    const { rerender } = render(view({ subjective: 'dor 4/10', plan: 'ponte 3x15' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Corrigir texto' }));
    await screen.findByText('S · Subjetivo');

    expect(screen.getByText(/Números diferentes do original/)).toBeInTheDocument();

    rerender(view({ subjective: 'dor 4/10', plan: 'ponte 3x15, editado' }));
    const plan = screen.getByText('P · Plano').closest('div.rounded-control') as HTMLElement;
    expect(within(plan).getByRole('button', { name: 'Aplicar' })).toBeDisabled();
    expect(within(plan).getByText(/editou este campo/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Aplicar todas' }));
    expect(onApply).toHaveBeenCalledWith({ subjective: 'Dor 5/10.' });
  });

  it('sends the whole text when organising into SOAP', async () => {
    const assist = vi.spyOn(aiService, 'assist').mockResolvedValue({ action: 'soap', model: 'm', fields: { subjective: 'x' } });
    renderPanel({ subjective: 'dor menor', plan: 'alongamento' });
    await userEvent.click(await screen.findByRole('button', { name: 'Organizar em SOAP' }));
    expect(assist).toHaveBeenCalledWith('c', { action: 'soap', patientId: 'pat-1', text: 'dor menor\nalongamento' });
  });

  it('lists suggestions without touching the text', async () => {
    vi.spyOn(aiService, 'assist').mockResolvedValue({ action: 'suggest', model: 'm', suggestions: ['Registre a EVA.'] });
    const onApply = renderPanel({ subjective: 'dor' });
    await userEvent.click(await screen.findByRole('button', { name: 'Sugerir melhorias' }));
    expect(await screen.findByText('Registre a EVA.')).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('explains a refusal and stays out of the way when disabled or empty', async () => {
    vi.spyOn(aiService, 'assist').mockRejectedValue({ response: { data: { message: 'Limite diário de uso da IA atingido' } } });
    renderPanel({ subjective: 'dor' });
    await userEvent.click(await screen.findByRole('button', { name: 'Corrigir texto' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Limite diário');
  });

  it('disables the actions while the note is empty', async () => {
    renderPanel({ subjective: '  ' });
    expect(await screen.findByRole('button', { name: 'Corrigir texto' })).toBeDisabled();
  });

  it('is hidden when no AI provider is configured', async () => {
    vi.spyOn(aiService, 'status').mockResolvedValue({ enabled: false });
    renderPanel({ subjective: 'dor' });
    await vi.waitFor(() => expect(aiService.status).toHaveBeenCalled());
    expect(screen.queryByText('Assistente de redação')).not.toBeInTheDocument();
  });
});
