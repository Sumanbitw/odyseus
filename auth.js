import jwt from 'jsonwebtoken';
import { config, jwtSecretMissing } from '../config.js';
import { query } from '../db/pool.js';
import { forbidden, HttpError, unauthorized } from '../lib/errors.js';

function requireJwtSecret() {
  if (jwtSecretMissing) throw new HttpError(500, 'JWT_SECRET must be set in production');
}

export const signToken = (user) => {
  requireJwtSecret();
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
};

async function loadUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  requireJwtSecret();
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw unauthorized('Session expired, please sign in again');
  }
  const { rows } = await query(
    'SELECT id, email, name, role, department, active FROM users WHERE id = $1',
    [payload.sub],
  );
  const user = rows[0];
  if (!user || !user.active) throw unauthorized('Account is not active');
  return user;
}

/** Requires a valid session. */
export async function authenticate(req, _res, next) {
  const user = await loadUser(req);
  if (!user) throw unauthorized();
  req.user = user;
  next();
}

/** Attaches req.user when a valid token is present, otherwise continues anonymously. */
export async function optionalAuth(req, _res, next) {
  req.user = (await loadUser(req)) || null;
  next();
}

export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };

export const isStaff = (user) => !!user && user.role !== 'candidate';
