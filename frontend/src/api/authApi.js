import { request } from './httpClient.js';

/**
 * Signs in with POST /api/auth/login. Sent without a token: a 401 here means wrong
 * credentials, not an ended session.
 *
 * @param {{ username: string, password: string }} credentials
 * @returns {Promise<{ token: string, token_type: 'Bearer', expires_at: string, user: { username: string } }>}
 */
export async function login({ username, password }) {
  return request('/auth/login', {
    method: 'POST',
    json: { username, password },
    authenticated: false,
  });
}
