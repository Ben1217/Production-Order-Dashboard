import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, setAccessToken, setUnauthorizedHandler } from '../src/api/httpClient.js';
import { listOrders } from '../src/api/ordersApi.js';
import { login } from '../src/api/authApi.js';

function jsonResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => body,
  };
}

const UNAUTHORIZED = jsonResponse(401, {
  error: { code: 'TOKEN_EXPIRED', message: 'Your session has expired. Please sign in again.', details: null },
});

describe('httpClient authentication', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn(async () => jsonResponse(200, { orders: [], summary: {}, pagination: {} }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    setAccessToken(null);
    setUnauthorizedHandler(null);
    vi.unstubAllGlobals();
  });

  function sentHeaders() {
    return fetchMock.mock.calls[0][1].headers;
  }

  it('sends the access token as a Bearer Authorization header', async () => {
    setAccessToken('abc.def.ghi');

    await listOrders({});

    expect(sentHeaders().Authorization).toBe('Bearer abc.def.ghi');
  });

  it('sends no Authorization header when signed out', async () => {
    await listOrders({});

    expect(sentHeaders()).not.toHaveProperty('Authorization');
  });

  it('reports a 401 to the unauthorized handler and still rejects the call', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    setAccessToken('expired.token.value');
    fetchMock.mockResolvedValueOnce(UNAUTHORIZED);

    await expect(listOrders({})).rejects.toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized.mock.calls[0][0]).toBeInstanceOf(ApiError);
  });

  it('does not call the unauthorized handler for other errors', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    fetchMock.mockResolvedValueOnce(jsonResponse(409, { error: { code: 'CONFLICT', message: 'No.' } }));

    await expect(listOrders({})).rejects.toBeInstanceOf(ApiError);

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it.each([
    ['the user signed out', null],
    ['the user signed in again', 'new.token.value'],
  ])('ignores a late 401 for the previous token when %s meanwhile', async (_case, currentToken) => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    setAccessToken('old.token.value');
    let respond;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (respond = resolve)));
    const call = listOrders({});

    setAccessToken(currentToken);
    respond(UNAUTHORIZED);

    await expect(call).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('does not report a 401 for a request sent while signed out', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    fetchMock.mockResolvedValueOnce(UNAUTHORIZED);

    await expect(listOrders({})).rejects.toMatchObject({ status: 401 });

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  describe('login', () => {
    it('posts the credentials without a token and returns the session', async () => {
      setAccessToken('stale.token.value');
      const session = { token: 't', token_type: 'Bearer', expires_at: '2026-12-03T18:00:00.000Z', user: { username: 'planner' } };
      fetchMock.mockResolvedValueOnce(jsonResponse(200, session));

      const result = await login({ username: 'planner', password: 'secret-pass' });

      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe('/api/auth/login');
      expect(options.method).toBe('POST');
      expect(JSON.parse(options.body)).toEqual({ username: 'planner', password: 'secret-pass' });
      expect(options.headers).not.toHaveProperty('Authorization');
      expect(result).toEqual(session);
    });

    it('treats a 401 from login as wrong credentials, not as an ended session', async () => {
      const onUnauthorized = vi.fn();
      setUnauthorizedHandler(onUnauthorized);
      fetchMock.mockResolvedValueOnce(
        jsonResponse(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect username or password.' } }),
      );

      await expect(login({ username: 'planner', password: 'wrong' })).rejects.toMatchObject({
        status: 401,
        message: 'Incorrect username or password.',
      });
      expect(onUnauthorized).not.toHaveBeenCalled();
    });
  });
});
