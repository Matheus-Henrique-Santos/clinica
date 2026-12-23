import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RecordEditorModal } from '../RecordEditorModal';
import { aiService } from '../../../services/ai.service';
import { expectNoAxeViolations } from '../../../test/axe';

function renderEditor(aiOptOut?: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RecordEditorModal
        open
        onClose={() => {}}
        variant="evolution"
        title="Nova evolução"
        onSave={vi.fn().mockResolvedValue(undefined)}
        assistant={{ clinicId: 'c', patientId: 'pat-1', aiOptOut }}
      />
    </QueryClientProvider>,
  );
}

describe('RecordEditorModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(aiService, 'status').mockResolvedValue({ enabled: true });
  });

  it('offers the writing assistant and the evidence search to a patient who did not refuse AI', async () => {
    renderEditor(false);
    expect(await screen.findByRole('heading', { name: 'Assistente de redação' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Embasamento científico' })).toBeInTheDocument();
    expect(screen.queryByText(/pediu para não usar inteligência artificial/)).not.toBeInTheDocument();
  });

  it('leaves both out, and says why, for a patient who refused AI', async () => {
    renderEditor(true);
    expect(await screen.findByText(/pediu para não usar inteligência artificial/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Assistente de redação' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Embasamento científico' })).not.toBeInTheDocument();
    expect(aiService.status).not.toHaveBeenCalled();
    await expectNoAxeViolations(document.body);
  });
});
