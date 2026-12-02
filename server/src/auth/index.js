import { localProvider } from './local.js';
import { supabaseProvider } from './supabase.js';
import { AppError } from '../lib/errors.js';

export const getProvider = (cfg) => (cfg.authProvider === 'supabase' ? supabaseProvider : localProvider);

/**
 * Creates a user (and owner profile when given) with a password, using the configured provider.
 * Returns the users row.
 */
export async function createAccount(cfg, sql, { name, email, phone, password, role, whatsappNumber }) {
  const provider = getProvider(cfg);
  const [existing] = await sql`select 1 from users where email = ${email}`;
  if (existing) throw new AppError(409, 'CONFLICT', 'An account with this email already exists', { email: 'Already registered' });

  let id;
  if (provider.createIdentity) ({ userId: id } = await provider.createIdentity(cfg, { email, password, name, role }));
  try {
    return await sql.begin(async (tx) => {
      const [user] = id
        ? await tx`insert into users (id, name, email, phone, role, last_login_at) values (${id}, ${name}, ${email}, ${phone}, ${role}, now()) returning *`
        : await tx`insert into users (name, email, phone, role, last_login_at) values (${name}, ${email}, ${phone}, ${role}, now()) returning *`;
      if (provider.createCredential) await provider.createCredential(cfg, tx, { userId: user.id, password });
      if (whatsappNumber) await tx`insert into owner_profiles (user_id, whatsapp_number) values (${user.id}, ${whatsappNumber})`;
      return user;
    });
  } catch (err) {
    if (id) await provider.deleteCredential(cfg, { userId: id });
    if (err.code === '23505') throw new AppError(409, 'CONFLICT', 'An account with this email already exists', { email: 'Already registered' });
    throw err;
  }
}

/** Shared credential check for the main and admin logins. */
export async function authenticate(cfg, sql, email, password) {
  const [user] = await sql`select * from users where email = ${email}`;
  const ok = await getProvider(cfg).verifyPassword(cfg, sql, { userId: user?.id ?? null, email, password });
  if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  if (user.status !== 'active') throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended. Contact support.');
  const [updated] = await sql`update users set last_login_at = now() where id = ${user.id} returning *`;
  return updated;
}
