import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import api, { reloadUser } from '../api';
import { useAuthStore } from '../../store/authStore';
import type { User } from '../../types';

const getProfile = vi.fn();
vi.mock('../auth.service', () => ({ authService: { getProfile: () => getProfile() } }));

const member = { id: 'u-1', clinicId: 'clinic-a', role: 'professional' } as unknown as User;

/** A request the API refuses with this status and body. */
const refused = (status: number, data: unknown) =>
  api.get('/clinics/clinic-a/patients', {
    adapter: async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError(String(status), undefined, config, {}, { status, data, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } });
    },
  });

describe('a 403 because the account has no clinic any more', () => {
  beforeEach(() => {
    localStorage.setItem('access_token', 'token');
    useAuthStore.getState().setUser(member);
    getProfile.mockReset();
  });
  afterEach(() => localStorage.clear());

  it('reloads the user once, so the app leaves for the screen that says why', async () => {
    getProfile.mockResolvedValue({ ...member, clinicId: null, role: 'patient' });

    await Promise.allSettled([refused(403, { code: 'no_clinic' }), refused(403, { code: 'no_clinic' })]);

    await vi.waitFor(() => expect(useAuthStore.getState().user?.clinicId).toBeNull());
    expect(getProfile).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('access_token')).toBe('token');
  });

  it('leaves the user alone for any other 403', async () => {
    await expect(refused(403, { message: 'Seu perfil não pode executar esta ação' })).rejects.toThrow('403');

    expect(getProfile).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toEqual(member);
  });

  it('brings nobody back after signing out meanwhile', async () => {
    let answer!: (user: User) => void;
    getProfile.mockReturnValue(new Promise<User>((resolve) => (answer = resolve)));

    await refused(403, { code: 'no_clinic' }).catch(() => {});
    await vi.waitFor(() => expect(getProfile).toHaveBeenCalledTimes(1));
    useAuthStore.getState().logout();
    answer({ ...member, clinicId: null } as unknown as User);
    await reloadUser();

    expect(useAuthStore.getState().user).toBeNull();
    expect(getProfile).toHaveBeenCalledTimes(1);
  });

  it('keeps who signed in meanwhile, in this tab or another', async () => {
    let answer!: (user: User) => void;
    getProfile.mockReturnValue(new Promise<User>((resolve) => (answer = resolve)));
    const other = { id: 'u-2', clinicId: 'clinic-b', role: 'clinic_owner' } as unknown as User;

    await refused(403, { code: 'no_clinic' }).catch(() => {});
    await vi.waitFor(() => expect(getProfile).toHaveBeenCalledTimes(1));
    localStorage.setItem('access_token', 'other-token');
    useAuthStore.getState().setUser(other);
    answer({ ...member, clinicId: null } as unknown as User);
    await reloadUser();

    expect(useAuthStore.getState().user).toEqual(other);
  });

  it('does not reload without a session', async () => {
    localStorage.clear();
    await refused(403, { code: 'no_clinic' }).catch(() => {});

    expect(getProfile).not.toHaveBeenCalled();
  });
});
