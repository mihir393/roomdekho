/**
 * Applies supabase/migrations/*.sql to DATABASE_URL, in order. The files are idempotent, so running
 * this again is safe. The storage bucket migration is skipped on plain Postgres (no `storage` schema).
 * Usage: npm run db:migrate
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scriptContext, isMain } from './_env.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../supabase/migrations');

export async function migrate(sql, { log = console.log } = {}) {
  const files = (await fs.readdir(DIR)).filter((f) => f.endsWith('.sql')).sort();
  const [{ has_storage: hasStorage }] = await sql`select exists (select 1 from pg_namespace where nspname = 'storage') as has_storage`;
  for (const f of files) {
    if (f.includes('storage') && !hasStorage) { log(`skip ${f} (no storage schema)`); continue; }
    await sql.unsafe(await fs.readFile(path.join(DIR, f), 'utf8'));
    log(`applied ${f}`);
  }
}

if (isMain(import.meta.url)) {
  const { sql } = scriptContext();
  try { await migrate(sql); } catch (err) { console.error(err.message); process.exitCode = 1; } finally { await sql.end(); }
}
