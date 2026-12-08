import { Router } from 'express';
import { z } from 'zod';
import { query, tx } from '../db/pool.js';
import { authenticate, isStaff, optionalAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { notify } from '../lib/notify.js';
import { applySchema, applyToJob } from './applications.js';

export const jobsRouter = Router();

const JOB_SELECT = `
  SELECT j.*, r.requester_id, u.name AS requester_name, r.salary_min, r.salary_max, r.currency,
         r.budget, r.target_join_date, r.headcount AS request_headcount,
         (SELECT count(*) FROM applications a WHERE a.job_id = j.id) AS application_count,
         (SELECT count(*) FROM applications a WHERE a.job_id = j.id
            AND a.stage NOT IN ('rejected','withdrawn','joined')) AS active_application_count
    FROM jobs j
    JOIN hiring_requests r ON r.id = j.request_id
    JOIN users u ON u.id = r.requester_id`;

/** Public fields only, salary range excluded from anonymous/candidate views. */
function shape(job, user) {
  if (isStaff(user)) return job;
  const { requester_id, requester_name, salary_min, salary_max, budget, request_headcount, application_count,
    active_application_count, ...pub } = job;
  return pub;
}

/**
 * GET /jobs
 *  - anonymous / candidate: active public jobs (careers site)
 *  - employee: active jobs, public + internal (referral board)
 *  - ?scope=manage (HR: every job, manager: jobs from their requests)
 */
jobsRouter.get('/', optionalAuth, async (req, res) => {
  const user = req.user;
  const q = typeof req.query.q === 'string' && req.query.q.trim() ? `%${req.query.q.trim()}%` : null;
  const manage = req.query.scope === 'manage';
  if (manage && !['hr_admin', 'manager'].includes(user?.role)) throw forbidden();

  const where = [];
  const params = [];
  const add = (v) => (params.push(v), `$${params.length}`);
  if (manage) {
    if (user.role === 'manager') where.push(`r.requester_id = ${add(user.id)}`);
    if (typeof req.query.status === 'string') where.push(`j.status = ${add(req.query.status)}`);
  } else {
    where.push(`j.status = 'active'`);
    if (!isStaff(user)) where.push(`j.visibility = 'public'`);
  }
  if (q) where.push(`(j.title ILIKE ${add(q)} OR j.department ILIKE ${add(q)} OR j.location ILIKE ${add(q)})`);

  const { rows } = await query(
    `${JOB_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY j.created_at DESC`,
    params,
  );
  res.json({ jobs: rows.map((j) => shape(j, user)) });
});

jobsRouter.get('/:id', optionalAuth, async (req, res) => {
  const { rows } = await query(`${JOB_SELECT} WHERE j.id = $1`, [req.params.id]);
  const job = rows[0];
  if (!job) throw notFound('Job not found');
  const user = req.user;
  const isOwner = user?.role === 'manager' && job.requester_id === user.id;
  const staffSeesAll = user?.role === 'hr_admin' || isOwner;
  const publicVisible = job.status === 'active' && (job.visibility === 'public' || isStaff(user));
  if (!staffSeesAll && !publicVisible) throw notFound('Job not found');
  res.json({ job: shape(job, user) });
});

/** Candidate applies from the careers site. */
jobsRouter.post('/:id/apply', authenticate, requireRole('candidate'), validate(applySchema), applyToJob);

const createSchema = z.object({
  requestId: z.string().uuid(),
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(10000).optional(),
  location: z.string().trim().max(160).optional(),
  employmentType: z.enum(['full_time', 'part_time', 'contract', 'internship']).optional(),
  visibility: z.enum(['public', 'internal']).optional(),
  openings: z.number().int().min(1).max(500).optional(),
});

/** Turn an approved request into a (draft) job. */
jobsRouter.post('/', authenticate, requireRole('hr_admin'), validate(createSchema), async (req, res) => {
  const b = req.body;
  const job = await tx(async (db) => {
    const { rows: rr } = await db.query('SELECT * FROM hiring_requests WHERE id = $1 FOR UPDATE', [b.requestId]);
    const r = rr[0];
    if (!r) throw notFound('Request not found');
    if (r.status !== 'approved') throw conflict('Only approved requests can become jobs');
    const { rows } = await db.query(
      `INSERT INTO jobs (request_id, title, description, department, location, employment_type, visibility, openings, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [r.id, b.title ?? r.title, b.description ?? null, r.department, b.location ?? null, b.employmentType ?? 'full_time',
        b.visibility ?? 'public', b.openings ?? r.headcount, req.user.id],
    ).catch((e) => {
      if (e.code === '23505') throw conflict('A job already exists for this request');
      throw e;
    });
    await audit(db, req.user, 'job.created', 'job', rows[0].id, { requestId: r.id });
    return rows[0];
  });
  res.status(201).json({ job });
});

const updateSchema = createSchema.omit({ requestId: true }).partial();

jobsRouter.patch('/:id', authenticate, requireRole('hr_admin'), validate(updateSchema), async (req, res) => {
  const b = req.body;
  const { rows } = await query(
    `UPDATE jobs SET
       title = COALESCE($2, title), description = COALESCE($3, description), location = COALESCE($4, location),
       employment_type = COALESCE($5, employment_type), visibility = COALESCE($6, visibility),
       openings = COALESCE($7, openings)
     WHERE id = $1 AND status <> 'closed' RETURNING *`,
    [req.params.id, b.title ?? null, b.description ?? null, b.location ?? null, b.employmentType ?? null,
      b.visibility ?? null, b.openings ?? null],
  );
  if (!rows[0]) throw notFound('Job not found or already closed');
  await audit(null, req.user, 'job.updated', 'job', rows[0].id, b);
  res.json({ job: rows[0] });
});

const TRANSITIONS = { draft: ['active', 'closed'], active: ['paused', 'closed'], paused: ['active', 'closed'], closed: [] };

jobsRouter.post(
  '/:id/status',
  authenticate,
  requireRole('hr_admin'),
  validate(z.object({ status: z.enum(['active', 'paused', 'closed']) })),
  async (req, res) => {
    const { status } = req.body;
    const job = await tx(async (db) => {
      const { rows } = await db.query('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [req.params.id]);
      const j = rows[0];
      if (!j) throw notFound('Job not found');
      if (!TRANSITIONS[j.status].includes(status)) throw conflict(`Cannot move a ${j.status} job to ${status}`);
      if (status === 'active' && j.filled >= j.openings) throw conflict('All openings are already filled');
      const { rows: up } = await db.query(
        `UPDATE jobs SET status = $2,
           published_at = CASE WHEN $2 = 'active' AND published_at IS NULL THEN now() ELSE published_at END,
           closed_at = CASE WHEN $2 = 'closed' THEN now() ELSE closed_at END
         WHERE id = $1 RETURNING *`,
        [j.id, status],
      );
      await audit(db, req.user, `job.${status}`, 'job', j.id, { from: j.status });
      if (status === 'active' && j.status === 'draft') {
        const { rows: owner } = await db.query('SELECT requester_id FROM hiring_requests WHERE id = $1', [j.request_id]);
        await notify(db, { userId: owner[0].requester_id, title: `Job published: ${j.title}`, link: `/jobs/${j.id}` });
      }
      return up[0];
    });
    res.json({ job });
  },
);
