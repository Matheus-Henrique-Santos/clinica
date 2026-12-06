import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({
  default: {
    post: vi.fn(async () => ({
      data: { access_token: 't', user: { id: 'u1' }, timeZone: 'America/Manaus' },
    })),
  },
}));

import { authService } from '../auth.service';
import { clinicTimeZone, setClinicTimeZone } from '../../utils/datetime';

describe('authService.login', () => {
  afterEach(() => setClinicTimeZone(undefined));

  it('puts the screens on the clinic clock before the profile is fetched', async () => {
    expect(clinicTimeZone()).toBe('America/Sao_Paulo');

    await authService.login({ login: 'Matheus', password: '123' });

    expect(clinicTimeZone()).toBe('America/Manaus');
  });
});
