import { Router } from 'express';
import { z } from 'zod';
import { query, tx } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { notify, notifyRole } from '../lib/notify.js';

export const requestsRouter = Router();
requestsRouter.use(authenticate, requireRole('hr_admin', 'manager'));

const SELECT = `
  SELECT r.*, u.name AS requester_name, d.name AS decided_by_name,
         j.id AS job_id, j.status AS job_status
    FROM hiring_requests r
    JOIN users u ON u.id = r.requester_id
    LEFT JOIN users d ON d.id = r.decided_by
    LEFT JOIN jobs j ON j.request_id = r.id`;

async function loadRequest(id, user) {
  const { rows } = await query(`${SELECT} WHERE r.id = $1`, [id]);
  const r = rows[0];
  if (!r) throw notFound('Request not found');
  if (user.role !== 'hr_admin' && r.requester_id !== user.id) throw forbidden();
  return r;
}

requestsRouter.get('/', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  const { rows } = await query(
    `${SELECT}
      WHERE ($1::text IS NULL OR r.status = $1)
        AND ($2::boolean OR r.requester_id = $3)
      ORDER BY (r.status = 'pending_approval') DESC, r.updated_at DESC`,
    [status, req.user.role === 'hr_admin', req.user.id],
  );
  res.json({ requests: rows });
});

const money = z.number().nonnegative().max(100_000_000);
const baseSchema = z.object({
  title: z.string().trim().min(2).max(160),
  department: z.string().trim().min(1).max(120),
  team: z.string().trim().max(120).nullish(),
  headcount: z.number().int().min(1).max(500).optional(),
  salaryMin: money.nullish(),
  salaryMax: money.nullish(),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  budget: money.nullish(),
  targetJoinDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  justification: z.string().trim().max(4000).nullish(),
});
const salaryOrder = (v) => v.salaryMin == null || v.salaryMax == null || v.salaryMin <= v.salaryMax;
const createSchema = baseSchema.refine(salaryOrder, { message: 'salaryMin must not exceed salaryMax', path: ['salaryMin'] });
const updateSchema = baseSchema.partial();

requestsRouter.post('/', validate(createSchema), async (req, res) => {
  const b = req.body;
  const { rows } = await query(
    `INSERT INTO hiring_requests
       (title, department, team, headcount, salary_min, salary_max, currency, budget, target_join_date, justification, requester_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [b.title, b.department, b.team ?? null, b.headcount ?? 1, b.salaryMin ?? null, b.salaryMax ?? null, b.currency ?? 'USD',
      b.budget ?? null, b.targetJoinDate ?? null, b.justification ?? null, req.user.id],
  );
  await audit(null, req.user, 'request.created', 'hiring_request', rows[0].id, { title: b.title });
  res.status(201).json({ request: await loadRequest(rows[0].id, req.user) });
});

requestsRouter.get('/:id', async (req, res) => {
  const request = await loadRequest(req.params.id, req.user);
  const { rows: history } = await query(
    `SELECT id, actor_name, action, details, created_at FROM audit_log
      WHERE entity_type = 'hiring_request' AND entity_id = $1 ORDER BY created_at, id`,
    [request.id],
  );
  res.json({ request, history });
});

requestsRouter.patch('/:id', validate(updateSchema), async (req, res) => {
  const current = await loadRequest(req.params.id, req.user);
  if (current.requester_id !== req.user.id && req.user.role !== 'hr_admin') throw forbidden();
  if (!['draft', 'sent_back'].includes(current.status)) {
    throw conflict('Only drafts or requests sent back can be edited');
  }
  const b = { ...req.body };
  const min = 'salaryMin' in b ? b.salaryMin : current.salary_min;
  const max = 'salaryMax' in b ? b.salaryMax : current.salary_max;
  if (min != null && max != null && min > max) throw badRequest('salaryMin must not exceed salaryMax');
  const set = (key, col) => (key in b ? [`${col} = $`, b[key] ?? null] : null);
  const fields = [
    set('title', 'title'), set('department', 'department'), set('team', 'team'), set('headcount', 'headcount'),
    set('salaryMin', 'salary_min'), set('salaryMax', 'salary_max'), set('currency', 'currency'),
    set('budget', 'budget'), set('targetJoinDate', 'target_join_date'), set('justification', 'justification'),
  ].filter(Boolean);
  if (fields.length) {
    const sql = fields.map(([c], i) => `${c}${i + 2}`).join(', ');
    await query(`UPDATE hiring_requests SET ${sql}, updated_at = now() WHERE id = $1`, [
      req.params.id, ...fields.map(([, v]) => v),
    ]);
  }
  await audit(null, req.user, 'request.updated', 'hiring_request', req.params.id, {});
  res.json({ request: await loadRequest(req.params.id, req.user) });
});

requestsRouter.delete('/:id', async (req, res) => {
  const current = await loadRequest(req.params.id, req.user);
  if (current.status !== 'draft') throw conflict('Only drafts can be deleted');
  await query('DELETE FROM hiring_requests WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
});

/** Manager submits the request for approval. */
requestsRouter.post('/:id/submit', async (req, res) => {
  const current = await loadRequest(req.params.id, req.user);
  if (current.requester_id !== req.user.id) throw forbidden('Only the requester can submit');
  if (!['draft', 'sent_back'].includes(current.status)) throw conflict('This request has already been submitted');
  if (!current.justification?.trim()) throw badRequest('Add a business justification before submitting');
  if (current.salary_min == null || current.salary_max == null || current.budget == null) {
    throw badRequest('Salary range and budget are required before submitting');
  }
  await tx(async (db) => {
    await db.query(
      `UPDATE hiring_requests SET status = 'pending_approval', updated_at = now() WHERE id = $1`,
      [current.id],
    );
    await audit(db, req.user, 'request.submitted', 'hiring_request', current.id, {});
    await notifyRole(db, 'hr_admin', {
      title: 'Hiring request awaiting approval',
      body: `${req.user.name} requested ${current.headcount} × ${current.title}.`,
      link: '/requests',
    });
  });
  res.json({ request: await loadRequest(current.id, req.user) });
});

const decisionSchema = z
  .object({
    decision: z.enum(['approve', 'reject', 'send_back']),
    reason: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.decision === 'approve' || (v.reason && v.reason.length >= 3), {
    message: 'A reason is required when rejecting or sending back',
    path: ['reason'],
  });

/** HR Admin decides: talent and budget approved together. */
requestsRouter.post('/:id/decision', requireRole('hr_admin'), validate(decisionSchema), async (req, res) => {
  const { decision, reason } = req.body;
  const status = { approve: 'approved', reject: 'rejected', send_back: 'sent_back' }[decision];
  const updated = await tx(async (db) => {
    const { rows } = await db.query(
      `UPDATE hiring_requests
          SET status = $2, decided_by = $3, decided_at = now(), decision_reason = $4, updated_at = now()
        WHERE id = $1 AND status = 'pending_approval' RETURNING *`,
      [req.params.id, status, req.user.id, reason ?? null],
    );
    if (!rows[0]) throw conflict('Request is not pending approval');
    await audit(db, req.user, `request.${decision}`, 'hiring_request', rows[0].id, { reason: reason ?? null });
    await notify(db, {
      userId: rows[0].requester_id,
      title: `Request ${status.replace('_', ' ')}: ${rows[0].title}`,
      body: reason || 'Your hiring request was approved.',
      link: '/requests',
    });
    return rows[0];
  });
  res.json({ request: await loadRequest(updated.id, req.user) });
});
