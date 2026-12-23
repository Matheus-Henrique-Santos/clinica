import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PatientChat } from '../PatientChat';
import { aiService, patientChatService, type ChatMessage } from '../../../services/ai.service';
import { expectNoAxeViolations } from '../../../test/axe';

const citation = { n: 1, sourceType: 'evolution' as const, sourceId: 'ev-1', date: '2027-03-01', label: 'Evolução de 01/03/2027' };
const msg = (id: string, role: 'user' | 'assistant', content: string, citations = [] as ChatMessage['citations']): ChatMessage => ({
  id,
  role,
  content,
  citations,
  createdAt: '2027-03-02T10:00:00Z',
});

function renderChat(onOpenSource = vi.fn(), aiOptOut = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PatientChat clinicId="c" patientId="pat-1" onOpenSource={onOpenSource} aiOptOut={aiOptOut} />
    </QueryClientProvider>,
  );
  return onOpenSource;
}

describe('PatientChat', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(aiService, 'status').mockResolvedValue({ enabled: true });
  });

  it('says up front that the patient refused AI, without loading or sending anything', async () => {
    const history = vi.spyOn(patientChatService, 'history');
    const status = vi.mocked(aiService.status);
    renderChat(vi.fn(), true);

    expect(await screen.findByText(/pediu para não usar inteligência artificial/)).toBeInTheDocument();
    expect(screen.getByText(/edite a ficha do paciente/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Pergunta sobre o paciente')).not.toBeInTheDocument();
    expect(history).not.toHaveBeenCalled();
    expect(status).not.toHaveBeenCalled();
    await expectNoAxeViolations(document.body);
  });

  it('does not send the owner to Settings when the installation has no AI provider', async () => {
    vi.mocked(aiService.status).mockResolvedValue({ enabled: false, installed: false, clinicConsent: true });
    renderChat();
    expect(await screen.findByText(/não está configurado nesta instalação/)).toBeInTheDocument();
    expect(screen.queryByText(/em Configurações/)).not.toBeInTheDocument();
  });

  it('says so when it cannot tell whether the assistant is available', async () => {
    vi.mocked(aiService.status).mockRejectedValue(new Error('offline'));
    const history = vi.spyOn(patientChatService, 'history');
    renderChat();
    expect(await screen.findByText(/Não foi possível verificar/)).toBeInTheDocument();
    expect(screen.queryByText(/Pergunte sobre/)).not.toBeInTheDocument();
    expect(history).not.toHaveBeenCalled();
  });

  it('says the assistant is off in the clinic and where it is turned on', async () => {
    vi.mocked(aiService.status).mockResolvedValue({ enabled: false });
    const history = vi.spyOn(patientChatService, 'history');
    renderChat();

    expect(await screen.findByText(/desligado nesta clínica/)).toBeInTheDocument();
    expect(screen.getByText(/em Configurações/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Pergunta sobre o paciente')).not.toBeInTheDocument();
    expect(history).not.toHaveBeenCalled();
  });

  it('asks a question and links the answer to its sources', async () => {
    vi.spyOn(patientChatService, 'history').mockResolvedValue({ notice: 'Apoio à decisão baseado só no prontuário.', messages: [] });
    const ask = vi.spyOn(patientChatService, 'ask').mockResolvedValue({
      notice: '',
      asked: msg('m1', 'user', 'Como está a dor?'),
      replied: msg('m2', 'assistant', 'A dor caiu para 4/10 [1].', [citation]),
    });
    const onOpenSource = renderChat();

    await userEvent.type(await screen.findByLabelText('Pergunta sobre o paciente'), 'Como está a dor?{Enter}');
    expect(ask).toHaveBeenCalledWith('c', 'pat-1', 'Como está a dor?');

    expect(await screen.findByText(/A dor caiu para 4\/10/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Fonte 1: Evolução de 01/03/2027' }));
    expect(onOpenSource).toHaveBeenCalledWith(citation);

    const sources = screen.getByRole('list', { name: 'Fontes' });
    expect(within(sources).getByRole('button', { name: '1. Evolução de 01/03/2027' })).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it('says when part of a long record was left out of the answer', async () => {
    vi.spyOn(patientChatService, 'history').mockResolvedValue({ notice: 'n', messages: [] });
    vi.spyOn(patientChatService, 'ask').mockResolvedValue({
      notice: '',
      asked: msg('m1', 'user', 'Como está a dor?'),
      replied: msg('m2', 'assistant', 'A dor caiu [1].', [citation]),
      contextNotice: 'Prontuário longo: 3 trechos menos relevantes ficaram de fora por tamanho.',
    });
    renderChat();
    await userEvent.type(await screen.findByLabelText('Pergunta sobre o paciente'), 'Como está a dor?{Enter}');
    expect(await screen.findByText(/3 trechos menos relevantes ficaram de fora/)).toBeInTheDocument();
    await expectNoAxeViolations(document.body);
  });

  it('shows the persisted thread', async () => {
    vi.spyOn(patientChatService, 'history').mockResolvedValue({
      notice: 'n',
      messages: [msg('m1', 'user', 'Faltou quantas vezes?'), msg('m2', 'assistant', 'Duas faltas [1].', [{ ...citation, sourceType: 'schedule', label: 'Agenda de 04/12/2026' }])],
    });
    renderChat();
    expect(await screen.findByText('Faltou quantas vezes?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fonte 1: Agenda de 04/12/2026' })).toBeInTheDocument();
  });

  it('keeps the question when the answer fails', async () => {
    vi.spyOn(patientChatService, 'history').mockResolvedValue({ notice: 'n', messages: [] });
    vi.spyOn(patientChatService, 'ask').mockRejectedValue({ response: { data: { message: 'Limite diário de uso da IA atingido' } } });
    renderChat();
    const input = await screen.findByLabelText('Pergunta sobre o paciente');
    await userEvent.type(input, 'E a dor?{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Limite diário');
    expect(input).toHaveValue('E a dor?');
  });

  it('explains when the professional does not care for the patient', async () => {
    vi.spyOn(patientChatService, 'history').mockRejectedValue({
      response: { data: { message: 'O assistente do paciente é para os profissionais que o atendem' } },
    });
    renderChat();
    expect(await screen.findByText(/profissionais que o atendem/)).toBeInTheDocument();
  });
});
