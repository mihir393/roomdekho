import { Hono } from 'hono';
import { z } from 'zod';
import { body } from '../lib/validate.js';
import { text, email, password, phone } from '../lib/schemas.js';
import { AppError, unauthorized } from '../lib/errors.js';
import { limits } from '../lib/rateLimit.js';
import { logActivity } from '../lib/activity.js';
import { verifyLocalRefresh, getRefreshCookie, clearRefreshCookie } from '../lib/tokens.js';
import { requireAuth } from '../middleware/core.js';
import { createAccount, authenticate, getProvider } from '../auth/index.js';
import { issueSession, publicUser } from '../services/session.js';

const r = new Hono();

const seekerSchema = z.object({
  name: text(80, 2), email, phone: phone.optional().or(z.literal('').transform(() => undefined)), password,
});
const ownerSchema = z.object({ name: text(80, 2), email, phone, whatsappNumber: phone, password });
export const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password').max(128) });

r.post('/register', async (c) => {
  await limits.register(c);
  const b = await body(c, seekerSchema);
  const user = await createAccount(c.get('cfg'), c.get('sql'), { ...b, role: 'seeker' });
  return c.json(await issueSession(c, user), 201);
});

r.post('/register-owner', async (c) => {
  await limits.register(c);
  const b = await body(c, ownerSchema);
  const sql = c.get('sql');
  const user = await createAccount(c.get('cfg'), sql, { ...b, role: 'owner' });
  await logActivity(sql, user.id, 'owner.registered', 'User', user.id);
  return c.json(await issueSession(c, user), 201);
});

r.post('/login', async (c) => {
  const b = await body(c, loginSchema);
  await limits.login(c, b.email);
  const user = await authenticate(c.get('cfg'), c.get('sql'), b.email, b.password);
  if (user.role === 'admin') throw new AppError(403, 'USE_ADMIN_LOGIN', 'Admins must sign in through the admin panel');
  return c.json(await issueSession(c, user));
});

r.post('/refresh', async (c) => {
  const cfg = c.get('cfg');
  const sql = c.get('sql');
  const token = getRefreshCookie(c);
  if (!token) throw unauthorized('No active session');
  let payload;
  try { payload = await verifyLocalRefresh(cfg, token); } catch { clearRefreshCookie(c, cfg); throw unauthorized('Session expired'); }
  const [user] = await sql`select * from users where id = ${payload.sub}`;
  if (!user || user.token_version !== payload.tv) { clearRefreshCookie(c, cfg); throw unauthorized('Session expired'); }
  if (user.status !== 'active') { clearRefreshCookie(c, cfg); throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended.'); }
  return c.json(await issueSession(c, user));
});

r.post('/logout', async (c) => {
  const cfg = c.get('cfg');
  const token = getRefreshCookie(c);
  if (token) {
    try {
      const p = await verifyLocalRefresh(cfg, token);
      await c.get('sql')`update users set token_version = token_version + 1 where id = ${p.sub} and token_version = ${p.tv}`;
    } catch { /* already invalid */ }
  }
  clearRefreshCookie(c, cfg);
  return c.json({ ok: true });
});

r.get('/me', requireAuth, async (c) => c.json({ user: await publicUser(c.get('sql'), c.get('user')) }));

r.patch('/me', requireAuth, async (c) => {
  const b = await body(c, z.object({ name: text(80, 2).optional(), phone: phone.optional() }));
  const sql = c.get('sql');
  const me = c.get('user');
  const [user] = await sql`update users set name = ${b.name ?? me.name}, phone = ${b.phone ?? me.phone} where id = ${me.id} returning *`;
  return c.json({ user: await publicUser(sql, user) });
});

r.post('/change-password', requireAuth, async (c) => {
  const b = await body(c, z.object({ currentPassword: z.string().min(1).max(128), newPassword: password }));
  const cfg = c.get('cfg');
  const sql = c.get('sql');
  const me = c.get('user');
  const provider = getProvider(cfg);
  if (!(await provider.verifyPassword(cfg, sql, { userId: me.id, email: me.email, password: b.currentPassword }))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Current password is incorrect', { currentPassword: 'Incorrect password' });
  }
  await provider.setPassword(cfg, sql, { userId: me.id, password: b.newPassword });
  // Signs out other sessions.
  const [user] = await sql`update users set token_version = token_version + 1 where id = ${me.id} returning *`;
  return c.json(await issueSession(c, user));
});

export default r;
