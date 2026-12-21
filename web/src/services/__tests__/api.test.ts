import { afterEach, describe, expect, it } from 'vitest';
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import api from '../api';

describe('a 401 from the API', () => {
  afterEach(() => localStorage.clear());

  /** Refuses the request; `meanwhile` runs between sending it and the answer. */
  const refused = (meanwhile: () => void) =>
    api.get('/clinics', {
      adapter: async (config: InternalAxiosRequestConfig) => {
        meanwhile();
        throw new AxiosError('401', undefined, config, {}, { status: 401, data: {}, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } });
      },
    });

  it('ends the session it belongs to', async () => {
    localStorage.setItem('access_token', 'old');
    await expect(refused(() => {})).rejects.toThrow('401');
    expect(localStorage.getItem('access_token')).toBeNull();
  });

  it('leaves alone the one opened meanwhile, by changing the password', async () => {
    localStorage.setItem('access_token', 'old');
    await expect(refused(() => localStorage.setItem('access_token', 'new'))).rejects.toThrow('401');
    expect(localStorage.getItem('access_token')).toBe('new');
  });
});
