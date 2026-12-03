import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('../src/api/authApi.js', () => ({ login: vi.fn() }));
vi.mock('../src/api/httpClient.js', () => ({
  setAccessToken: vi.fn(),
  setUnauthorizedHandler: vi.fn(),
}));

import * as authApi from '../src/api/authApi.js';
import { setAccessToken, setUnauthorizedHandler } from '../src/api/httpClient.js';
import {
  SESSION_EXPIRED_MESSAGE,
  SESSION_STORAGE_KEY,
  SIGNED_OUT_MESSAGE,
  useAuthStore,
} from '../src/stores/auth.js';

const NOW = new Date('2026-12-03T10:00:00.000Z');
const IN_ONE_HOUR = '2026-12-03T11:00:00.000Z';

function loginResponse(overrides = {}) {
  return {
    token: 'header.payload.signature',
    token_type: 'Bearer',
    expires_at: IN_ONE_HOUR,
    user: { username: 'planner' },
    ...overrides,
  };
}

function storeSession(value) {
  sessionStorage.setItem(SESSION_STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value));
}

function storedSession() {
  const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
  return raw === null ? null : JSON.parse(raw);
}

function apiError(status, message) {
  return Object.assign(new Error(message), { status });
}

describe('auth store', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    setActivePinia(createPinia());
    vi.resetAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts signed out', () => {
    const auth = useAuthStore();

    expect(auth.isAuthenticated).toBe(false);
    expect(auth.username).toBe('');
  });

  describe('login', () => {
    it('signs in, sends the token with later requests, and keeps the session for this tab', async () => {
      vi.mocked(authApi.login).mockResolvedValueOnce(loginResponse());
      const auth = useAuthStore();

      const signedIn = await auth.login({ username: '  planner ', password: 'secret-pass' });

      expect(signedIn).toBe(true);
      expect(authApi.login).toHaveBeenCalledWith({ username: 'planner', password: 'secret-pass' });
      expect(auth.isAuthenticated).toBe(true);
      expect(auth.username).toBe('planner');
      expect(setAccessToken).toHaveBeenLastCalledWith('header.payload.signature');
      expect(storedSession()).toEqual({
        token: 'header.payload.signature',
        username: 'planner',
        expiresAt: IN_ONE_HOUR,
      });
    });

    it('never stores the password', async () => {
      vi.mocked(authApi.login).mockResolvedValueOnce(loginResponse());
      const auth = useAuthStore();

      await auth.login({ username: 'planner', password: 'secret-pass' });

      expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).not.toContain('secret-pass');
    });

    it('shows the server message and stays signed out when sign-in fails', async () => {
      vi.mocked(authApi.login).mockRejectedValueOnce(apiError(401, 'Incorrect username or password.'));
      const auth = useAuthStore();

      const signedIn = await auth.login({ username: 'planner', password: 'wrong' });

      expect(signedIn).toBe(false);
      expect(auth.loginError).toBe('Incorrect username or password.');
      expect(auth.isAuthenticated).toBe(false);
      expect(auth.signingIn).toBe(false);
      expect(storedSession()).toBeNull();
    });

    it('marks sign-in as in progress until the server answers', async () => {
      let finish;
      vi.mocked(authApi.login).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
      const auth = useAuthStore();

      const pending = auth.login({ username: 'planner', password: 'secret-pass' });
      expect(auth.signingIn).toBe(true);

      finish(loginResponse());
      await pending;
      expect(auth.signingIn).toBe(false);
    });

    it('clears an earlier error and notice when a new attempt succeeds', async () => {
      vi.mocked(authApi.login)
        .mockRejectedValueOnce(apiError(401, 'Incorrect username or password.'))
        .mockResolvedValueOnce(loginResponse());
      const auth = useAuthStore();
      await auth.login({ username: 'planner', password: 'wrong' });
      auth.logout();

      await auth.login({ username: 'planner', password: 'secret-pass' });

      expect(auth.loginError).toBeNull();
      expect(auth.sessionNotice).toBeNull();
    });

    it('still signs in for this page when the browser blocks session storage', async () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
      vi.mocked(authApi.login).mockResolvedValueOnce(loginResponse());
      const auth = useAuthStore();

      await expect(auth.login({ username: 'planner', password: 'secret-pass' })).resolves.toBe(true);
      expect(auth.isAuthenticated).toBe(true);
    });
  });

  describe('restoring a session after a page reload', () => {
    it('restores a session that has not expired', () => {
      storeSession({ token: 'saved.token.value', username: 'planner', expiresAt: IN_ONE_HOUR });
      const auth = useAuthStore();

      auth.initialize();

      expect(auth.isAuthenticated).toBe(true);
      expect(auth.username).toBe('planner');
      expect(setAccessToken).toHaveBeenLastCalledWith('saved.token.value');
    });

    it('discards an expired session', () => {
      storeSession({ token: 'saved.token.value', username: 'planner', expiresAt: '2026-12-03T09:59:59.000Z' });
      const auth = useAuthStore();

      auth.initialize();

      expect(auth.isAuthenticated).toBe(false);
      expect(storedSession()).toBeNull();
    });

    it.each([
      ['not JSON', '{oops'],
      ['missing token', { username: 'planner', expiresAt: IN_ONE_HOUR }],
      ['bad expiry', { token: 't', username: 'planner', expiresAt: 'soon' }],
      ['not an object', '"just-a-string"'],
    ])('discards a stored session that is %s', (_label, value) => {
      storeSession(value);
      const auth = useAuthStore();

      auth.initialize();

      expect(auth.isAuthenticated).toBe(false);
      expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    });
  });

  describe('ending a session', () => {
    async function signIn(auth) {
      vi.mocked(authApi.login).mockResolvedValueOnce(loginResponse());
      await auth.login({ username: 'planner', password: 'secret-pass' });
    }

    it('signs out on request and says so', async () => {
      const auth = useAuthStore();
      await signIn(auth);

      auth.logout();

      expect(auth.isAuthenticated).toBe(false);
      expect(auth.sessionNotice).toBe(SIGNED_OUT_MESSAGE);
      expect(setAccessToken).toHaveBeenLastCalledWith(null);
      expect(storedSession()).toBeNull();
    });

    it('signs out with the server message when the API rejects the token', async () => {
      const auth = useAuthStore();
      auth.initialize();
      await signIn(auth);
      const onUnauthorized = vi.mocked(setUnauthorizedHandler).mock.lastCall[0];

      onUnauthorized(apiError(401, 'Your session is not valid. Please sign in again.'));

      expect(auth.isAuthenticated).toBe(false);
      expect(auth.sessionNotice).toBe('Your session is not valid. Please sign in again.');
      expect(storedSession()).toBeNull();
    });

    it('signs out by itself when the token expires', async () => {
      const auth = useAuthStore();
      await signIn(auth);

      vi.advanceTimersByTime(60 * 60 * 1000 - 1);
      expect(auth.isAuthenticated).toBe(true);

      vi.advanceTimersByTime(1);
      expect(auth.isAuthenticated).toBe(false);
      expect(auth.sessionNotice).toBe(SESSION_EXPIRED_MESSAGE);
    });

    it('does not let an old expiry timer end a newer session', async () => {
      const auth = useAuthStore();
      await signIn(auth);
      auth.logout();
      vi.mocked(authApi.login).mockResolvedValueOnce(loginResponse({ expires_at: '2026-12-03T14:00:00.000Z' }));
      await auth.login({ username: 'planner', password: 'secret-pass' });

      vi.advanceTimersByTime(2 * 60 * 60 * 1000);

      expect(auth.isAuthenticated).toBe(true);
    });
  });
});
