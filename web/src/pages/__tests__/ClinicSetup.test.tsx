import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClinicSetupPage } from '../ClinicSetup';
import api from '../../services/api';

it('creates the clinic with only the name, as the screen promises', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { id: 'c-1' } });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ClinicSetupPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  await userEvent.type(screen.getByLabelText(/Nome da clínica/), 'Clínica Central');
  await userEvent.click(screen.getByRole('button', { name: /Criar/ }));

  // An empty e-mail is refused by the API, so blank fields must stay out of the body.
  await vi.waitFor(() => expect(post).toHaveBeenCalledWith('/clinics', { name: 'Clínica Central' }));
});
