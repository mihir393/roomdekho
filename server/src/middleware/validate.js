import { ZodError } from 'zod';
import { badRequest } from '../utils/AppError.js';

export function zodToFields(err) {
  const fields = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

/** Validates and replaces req.body / req.query / req.params with parsed values. */
export const validate = (schemas) => (req, _res, next) => {
  try {
    for (const part of ['params', 'query', 'body']) {
      if (schemas[part]) {
        const parsed = schemas[part].parse(req[part] ?? {});
        if (part === 'query') {
          Object.defineProperty(req, 'query', { value: parsed, writable: true, configurable: true, enumerable: true });
        } else req[part] = parsed;
      }
    }
    next();
  } catch (err) {
    if (err instanceof ZodError) return next(badRequest('Please check the highlighted fields', zodToFields(err)));
    next(err);
  }
};
