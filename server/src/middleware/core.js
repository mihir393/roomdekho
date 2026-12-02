import { loadConfig } from '../lib/config.js';
import { getSql } from '../lib/db.js';
import { verifyAccessToken } from '../lib/tokens.js';
import { AppError, unauthorized, forbidden } from '../lib/errors.js';

const processEnv = () => (typeof process !== 'undefined' ? process.env : {});

/** Puts config and a database client on the context. Closes per-request clients on Workers. */
export async function context(c, next) {
  const cfg = loadConfig(c.env && Object.keys(c.env).length ? { ...processEnv(), ...c.env } : processEnv());
  c.set('cfg', cfg);
  const { sql, close } = getSql(cfg);
  c.set('sql', sql);
  try {
    await next();
  } finally {
    if (close) {
      const done = sql.end({ timeout: 5 }).catch(() => {});
      if (c.executionCtx?.waitUntil) c.executionCtx.waitUntil(done); else await done;
    }
  }
}

function bearer(c) {
  const h = c.req.header('authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

async function loadUser(c, token) {
  let payload;
  try { payload = await verifyAccessToken(c.get('cfg'), token); } catch {
    throw new AppError(401, 'TOKEN_INVALID', 'Your session has expired. Please log in again.');
  }
  const sql = c.get('sql');
  const [user] = await sql`select * from users where id = ${payload.sub}`;
  if (!user) throw unauthorized('Your session has expired. Please log in again.');
  if (user.status !== 'active') throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended.');
  return user;
}

/** Requires a valid access token for an active user. Status is checked on every request. */
export async function requireAuth(c, next) {
  const token = bearer(c);
  if (!token) throw unauthorized();
  c.set('user', await loadUser(c, token));
  await next();
}

/** Attaches the user when a valid token is present, otherwise continues anonymously. */
export async function optionalAuth(c, next) {
  const token = bearer(c);
  if (token) {
    try { c.set('user', await loadUser(c, token)); } catch { /* anonymous */ }
  }
  await next();
}

export const requireRole = (...roles) => async (c, next) => {
  const user = c.get('user');
  if (!user || !roles.includes(user.role)) throw forbidden();
  await next();
};

export async function loadOwnerProfile(c, next) {
  const sql = c.get('sql');
  const [profile] = await sql`select * from owner_profiles where user_id = ${c.get('user').id}`;
  if (!profile) throw forbidden('Owner profile not found');
  c.set('ownerProfile', profile);
  await next();
}

/** Owners must be approved by an admin before creating, editing or publishing listings. */
export async function requireApprovedOwner(c, next) {
  if (c.get('ownerProfile')?.verification_status !== 'approved') {
    throw new AppError(403, 'OWNER_NOT_APPROVED', 'Your account is awaiting admin approval. You can add properties once approved.');
  }
  await next();
}
