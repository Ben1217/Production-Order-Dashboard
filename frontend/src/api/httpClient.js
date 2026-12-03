/**
 * The one place the frontend talks to the API. It adds the signed-in user's token to
 * every request and turns every failure into an ApiError with a message safe to show.
 *
 * VITE_API_BASE_URL points at the API, including its /api prefix
 * (e.g. https://orders-api.onrender.com/api). It defaults to /api, which the Vite dev
 * server proxies to the local backend.
 */
const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

const NETWORK_ERROR_MESSAGE =
  'Unable to reach the server. Check your connection and that the API is running, then try again.';

export class ApiError extends Error {
  constructor(message, { status = 500, code = 'API_ERROR', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessToken = null;
let unauthorizedHandler = null;

/** Token sent as `Authorization: Bearer <token>`; null when signed out. */
export function setAccessToken(token) {
  accessToken = token || null;
}

/**
 * Called with the ApiError when a request sent with the current token gets 401 (expired or
 * invalid session). A late 401 for an earlier token is not reported: that session is already
 * over, and reporting it would end the one that replaced it.
 */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

async function readJsonBody(response) {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function buildHeaders({ hasBody, token }) {
  return {
    Accept: 'application/json',
    ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function toApiError(response, payload) {
  const errorBody = payload?.error;
  return new ApiError(
    errorBody?.message ||
      `The server could not complete the request (HTTP ${response.status}). Please try again.`,
    {
      status: response.status,
      code: errorBody?.code || 'HTTP_ERROR',
      details: errorBody?.details ?? null,
    },
  );
}

/**
 * Sends a request to the API and returns the parsed JSON body (or null for 204 No Content).
 *
 * @param {string} path  path below the API base, e.g. `/orders`
 * @param {{ method?: string, json?: unknown, authenticated?: boolean }} [options]
 *   `authenticated: false` sends no token and never reports a 401 as an ended session
 *   (used for sign-in, where 401 means wrong credentials).
 */
export async function request(path, { method = 'GET', json, authenticated = true } = {}) {
  const hasBody = json !== undefined;
  const sentToken = authenticated ? accessToken : null;
  const init = {
    method,
    headers: buildHeaders({ hasBody, token: sentToken }),
    ...(hasBody ? { body: JSON.stringify(json) } : {}),
  };

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, init);
  } catch {
    throw new ApiError(NETWORK_ERROR_MESSAGE, { status: 0, code: 'NETWORK_ERROR' });
  }

  if (response.status === 204) {
    return null;
  }

  const payload = await readJsonBody(response);

  if (!response.ok) {
    const error = toApiError(response, payload);
    if (response.status === 401 && sentToken !== null && sentToken === accessToken) {
      unauthorizedHandler?.(error);
    }
    throw error;
  }

  if (payload === null) {
    throw new ApiError('The server sent an unexpected response. Please try again.', {
      status: response.status,
      code: 'INVALID_RESPONSE',
    });
  }

  return payload;
}
