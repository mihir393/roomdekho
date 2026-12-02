import { z } from 'zod';
import mongoose from 'mongoose';
import { normalizeIndianPhone } from '@roomdekho/shared';
import { stripHtml } from './text.js';

export const text = (max, min = 0) => z.string().trim().max(max).transform(stripHtml)
  .refine((v) => v.length >= min, { message: min === 1 ? 'Required' : `Must be at least ${min} characters` });

export const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');

export const phone = z.string().trim().transform((v, ctx) => {
  const n = normalizeIndianPhone(v);
  if (!n) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid 10-digit Indian mobile number' }); return z.NEVER; }
  return n;
});

export const password = z.string().min(8, 'Password must be at least 8 characters').max(128)
  .regex(/[A-Za-z]/, 'Password must include a letter').regex(/\d/, 'Password must include a number');

export const email = z.string().trim().toLowerCase().email('Enter a valid email').max(120);

/** Accepts a single value or an array (?a=x&a=y or ?a[]=x or ?a=x,y). */
export const csvArray = (item) => z.preprocess((v) => {
  if (v === undefined || v === '') return undefined;
  const arr = Array.isArray(v) ? v : [v];
  return arr.flatMap((x) => String(x).split(',')).map((s) => s.trim()).filter(Boolean);
}, z.array(item).optional());

export const intQ = (min, max) => z.coerce.number().int().min(min).max(max);
export const pageQuery = {
  page: intQ(1, 10000).default(1),
  limit: intQ(1, 50).default(12),
};
