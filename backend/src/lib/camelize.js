const camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

/** Recursively convert snake_case keys to camelCase (Dates are left alone). */
export function camelize(value) {
  if (Array.isArray(value)) return value.map(camelize);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[camel(k)] = camelize(v);
    return out;
  }
  return value;
}

/** Express middleware: every res.json() payload is camelized. */
export function camelizeResponses(_req, res, next) {
  const json = res.json.bind(res);
  res.json = (body) => json(camelize(body));
  next();
}
