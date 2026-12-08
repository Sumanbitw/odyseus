import { badRequest } from '../lib/errors.js';

/** validate(schema, 'body' | 'query') -> replaces the part with the parsed value. */
export const validate =
  (schema, part = 'body') =>
  (req, _res, next) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      const first = details[0];
      throw badRequest(first ? `${first.path ? first.path + ': ' : ''}${first.message}` : 'Invalid input', details);
    }
    if (part === 'query') {
      Object.defineProperty(req, 'validQuery', { value: result.data, configurable: true });
    } else {
      req[part] = result.data;
    }
    next();
  };
