import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const account = {
  userId: 'patient-user', email: 'pacient.demo@ophthacloud.ro', role: 'PATIENT',
  patientId: 'patient', uiFontScale: 1.5, highContrast: true,
};

beforeEach(() => { vi.resetModules(); vi.stubEnv('VITE_USE_MOCKS', 'false'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('INT-01 live authentication service', () => {
  it('uses the API when the mock setting is absent', async () => {
    vi.stubEnv('VITE_USE_MOCKS', undefined);
    expect((await import('../../lib/apiClient')).USE_MOCKS).toBe(false);
  });

  it('keeps mock development available through an explicit opt-in', async () => {
    vi.stubEnv('VITE_USE_MOCKS', 'true');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const service = await import('./authService');
    expect(await service.login({ email: account.email, password: 'OphthaDemo!2026#19' })).toMatchObject({ role: 'PATIENT' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('calls login, identity and patient-preference endpoints with bearer authentication', async () => {
    const credentials = { email: account.email, password: 'test-password' };
    const preferences = { uiFontScale: 1.5, highContrast: true };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: 'live-test-token', tokenType: 'Bearer', expiresIn: 900, role: 'PATIENT' })))
      .mockResolvedValueOnce(new Response(JSON.stringify(account)))
      .mockResolvedValueOnce(new Response(JSON.stringify(account)));
    vi.stubGlobal('fetch', fetchMock);
    const service = await import('./authService');
    const client = await import('../../lib/apiClient');
    const login = await service.login(credentials);
    client.setAccessToken(login.accessToken);
    expect(await service.getCurrentUser()).toEqual(account);
    expect(await service.savePreferences(preferences)).toEqual(account);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/auth/login', '/api/me', '/api/me/preferences']);
    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify(credentials));
    expect(fetchMock.mock.calls[0][1].headers.has('Authorization')).toBe(false);
    expect(fetchMock.mock.calls[1][1].headers.get('Authorization')).toBe('Bearer live-test-token');
    expect(fetchMock.mock.calls[2][1].method).toBe('PATCH');
    expect(fetchMock.mock.calls[2][1].body).toBe(JSON.stringify(preferences));
  });

  it('does not replace a live 401 with a valid mock login', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      code: 'UNAUTHORIZED', message: 'Invalid credentials', fieldErrors: {}, requestId: 'test',
    }), { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const service = await import('./authService');
    await expect(service.login({ email: account.email, password: 'OphthaDemo!2026#19' })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports network failure without authenticating through mocks', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    const service = await import('./authService');
    await expect(service.login({ email: account.email, password: 'OphthaDemo!2026#19' })).rejects.toThrow('Failed to fetch');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
