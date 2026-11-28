import { DevTokenAuth, handleSocketAuthError } from './auth';
import { ApiError, StreetApi } from './api';

describe('DevTokenAuth', () => {
  it('keeps a pasted token only in memory and notifies changes', async () => {
    const auth = new DevTokenAuth();
    const listener = jest.fn();
    auth.onChange(listener);
    auth.setToken('secret-jwt');
    expect(await auth.getToken()).toBe('secret-jwt');
    await auth.signOut();
    expect(await auth.getToken()).toBeNull();
    expect(listener).toHaveBeenNthCalledWith(1, 'secret-jwt');
    expect(listener).toHaveBeenNthCalledWith(2, null);
  });

  it('signs out on HTTP 401 and never logs the token', async () => {
    const auth = new DevTokenAuth();
    auth.setToken('secret-jwt');
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const fetcher: typeof fetch = async () => new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'unauthenticated' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
    const api = new StreetApi('http://localhost:3000', auth, fetcher);
    await expect(api.getMe()).rejects.toBeInstanceOf(ApiError);
    expect(await auth.getToken()).toBeNull();
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('returns to sign-in when the socket reports UNAUTHENTICATED', async () => {
    const auth = new DevTokenAuth();
    auth.setToken('secret-jwt');
    let onSignInScreen = false;
    auth.onChange((token) => { onSignInScreen = token === null; });
    expect(handleSocketAuthError('UNAUTHENTICATED', auth)).toBe(true);
    expect(await auth.getToken()).toBeNull();
    expect(onSignInScreen).toBe(true);
    expect(handleSocketAuthError('transport error', auth)).toBe(false);
  });
});
