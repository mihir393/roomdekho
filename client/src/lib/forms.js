import { z } from 'zod';
import { normalizeIndianPhone } from '@roomdekho/shared';

/** Maps the API's { error: { fields } } onto react-hook-form fields. Returns the top-level message. */
export function applyServerErrors(err, setError) {
  if (err?.fields) {
    for (const [k, msg] of Object.entries(err.fields)) setError(k, { type: 'server', message: msg });
  }
  return err?.message || 'Something went wrong';
}

export const zPassword = z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number');
export const zPhone = z.string().refine((v) => Boolean(normalizeIndianPhone(v)), 'Enter a valid 10-digit Indian mobile number');
export const zEmail = z.string().email('Enter a valid email');
