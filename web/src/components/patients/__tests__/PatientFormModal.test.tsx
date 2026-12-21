import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PatientFormModal } from '../PatientFormModal';
import { patientsService } from '../../../services/patients.service';
import type { Patient } from '../../../types';

describe('PatientFormModal', () => {
  it('leaves blank optional fields out of the request', async () => {
    const create = vi.spyOn(patientsService, 'create').mockResolvedValue({ id: 'p1' } as Patient);
    const onSuccess = vi.fn();
    const user = userEvent.setup();
    render(<PatientFormModal open clinicId="c" onClose={() => {}} onSuccess={onSuccess} />);

    await user.type(screen.getByLabelText('Nome'), 'Helena');
    await user.type(screen.getByLabelText('Telefone'), '(11) 98888-7777');
    await user.type(screen.getByLabelText('CPF'), '   ');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(create).toHaveBeenCalledWith('c', { firstName: 'Helena', phone: '(11) 98888-7777' });
    expect(onSuccess).toHaveBeenCalled();
  });

  it('records that the patient refused the AI assistant', async () => {
    const create = vi.spyOn(patientsService, 'create').mockResolvedValue({ id: 'p1' } as Patient);
    const user = userEvent.setup();
    render(<PatientFormModal open clinicId="c" onClose={() => {}} onSuccess={() => {}} />);

    await user.type(screen.getByLabelText('Nome'), 'Helena');
    await user.click(screen.getByRole('checkbox', { name: /Não usar o assistente de IA/ }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(create).toHaveBeenCalledWith('c', { firstName: 'Helena', aiOptOut: true });
  });
});

describe('PatientFormModal (edit)', () => {
  it('sends cleared fields as null so the stored value is removed', async () => {
    const update = vi.spyOn(patientsService, 'update').mockResolvedValue({ id: 'p1' } as Patient);
    const user = userEvent.setup();
    const patient = { id: 'p1', firstName: 'Helena', lastName: 'Lima', phone: '(11) 90000-0000' } as Patient;
    render(<PatientFormModal open clinicId="c" patient={patient} onClose={() => {}} onSuccess={() => {}} />);

    await user.clear(screen.getByLabelText('Telefone'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(update).toHaveBeenCalledWith('c', 'p1', expect.objectContaining({ firstName: 'Helena', lastName: 'Lima', phone: null, email: null }));
  });
});
