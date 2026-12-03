import postgres from 'postgres';

const isWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
let shared;

/**
 * Splits a postgres:// URL into parts without URL parsing, so a password with symbols
 * (# / ? @ % and so on, encoded or not) still works. Also trims stray whitespace, quotes
 * and a pasted "DATABASE_URL=" prefix. Returns null for other forms (e.g. ?host= sockets).
 */
export function parseDbUrl(raw) {
  const s = String(raw || '').trim().replace(/^DATABASE_URL\s*=\s*/, '').replace(/^["']|["']$/g, '').trim();
  if (/\?host=/.test(s)) return null;
  const m = s.match(/^postgres(?:ql)?:\/\/([^:@/]+)(?::(.*))?@([^@/:?\s]+)(?::(\d+))?\/([^?\s]*)/);
  if (!m) return null;
  let password = m[2] || '';
  try { password = decodeURIComponent(password); } catch { /* keep as typed */ }
  return { user: decodeURIComponent(m[1]), password, host: m[3], port: Number(m[4] || 5432), database: m[5] || 'postgres' };
}

/**
 * Postgres client. In Node one pool is shared; on Cloudflare a small client is created per request
 * (connections cannot be reused across requests there) and closed when the request ends.
 * Use Supabase's connection pooler (transaction mode, port 6543); prepared statements are disabled for it.
 */
export function createSql(cfg) {
  const opts = {
    max: isWorkers ? 1 : 10,
    prepare: false,
    idle_timeout: isWorkers ? 0 : 20,
    connect_timeout: 10,
    transform: { undefined: null },
    onnotice: () => {},
    ssl: /localhost|127\.0\.0\.1|host=\/|@\/|%2Ftmp/.test(cfg.databaseUrl) ? false : 'require',
  };
  const parts = parseDbUrl(cfg.databaseUrl);
  return parts ? postgres({ ...parts, ...opts }) : postgres(cfg.databaseUrl, opts);
}

export function getSql(cfg) {
  if (isWorkers) return { sql: createSql(cfg), close: true };
  if (!shared || shared.url !== cfg.databaseUrl) shared = { sql: createSql(cfg), url: cfg.databaseUrl };
  return { sql: shared.sql, close: false };
}

export async function closeShared() {
  if (shared) { await shared.sql.end({ timeout: 5 }); shared = undefined; }
}

/** A text[] parameter (the type must be explicit because prepared statements are off). */
export const textArray = (sql, arr) => sql.array(arr || [], 1009);
