import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { authenticate, isStaff, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { forbidden, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';

export const usersRouter = Router();
usersRouter.use(authenticate);

/** People who can be picked for an interview panel, etc. */
usersRouter.get('/directory', requireRole('hr_admin', 'manager'), async (_req, res) => {
  const { rows } = await query(
    `SELECT id, name, email, role, department FROM users
      WHERE role <> 'candidate' AND active ORDER BY name`,
  );
  res.json({ users: rows });
});

usersRouter.get('/', requireRole('hr_admin'), async (req, res) => {
  const role = typeof req.query.role === 'string' ? req.query.role : null;
  const { rows } = await query(
    `SELECT id, name, email, role, department, active, created_at FROM users
      WHERE ($1::text IS NULL OR role = $1) ORDER BY created_at DESC`,
    [role],
  );
  res.json({ users: rows });
});

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(100),
  role: z.enum(['hr_admin', 'manager', 'employee']),
  department: z.string().trim().max(120).optional(),
});

usersRouter.post('/', requireRole('hr_admin'), validate(createSchema), async (req, res) => {
  const b = req.body;
  const hash = await bcrypt.hash(b.password, 10);
  const { rows } = await query(
    `INSERT INTO users (email, name, password_hash, role, department)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, name, email, role, department, active, created_at`,
    [b.email, b.name, hash, b.role, b.department ?? null],
  );
  await audit(null, req.user, 'user.created', 'user', rows[0].id, { role: b.role });
  res.status(201).json({ user: rows[0] });
});

const patchSchema = z.object({
  role: z.enum(['hr_admin', 'manager', 'employee']).optional(),
  department: z.string().trim().max(120).nullable().optional(),
  active: z.boolean().optional(),
});

usersRouter.patch('/:id', requireRole('hr_admin'), validate(patchSchema), async (req, res) => {
  if (req.params.id === req.user.id && (req.body.active === false || req.body.role)) {
    throw forbidden('You cannot change your own role or deactivate yourself');
  }
  const b = req.body;
  const { rows } = await query(
    `UPDATE users SET
       role = COALESCE($2, role),
       department = CASE WHEN $3::boolean THEN $4 ELSE department END,
       active = COALESCE($5, active)
     WHERE id = $1 AND role <> 'candidate'
     RETURNING id, name, email, role, department, active, created_at`,
    [req.params.id, b.role ?? null, 'department' in b, b.department ?? null, b.active ?? null],
  );
  if (!rows[0]) throw notFound('User not found');
  await audit(null, req.user, 'user.updated', 'user', rows[0].id, b);
  res.json({ user: rows[0] });
});

export { isStaff };
