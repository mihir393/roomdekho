import postgres from 'postgres';

const isWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
let shared;

/**
 * Splits a postgres:// URL into parts without URL parsing, so a password with symbols
 * (# / ? @ % and so on, encoded or not) still works. Ignores whitespace, quotes and any text
 * pasted before "postgresql://". Returns null for other forms (e.g. ?host= sockets).
 */
export function parseDbUrl(raw) {
  const str = String(raw || '').replace(/[\s\u200b-\u200d\ufeff]+/g, '');
  if (/\?host=/.test(str)) return null;
  const at = str.search(/postgres(?:ql)?:\/\//);
  const s = at >= 0 ? str.slice(at).replace(/["']+$/, '') : str;
  const m = s.match(/^postgres(?:ql)?:\/\/([^:@/]+)(?::(.*))?@([^@/:?]+)(?::(\d+))?(?:\/([^?]*))?/);
  if (!m) return null;
  let password = m[2] || '';
  try { password = decodeURIComponent(password); } catch { /* keep as typed */ }
  return { user: decodeURIComponent(m[1]), password, host: m[3], port: Number(m[4] || 5432), database: m[5] || 'postgres' };
}

/** A safe description of a DATABASE_URL for logs: its start and shape, never the password. */
export function describeDbUrl(raw) {
  const str = String(raw || '');
  return { length: str.length, start: str.trim().slice(0, 14), atSigns: (str.match(/@/g) || []).length, hasPostgres: /postgres(ql)?:\/\//.test(str), hasSpace: /\s/.test(str.trim()) };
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
    // Hyperdrive makes the TLS connection to Supabase itself; the Worker talks to Hyperdrive inside Cloudflare.
    ssl: cfg.viaHyperdrive || /localhost|127\.0\.0\.1|host=\/|@\/|%2Ftmp/.test(cfg.databaseUrl) ? false : 'require',
  };
  const parts = parseDbUrl(cfg.databaseUrl);
  if (!parts && !/localhost|127\.0\.0\.1|host=/.test(cfg.databaseUrl)) console.error('DATABASE_URL could not be read', describeDbUrl(cfg.databaseUrl));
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
