import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProfessionalFormModal } from '../ProfessionalFormModal';
import { professionalsService } from '../../../services/professionals.service';
import type { Professional } from '../../../types';

const professional: Professional = {
  id: 'pro-1',
  clinicId: 'clinic-1',
  firstName: 'Paula',
  lastName: 'Lima',
  email: 'paula@example.com',
  specialty: 'Pilates',
  workDays: ['monday'],
  workStartTime: '08:00',
  workEndTime: '12:00',
  maxConcurrentAppointments: 3,
  isActive: true,
};

const renderForm = () =>
  render(
    <ProfessionalFormModal
      open
      onClose={() => {}}
      onSuccess={() => {}}
      onPassword={() => {}}
      clinicId="clinic-1"
      professional={professional}
    />,
  );

describe('ProfessionalFormModal — simultaneous appointments', () => {
  it('shows the current capacity with an explanation', () => {
    renderForm();
    const input = screen.getByLabelText('Atendimentos simultâneos');
    expect(input).toHaveValue(3);
    expect(input).toHaveAccessibleDescription(/mesmo horário/);
  });

  it('sends the capacity as a number', async () => {
    const update = vi.spyOn(professionalsService, 'update').mockResolvedValue(professional);
    renderForm();

    const input = screen.getByLabelText('Atendimentos simultâneos');
    await userEvent.clear(input);
    await userEvent.type(input, '2');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(update).toHaveBeenCalledWith(
      'clinic-1',
      'pro-1',
      expect.objectContaining({ maxConcurrentAppointments: 2 }),
    );
  });

  it('refuses zero before calling the API', async () => {
    const update = vi.spyOn(professionalsService, 'update');
    renderForm();

    const input = screen.getByLabelText('Atendimentos simultâneos');
    await userEvent.clear(input);
    await userEvent.type(input, '0');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Mínimo 1')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(update).not.toHaveBeenCalled();
  });
});
