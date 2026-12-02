import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const make = (opts) => rateLimit({
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.disableRateLimit,
  handler: (_req, res, _next, o) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: o.message } }),
  ...opts,
});

export const loginLimiter = make({
  windowMs: 15 * 60 * 1000, limit: 5,
  keyGenerator: (req) => `${req.ip}|${String(req.body?.email || '').toLowerCase()}`,
  message: 'Too many login attempts. Please try again in 15 minutes.',
});
export const registerLimiter = make({ windowMs: 60 * 60 * 1000, limit: 10, message: 'Too many sign-ups from this network. Please try later.' });
export const inquiryLimiter = make({ windowMs: 60 * 60 * 1000, limit: 10, message: 'Too many requests. Please try again later.' });
export const reportLimiter = make({ windowMs: 60 * 60 * 1000, limit: 5, message: 'Too many reports. Please try again later.' });
export const geocodeLimiter = make({ windowMs: 60 * 1000, limit: 30, message: 'Too many lookups. Please slow down.' });
