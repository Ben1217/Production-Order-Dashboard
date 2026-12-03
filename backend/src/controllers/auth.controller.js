import { loginSchema } from '../validation/auth.schemas.js';

export function createAuthController(authService) {
  async function login(req, res) {
    const credentials = loginSchema.parse(req.body);
    const session = await authService.login(credentials);
    // A token must never be stored by a browser or proxy cache.
    res.set('Cache-Control', 'no-store');
    res.status(200).json(session);
  }

  return { login };
}
