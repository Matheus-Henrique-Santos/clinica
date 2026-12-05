import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClinicalRecordCard, type ClinicalRecordCardProps } from '../ClinicalRecordCard';
import { expectNoAxeViolations } from '../../../test/axe';

const draft: ClinicalRecordCardProps['record'] = {
  status: 'draft',
  integrity: 'unsigned',
  authorUserId: 'ana',
  signedAt: null,
  painLevel: 6,
  addenda: [],
};

const signed: ClinicalRecordCardProps['record'] = {
  ...draft,
  status: 'signed',
  integrity: 'verified',
  signedAt: '2027-04-06T12:00:00.000Z',
  addenda: [
    {
      id: 'ad-1',
      authorUserId: 'bruno',
      authorName: 'Bruno Fisio',
      text: 'Ligou relatando melhora.',
      createdAt: '2027-04-07T12:00:00.000Z',
    },
  ],
};

const complete = [
  { label: 'Subjetivo', text: 'Dor lombar', required: true },
  { label: 'Plano', text: 'Mobilização', required: true },
];

function renderCard(props: Partial<ClinicalRecordCardProps> = {}) {
  const handlers = {
    onEdit: vi.fn(),
    onSign: vi.fn().mockResolvedValue(undefined),
    onDiscard: vi.fn().mockResolvedValue(undefined),
    onAddAddendum: vi.fn().mockResolvedValue(undefined),
  };
  render(
    <ClinicalRecordCard
      heading="Sessão de 06/04/2027"
      record={draft}
      sections={complete}
      currentUserId="ana"
      canAddAddendum
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe('ClinicalRecordCard', () => {
  it('gives the author edit, sign and discard on a draft', async () => {
    const { onEdit } = renderCard();

    expect(screen.getByText('Rascunho')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Dor 6 de 10' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /editar/i }));
    expect(onEdit).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /adicionar adendo/i })).not.toBeInTheDocument();
    await expectNoAxeViolations();
  });

  it('shows no actions on someone else’s draft', () => {
    renderCard({ currentUserId: 'bruno' });
    expect(screen.queryByRole('button', { name: /assinar/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /descartar/i })).not.toBeInTheDocument();
  });

  it('warns that signing is final before signing', async () => {
    const { onSign } = renderCard();

    await userEvent.click(screen.getByRole('button', { name: /^assinar$/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Assinar registro' });
    expect(within(dialog).getByText(/não pode ser editado nem excluído/i)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Assinar' }));
    expect(onSign).toHaveBeenCalledTimes(1);
  });

  it('lists blank required sections and blocks the signature', async () => {
    renderCard({ sections: [...complete, { label: 'Objetivo', text: '  ', required: true }] });

    expect(screen.getByText('Pendente')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^assinar$/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Objetivo')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Assinar' })).toBeDisabled();
  });

  it('keeps the dialog open and shows the API refusal inside it', async () => {
    renderCard({
      onSign: vi.fn().mockRejectedValue({ response: { data: { message: 'Registro assinado não pode ser alterado' } } }),
    });

    await userEvent.click(screen.getByRole('button', { name: /^assinar$/i }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Assinar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Registro assinado não pode ser alterado');
  });

  it('freezes a signed record and takes an addendum instead', async () => {
    const { onAddAddendum } = renderCard({ record: signed, currentUserId: 'bruno' });

    expect(screen.getByText('Assinado')).toBeInTheDocument();
    expect(screen.getByText('Ligou relatando melhora.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /editar/i })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /adicionar adendo/i }));
    await userEvent.click(screen.getByRole('button', { name: /salvar adendo/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Escreva o adendo');
    expect(onAddAddendum).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Adendo'), 'Retorno em 15 dias.');
    await userEvent.click(screen.getByRole('button', { name: /salvar adendo/i }));
    expect(onAddAddendum).toHaveBeenCalledWith('Retorno em 15 dias.');
  });

  it('flags content that no longer matches its signature', () => {
    renderCard({ record: { ...signed, integrity: 'mismatch' } });
    expect(screen.getByText('Conteúdo alterado após a assinatura')).toBeInTheDocument();
  });

  it('shows legacy records as read-only history open to addenda', () => {
    renderCard({ record: { ...draft, legacy: true, integrity: 'legacy' } });
    expect(screen.getByText('Registro anterior')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /editar/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /adicionar adendo/i })).toBeInTheDocument();
  });
});
