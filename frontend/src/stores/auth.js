import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import * as authApi from '../api/authApi.js';
import { setAccessToken, setUnauthorizedHandler } from '../api/httpClient.js';

/**
 * The signed-in session: the API token, who it belongs to, and when it expires.
 *
 * The session is kept in sessionStorage so a page reload does not sign the user out,
 * while closing the tab does. The password is never stored. The token is readable by
 * scripts on this origin, so it relies on the app not rendering untrusted HTML (Vue
 * escapes all interpolated text); see the README's security notes.
 */
export const SESSION_STORAGE_KEY = 'production-orders.session';
export const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please sign in again.';
export const SIGNED_OUT_MESSAGE = 'You have signed out.';

const LOGIN_FAILED_MESSAGE = 'Sign-in failed. Please try again.';
/** setTimeout fires at once for delays above 2^31 - 1 ms, so longer waits are split. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

/** @typedef {{ token: string, username: string, expiresAt: string }} Session */

/** @returns {Session | null} the session if `value` is a well-formed one, else null. */
function toSession(value) {
  if (!value || typeof value !== 'object') return null;
  const { token, username, expiresAt } = value;
  const isValid =
    typeof token === 'string' &&
    token.length > 0 &&
    typeof username === 'string' &&
    typeof expiresAt === 'string' &&
    !Number.isNaN(Date.parse(expiresAt));
  return isValid ? { token, username, expiresAt } : null;
}

function isExpired(session) {
  return Date.parse(session.expiresAt) <= Date.now();
}

// Storage can be unavailable (privacy modes, blocked cookies). The session then lasts
// only until the page is reloaded, which is a safe way to degrade.
function readStoredSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    return raw === null ? null : toSession(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeStoredSession(session) {
  try {
    if (session) {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // See readStoredSession.
  }
}

export const useAuthStore = defineStore('auth', () => {
  /** @type {import('vue').Ref<Session | null>} */
  const session = ref(null);
  const signingIn = ref(false);
  /** Why the last sign-in attempt failed; shown on the sign-in form. */
  const loginError = ref(null);
  /** Why the user is looking at the sign-in form (signed out, session expired). */
  const sessionNotice = ref(null);

  const isAuthenticated = computed(() => session.value !== null);
  const username = computed(() => session.value?.username ?? '');

  let expiryTimer = null;

  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    expiryTimer = null;
    if (!session.value) return;

    const delay = Date.parse(session.value.expiresAt) - Date.now();
    expiryTimer = setTimeout(() => {
      expiryTimer = null;
      if (session.value && isExpired(session.value)) {
        endSession(SESSION_EXPIRED_MESSAGE);
      } else {
        scheduleExpiry();
      }
    }, Math.min(Math.max(delay, 0), MAX_TIMER_DELAY_MS));
  }

  function setSession(next) {
    session.value = next;
    setAccessToken(next?.token ?? null);
    writeStoredSession(next);
    scheduleExpiry();
  }

  /** Signs the user out, telling them why on the sign-in form. */
  function endSession(message) {
    setSession(null);
    sessionNotice.value = message;
  }

  /**
   * @param {{ username: string, password: string }} credentials
   * @returns {Promise<boolean>} whether sign-in succeeded
   */
  async function login({ username: name, password }) {
    signingIn.value = true;
    loginError.value = null;
    try {
      const result = await authApi.login({ username: name.trim(), password });
      const next = toSession({
        token: result?.token,
        username: result?.user?.username,
        expiresAt: result?.expires_at,
      });
      if (!next) {
        loginError.value = LOGIN_FAILED_MESSAGE;
        return false;
      }
      sessionNotice.value = null;
      setSession(next);
      return true;
    } catch (err) {
      loginError.value = err?.message || LOGIN_FAILED_MESSAGE;
      return false;
    } finally {
      signingIn.value = false;
    }
  }

  function logout() {
    loginError.value = null;
    endSession(SIGNED_OUT_MESSAGE);
  }

  /**
   * Call once at start-up: restores a session saved by this tab and signs the user out
   * whenever the API rejects their token (expired, revoked, or signed with an old secret).
   */
  function initialize() {
    setUnauthorizedHandler((error) => endSession(error?.message || SESSION_EXPIRED_MESSAGE));

    const stored = readStoredSession();
    if (stored && !isExpired(stored)) {
      setSession(stored);
    } else {
      writeStoredSession(null);
    }
  }

  return {
    session,
    signingIn,
    loginError,
    sessionNotice,
    isAuthenticated,
    username,
    initialize,
    login,
    logout,
  };
});
