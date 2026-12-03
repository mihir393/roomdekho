const bool = (v, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

const cache = new WeakMap();

/** Reads configuration from Cloudflare bindings (c.env) or process.env. */
export function loadConfig(source) {
  const e = source || {};
  if (typeof e === 'object' && cache.has(e)) return cache.get(e);
  const nodeEnv = e.NODE_ENV || e.ENVIRONMENT || 'development';
  const supabaseUrl = (e.SUPABASE_URL || '').replace(/\/$/, '');
  const cfg = {
    nodeEnv,
    isProd: nodeEnv === 'production',
    isTest: nodeEnv === 'test',
    // On Cloudflare the database goes through Hyperdrive (binding HYPERDRIVE) when it is set up.
    databaseUrl: e.HYPERDRIVE?.connectionString || e.DATABASE_URL || 'postgres://postgres@localhost:5432/roomdekho',
    viaHyperdrive: Boolean(e.HYPERDRIVE?.connectionString),
    siteUrl: (e.SITE_URL || e.PUBLIC_SERVER_URL || 'http://localhost:5173').replace(/\/$/, ''),
    corsOrigins: (e.CORS_ORIGINS || e.SITE_URL || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    jwtAccessSecret: e.JWT_ACCESS_SECRET || 'dev-access-secret-change-me',
    jwtRefreshSecret: e.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-me',
    accessTtlSeconds: Number(e.JWT_ACCESS_TTL_SECONDS || 900),
    refreshTtlDays: Number(e.JWT_REFRESH_TTL_DAYS || 30),
    cookieSecure: bool(e.COOKIE_SECURE, nodeEnv === 'production'),
    cookieSameSite: e.COOKIE_SAMESITE || 'Lax',
    bcryptCost: Number(e.BCRYPT_COST || 12),
    supabaseUrl,
    supabaseServiceKey: e.SUPABASE_SERVICE_ROLE_KEY || '',
    authProvider: e.AUTH_PROVIDER || (supabaseUrl && e.SUPABASE_SERVICE_ROLE_KEY ? 'supabase' : 'local'),
    storageProvider: e.STORAGE_PROVIDER || (supabaseUrl && e.SUPABASE_SERVICE_ROLE_KEY ? 'supabase' : 'local'),
    storageBucket: e.STORAGE_BUCKET || 'listing-images',
    localUploadBaseUrl: (e.LOCAL_UPLOAD_BASE_URL || 'http://localhost:4000').replace(/\/$/, ''),
    nominatimUrl: e.NOMINATIM_URL || 'https://nominatim.openstreetmap.org',
    nominatimUserAgent: e.NOMINATIM_USER_AGENT || 'RoomDekho/1.0',
    disableRateLimit: bool(e.DISABLE_RATE_LIMIT, false),
    adminEmail: e.ADMIN_EMAIL,
    adminPassword: e.ADMIN_PASSWORD,
    adminName: e.ADMIN_NAME || 'Platform Admin',
  };
  if (cfg.isProd && (cfg.jwtAccessSecret.startsWith('dev-') || cfg.jwtRefreshSecret.startsWith('dev-'))) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in production');
  }
  if (cfg.isProd && !cfg.viaHyperdrive && !e.DATABASE_URL) throw new Error('DATABASE_URL must be set in production');
  if (typeof e === 'object') cache.set(e, cfg);
  return cfg;
}
