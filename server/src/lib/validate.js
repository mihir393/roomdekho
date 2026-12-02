import { ZodError } from 'zod';
import { badRequest } from './errors.js';

export function zodToFields(err) {
  const fields = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

function parse(schema, data) {
  try { return schema.parse(data); } catch (err) {
    if (err instanceof ZodError) throw badRequest('Please check the highlighted fields', zodToFields(err));
    throw err;
  }
}

/** Reads all query values (repeated keys become arrays). */
export function rawQuery(c) {
  const out = {};
  const all = c.req.queries();
  for (const [k, v] of Object.entries(all)) {
    const key = k.endsWith('[]') ? k.slice(0, -2) : k;
    out[key] = v.length > 1 ? v : v[0];
  }
  return out;
}

export async function body(c, schema) {
  let data;
  try { data = await c.req.json(); } catch { data = {}; }
  if (data && typeof data === 'object') rejectOperators(data);
  return parse(schema, data ?? {});
}
export const query = (c, schema) => parse(schema, rawQuery(c));
export const params = (c, schema) => parse(schema, c.req.param());

/** Rejects keys starting with "$" (defence in depth; SQL is parameterised anyway). */
function rejectOperators(obj, depth = 0) {
  if (depth > 8 || !obj || typeof obj !== 'object') return;
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('$') || k.includes('__proto__')) throw badRequest('Invalid request');
    rejectOperators(v, depth + 1);
  }
}
