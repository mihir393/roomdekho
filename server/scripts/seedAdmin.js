/**
 * Creates the first admin from environment variables: ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME (optional).
 * Works with both auth providers (Supabase Auth in production, built-in locally).
 * Usage: npm run seed:admin
 */
import { createAccount } from '../src/auth/index.js';
import { scriptContext, isMain } from './_env.js';

export async function seedAdmin(cfg, sql, {
  email = process.env.ADMIN_EMAIL, password = process.env.ADMIN_PASSWORD, name = process.env.ADMIN_NAME || 'Platform Admin',
} = {}) {
  if (!email || !password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters with a letter and a number');
  }
  const [existing] = await sql`select * from users where email = ${email.toLowerCase()}`;
  if (existing) {
    if (existing.role !== 'admin') throw new Error(`${email} already exists with role ${existing.role}`);
    return { created: false, user: existing };
  }
  const user = await createAccount(cfg, sql, { name, email: email.toLowerCase(), password, role: 'admin' });
  await sql`update users set last_login_at = null where id = ${user.id}`;
  return { created: true, user };
}

if (isMain(import.meta.url)) {
  const { cfg, sql } = scriptContext();
  try {
    const { created, user } = await seedAdmin(cfg, sql);
    console.log(created ? `Admin created: ${user.email}` : `Admin already exists: ${user.email}`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
