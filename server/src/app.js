import { Hono } from 'hono';
import postgres from 'postgres';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { ZodError } from 'zod';
import { AppError } from './lib/errors.js';
import { zodToFields } from './lib/validate.js';
import { loadConfig } from './lib/config.js';
import { createSql, parseDbUrl, describeDbUrl } from './lib/db.js';
import { context } from './middleware/core.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import ownerRoutes from './routes/owner.js';
import adminRoutes from './routes/admin.js';
import seekerRoutes from './routes/seeker.js';

/** Postgres error codes that map to client errors. */
function pgError(err) {
  switch (err?.code) {
    case '22P02': return new AppError(404, 'NOT_FOUND', 'Not found'); // invalid uuid
    case '23505': return new AppError(409, 'CONFLICT', 'That value is already in use');
    case '23514': case '23502': case '22001': return new AppError(400, 'VALIDATION_ERROR', 'Invalid data');
    default: return null;
  }
}

/**
 * Builds the API. The same app runs on Cloudflare Pages Functions (functions/api/[[route]].js)
 * and in Node for development and tests (src/node.js).
 * options.localStore: { save(rel, bytes), remove(rel) } for dev uploads on disk (Node only).
 */
export function createApp(options = {}) {
  const app = new Hono();

  app.use('/api/*', async (c, next) => {
    if (options.localStore) c.set('localStore', options.localStore);
    if (options.remoteAddr) c.set('remoteAddr', options.remoteAddr(c));
    await next();
  });
  app.use('/api/*', secureHeaders({ crossOriginResourcePolicy: 'cross-origin' }));
  app.use('/api/*', async (c, next) => {
    const cfg = loadConfig({ ...(typeof process !== 'undefined' ? process.env : {}), ...(c.env || {}) });
    return cors({
      origin: (origin) => (cfg.corsOrigins.includes(origin) || origin === cfg.siteUrl ? origin : null),
      credentials: true,
      allowHeaders: ['Content-Type', 'Authorization'],
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      maxAge: 600,
    })(c, next);
  });
  app.use('/api/*', bodyLimit({
    maxSize: 6 * 1024 * 1024, // uploads; JSON bodies are checked below
    onError: (c) => c.json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request is too large' } }, 413),
  }));
  app.use('/api/*', async (c, next) => {
    const len = Number(c.req.header('content-length') || 0);
    if ((c.req.header('content-type') || '').includes('application/json') && len > 200 * 1024) {
      return c.json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request is too large' } }, 413);
    }
    await next();
  });

  app.get('/api/v1/health', (c) => c.json({ ok: true }));

  // Temporary database check: shows the shape of DATABASE_URL (never the password) and the connection error, if any.
  app.get('/api/v1/health/db', async (c) => {
    const raw = (c.env && c.env.DATABASE_URL) || (typeof process !== 'undefined' ? process.env.DATABASE_URL : '') || '';
    const p = parseDbUrl(raw);
    const shape = { ...describeDbUrl(raw), parsed: p ? { user: p.user, host: p.host, port: p.port, database: p.database, passwordLength: p.password.length, passwordHasSymbols: /[^A-Za-z0-9]/.test(p.password) } : null };
    let sql;
    try {
      const mode = c.req.query('ssl') || 'default';
      const port = Number(c.req.query('port')) || p?.port;
      sql = mode === 'default' ? createSql(loadConfig({ ...(c.env || {}) })) : postgres({ ...p, port, max: 1, prepare: false, idle_timeout: 0, connect_timeout: 8, max_lifetime: null,
        ssl: mode === 'off' ? false : 'require', ...(mode === 'direct' && { sslnegotiation: 'direct' }) });
      const [row] = await Promise.race([sql`select 1 as ok`, new Promise((_, rej) => setTimeout(() => rej(new Error('timed out after 9s')), 9000))]);
      return c.json({ ok: true, mode, port, viaHyperdrive: Boolean(c.env?.HYPERDRIVE), shape, db: row });
    } catch (err) {
      return c.json({ ok: false, viaHyperdrive: Boolean(c.env?.HYPERDRIVE), shape, error: { name: err?.name, code: err?.code, message: String(err?.message || err).replace(p?.password || '\u0000', '***') } });
    } finally {
      if (sql) { const done = sql.end({ timeout: 1 }).catch(() => {}); try { c.executionCtx.waitUntil(done); } catch { /* Node */ } }
    }
  });

  const api = new Hono();
  api.use('*', context);
  api.route('/auth', authRoutes);
  api.route('/admin', adminRoutes);
  api.route('/owner', ownerRoutes);
  api.route('/me', seekerRoutes);
  api.route('/', publicRoutes);
  app.route('/api/v1', api);

  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: `Route ${c.req.method} ${c.req.path} not found` } }, 404));

  app.onError((err, c) => {
    const e = err instanceof AppError ? err : pgError(err);
    if (e) {
      return c.json({ error: { code: e.code, message: e.message, ...(e.fields && { fields: e.fields }) } }, e.status);
    }
    if (err instanceof ZodError) {
      return c.json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid request', fields: zodToFields(err) } }, 400);
    }
    if (typeof process === 'undefined' || process.env.NODE_ENV !== 'test') console.error(err);
    return c.json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } }, 500);
  });

  return app;
}

export default createApp;
