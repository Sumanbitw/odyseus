import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, tx } from '../db/pool.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { conflict, unauthorized } from '../lib/errors.js';
import { audit } from '../lib/audit.js';

export const authRouter = Router();

// slow down password guessing and signup abuse
authRouter.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: process.env.NODE_ENV === 'test' ? 10_000 : 50,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: (req) => req.method === 'GET',
    message: { error: 'Too many attempts, please try again in a few minutes' },
  }),
);

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, department: u.department });

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(100),
  phone: z.string().trim().max(40).optional(),
});

/** Candidates create their own account. Staff accounts are created by HR Admin. */
authRouter.post('/register', validate(registerSchema), async (req, res) => {
  const { name, email, password, phone } = req.body;
  const user = await tx(async (db) => {
    const exists = await db.query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
    if (exists.rowCount) throw conflict('An account with this email already exists');
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await db.query(
      `INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, 'candidate') RETURNING *`,
      [email, name, hash],
    );
    // link to an existing candidate profile (e.g. someone was referred or sourced before signing up)
    const linked = await db.query(
      'UPDATE candidates SET user_id = $1, phone = COALESCE(phone, $3) WHERE lower(email) = $2 AND user_id IS NULL RETURNING id',
      [rows[0].id, email, phone ?? null],
    );
    if (!linked.rowCount) {
      await db.query('INSERT INTO candidates (user_id, name, email, phone) VALUES ($1, $2, $3, $4)', [
        rows[0].id, name, email, phone ?? null,
      ]);
    }
    await audit(db, rows[0], 'user.registered', 'user', rows[0].id, {});
    return rows[0];
  });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

authRouter.post('/login', validate(loginSchema), async (req, res) => {
  const { rows } = await query('SELECT * FROM users WHERE lower(email) = $1', [req.body.email]);
  const user = rows[0];
  const ok = user && user.active && (await bcrypt.compare(req.body.password, user.password_hash));
  if (!ok) throw unauthorized('Incorrect email or password');
  res.json({ token: signToken(user), user: publicUser(user) });
});

authRouter.get('/me', authenticate, async (req, res) => {
  res.json({ user: publicUser(req.user) });
});
