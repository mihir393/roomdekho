import { AppError } from '../lib/errors.js';

/**
 * Supabase Auth (GoTrue) provider. Passwords live in Supabase's auth.users table; the API
 * calls GoTrue with the service role key and then issues its own session (access token + httpOnly
 * refresh cookie), exactly as with the built-in provider. The browser never talks to Supabase Auth.
 */
async function gotrue(cfg, path, { method = 'GET', body } = {}) {
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1${path}`, {
    method,
    headers: {
      apikey: cfg.supabaseServiceKey,
      Authorization: `Bearer ${cfg.supabaseServiceKey}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { ok: res.ok, status: res.status, data };
}

export const supabaseProvider = {
  name: 'supabase',

  /**
   * Creates the Supabase auth user. Returns its id, which becomes users.id.
   * Called before the users row is inserted; the caller deletes it again if the insert fails.
   */
  async createIdentity(cfg, { email, password, name, role }) {
    const r = await gotrue(cfg, '/admin/users', {
      method: 'POST',
      body: { email, password, email_confirm: true, user_metadata: { name }, app_metadata: { role } },
    });
    if (!r.ok) {
      const msg = String(r.data?.msg || r.data?.message || r.data?.error_description || '');
      if (r.status === 422 && /already|registered|exists/i.test(msg)) {
        throw new AppError(409, 'CONFLICT', 'An account with this email already exists', { email: 'Already registered' });
      }
      if (r.status === 422 && /password/i.test(msg)) {
        throw new AppError(400, 'VALIDATION_ERROR', msg, { password: msg });
      }
      console.error('supabase createUser failed', r.status, msg);
      throw new AppError(502, 'AUTH_PROVIDER_ERROR', 'Could not create the account. Please try again.');
    }
    return { userId: r.data.id };
  },

  async verifyPassword(cfg, _sql, { email, password }) {
    const r = await gotrue(cfg, '/token?grant_type=password', { method: 'POST', body: { email, password } });
    return r.ok && Boolean(r.data?.user?.id);
  },

  async setPassword(cfg, _sql, { userId, password }) {
    const r = await gotrue(cfg, `/admin/users/${userId}`, { method: 'PUT', body: { password } });
    if (!r.ok) {
      const msg = String(r.data?.msg || r.data?.message || 'Could not change the password');
      throw new AppError(r.status === 422 ? 400 : 502, r.status === 422 ? 'VALIDATION_ERROR' : 'AUTH_PROVIDER_ERROR', msg, { newPassword: msg });
    }
  },

  async deleteCredential(cfg, { userId }) {
    await gotrue(cfg, `/admin/users/${userId}`, { method: 'DELETE' }).catch(() => {});
  },
};
