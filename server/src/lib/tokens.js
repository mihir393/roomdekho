import { SignJWT, jwtVerify } from 'jose';
import { setCookie, getCookie, deleteCookie } from 'hono/cookie';

export const REFRESH_COOKIE = 'rd_refresh';
const enc = (s) => new TextEncoder().encode(s);

export async function signAccessToken(cfg, user) {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${cfg.accessTtlSeconds}s`)
    .sign(enc(cfg.jwtAccessSecret));
}

export async function verifyAccessToken(cfg, token) {
  const { payload } = await jwtVerify(token, enc(cfg.jwtAccessSecret), { algorithms: ['HS256'] });
  return payload;
}

/** Refresh tokens for the built-in provider: { sub, tv } signed with a separate secret. */
export async function signLocalRefresh(cfg, user) {
  return new SignJWT({ tv: user.token_version || 0 })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${cfg.refreshTtlDays}d`)
    .sign(enc(cfg.jwtRefreshSecret));
}

export async function verifyLocalRefresh(cfg, token) {
  const { payload } = await jwtVerify(token, enc(cfg.jwtRefreshSecret), { algorithms: ['HS256'] });
  return payload;
}

const cookieOpts = (cfg) => ({
  httpOnly: true,
  secure: cfg.cookieSecure,
  sameSite: cfg.cookieSameSite,
  path: '/api/v1/auth',
  maxAge: cfg.refreshTtlDays * 24 * 60 * 60,
});

export const setRefreshCookie = (c, cfg, value) => setCookie(c, REFRESH_COOKIE, value, cookieOpts(cfg));
export const getRefreshCookie = (c) => getCookie(c, REFRESH_COOKIE);
export const clearRefreshCookie = (c, cfg) => deleteCookie(c, REFRESH_COOKIE, { path: '/api/v1/auth', secure: cfg.cookieSecure });
