import { AppError } from './errors.js';

/**
 * Fixed-window rate limiter stored in Postgres, so it works across Cloudflare isolates.
 * key: string identifying the bucket (e.g. `login:<ip>:<email>`).
 */
export async function rateLimit(c, key, limit, windowSeconds, message) {
  const cfg = c.get('cfg');
  if (cfg.disableRateLimit) return;
  const sql = c.get('sql');
  const [row] = await sql`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else rate_limits.window_start end
    returning count`;
  if (row.count > limit) throw new AppError(429, 'RATE_LIMITED', message);
  // Occasionally clean old buckets.
  if (Math.random() < 0.01) sql`delete from rate_limits where window_start < now() - interval '1 day'`.catch(() => {});
}

export function clientIp(c) {
  return c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.get('remoteAddr') || 'unknown';
}

export const limits = {
  login: (c, email) => rateLimit(c, `login:${clientIp(c)}:${String(email || '').toLowerCase()}`, 5, 15 * 60, 'Too many login attempts. Please try again in 15 minutes.'),
  register: (c) => rateLimit(c, `register:${clientIp(c)}`, 10, 60 * 60, 'Too many sign-ups from this network. Please try later.'),
  inquiry: (c) => rateLimit(c, `inquiry:${clientIp(c)}`, 10, 60 * 60, 'Too many requests. Please try again later.'),
  report: (c) => rateLimit(c, `report:${clientIp(c)}`, 5, 60 * 60, 'Too many reports. Please try again later.'),
  geocode: (c) => rateLimit(c, `geocode:${clientIp(c)}`, 30, 60, 'Too many lookups. Please slow down.'),
};
