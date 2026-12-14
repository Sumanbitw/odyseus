import { Router } from 'express';
import { z } from 'zod';
import { query, tx } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { notify, notifyRole } from '../lib/notify.js';
import { LEVELS, POINTS, awardPoints, levelFor, promoteRetention } from '../lib/referrals.js';
import { profileInput, resumeInput, upsertCandidate } from '../lib/candidates.js';
import { extractionFor } from '../lib/resumes.js';

export const referralsRouter = Router();
referralsRouter.use(authenticate);

const STAFF = ['hr_admin', 'manager', 'employee'];

const referSchema = z.object({
  jobId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  note: z.string().trim().max(2000).optional(),
  ...profileInput,
  ...resumeInput,
});

/** Refer in a minute. Duplicates are caught: the first referrer gets the credit. */
referralsRouter.post('/', requireRole(...STAFF), validate(referSchema), async (req, res) => {
  const b = req.body;
  if (b.email === req.user.email.toLowerCase()) throw badRequest('You cannot refer yourself');
  const out = await tx(async (db) => {
    const { rows: jr } = await db.query('SELECT * FROM jobs WHERE id = $1', [b.jobId]);
    const job = jr[0];
    if (!job || job.status !== 'active') throw conflict('This job is not open for referrals');

    const { rows: existing } = await db.query('SELECT id FROM candidates WHERE lower(email) = lower($1)', [b.email]);
    if (existing[0]) {
      const { rows: prior } = await db.query(
        `SELECT id FROM referrals WHERE job_id = $1 AND candidate_id = $2 AND status = 'active'`,
        [job.id, existing[0].id],
      );
      const { rows: existingApp } = await db.query(
        'SELECT id FROM applications WHERE job_id = $1 AND candidate_id = $2',
        [job.id, existing[0].id],
      );
      if (prior[0] || existingApp[0]) {
        const { rows } = await db.query(
          `INSERT INTO referrals (job_id, referrer_id, candidate_id, application_id, note, status, duplicate_of)
           VALUES ($1,$2,$3,$4,$5,'duplicate',$6) RETURNING *`,
          [job.id, req.user.id, existing[0].id, existingApp[0]?.id ?? null, b.note ?? null, prior[0]?.id ?? null],
        );
        await audit(db, req.user, 'referral.duplicate', 'referral', rows[0].id, { duplicateOf: prior[0]?.id ?? null });
        return { referral: rows[0], duplicate: true };
      }
    }

    const extracted = await extractionFor(db, b.resumeFileId, req.user.id);
    const { candidate } = await upsertCandidate(db, b, extracted);

    const { rows: ar } = await db.query(
      `INSERT INTO applications (job_id, candidate_id, source, resume_url, resume_file_id) VALUES ($1,$2,'referral',$3,$4) RETURNING id`,
      [job.id, candidate.id, b.resumeUrl ?? candidate.resume_url, b.resumeFileId ?? candidate.resume_file_id],
    );
    const { rows } = await db.query(
      `INSERT INTO referrals (job_id, referrer_id, candidate_id, application_id, note) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [job.id, req.user.id, candidate.id, ar[0].id, b.note ?? null],
    );
    await awardPoints(db, rows[0].id, 'accepted');
    await audit(db, req.user, 'referral.created', 'referral', rows[0].id, { jobId: job.id });
    await audit(db, req.user, 'application.created', 'application', ar[0].id, { source: 'referral' });
    await notifyRole(db, 'hr_admin', {
      title: `New referral: ${b.name}`, body: `${req.user.name} referred them for ${job.title}.`, link: `/pipeline/${ar[0].id}`,
    });
    return { referral: rows[0], duplicate: false };
  });
  res.status(201).json(out);
});

/** The referrer's own referrals. Employees see progress only: never salaries or scorecards. */
referralsRouter.get('/mine', requireRole(...STAFF), async (req, res) => {
  await promoteRetention();
  const { rows } = await query(
    `SELECT rf.id, rf.status, rf.created_at, rf.reward_status, rf.reward_amount, rf.retention_ends_at,
            c.name AS candidate_name, j.title AS job_title,
            CASE WHEN rf.status = 'duplicate' THEN 'duplicate' ELSE a.stage END AS stage,
            COALESCE((SELECT sum(points) FROM point_events pe WHERE pe.referral_id = rf.id), 0) AS points
       FROM referrals rf
       JOIN candidates c ON c.id = rf.candidate_id
       JOIN jobs j ON j.id = rf.job_id
       LEFT JOIN applications a ON a.id = rf.application_id
      WHERE rf.referrer_id = $1 ORDER BY rf.created_at DESC`,
    [req.user.id],
  );
  res.json({ referrals: rows });
});

referralsRouter.get('/summary', requireRole(...STAFF), async (req, res) => {
  await promoteRetention();
  const { rows: ev } = await query(
    'SELECT event, sum(points) AS points, count(*) AS n FROM point_events WHERE user_id = $1 GROUP BY event',
    [req.user.id],
  );
  const total = ev.reduce((s, e) => s + e.points, 0);
  const has = (e) => ev.find((x) => x.event === e)?.n ?? 0;
  const { rows: rc } = await query(
    `SELECT count(*) AS referrals,
            count(*) FILTER (WHERE status = 'active') AS active,
            count(*) FILTER (WHERE reward_status IN ('retention_pending','eligible','approved','sent_to_payroll','paid')) AS hires,
            COALESCE(sum(reward_amount) FILTER (WHERE reward_status = 'paid'), 0) AS rewards_paid,
            COALESCE(sum(reward_amount) FILTER (WHERE reward_status IN ('retention_pending','eligible','approved','sent_to_payroll')), 0) AS rewards_pending
       FROM referrals WHERE referrer_id = $1`,
    [req.user.id],
  );
  const c = rc[0];
  const badges = [
    { id: 'first_referral', name: 'First referral', earned: c.referrals > 0 },
    { id: 'first_interview', name: 'Got them talking', earned: has('interviewed') > 0 },
    { id: 'first_hire', name: 'First hire', earned: has('hired') > 0 },
    { id: 'stayed_on', name: 'Stayed the course', earned: has('stayed_on') > 0 },
    { id: 'hat_trick', name: 'Hat trick', earned: has('hired') >= 3 },
  ];
  res.json({
    points: total,
    ...levelFor(total),
    levels: LEVELS,
    pointsTable: POINTS,
    breakdown: Object.keys(POINTS).map((event) => ({ event, points: ev.find((x) => x.event === event)?.points ?? 0 })),
    stats: c,
    badges,
  });
});

/** Hall of Fame. */
referralsRouter.get('/leaderboard', requireRole(...STAFF), async (_req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, u.department, sum(pe.points) AS points,
            count(*) FILTER (WHERE pe.event = 'hired') AS hires
       FROM point_events pe JOIN users u ON u.id = pe.user_id
      GROUP BY u.id ORDER BY points DESC, hires DESC LIMIT 10`,
  );
  res.json({ leaderboard: rows.map((r) => ({ ...r, ...levelFor(r.points) })) });
});

/* ---------- HR Admin: referral management ---------- */

referralsRouter.get('/', requireRole('hr_admin'), async (req, res) => {
  await promoteRetention();
  const { rows } = await query(
    `SELECT rf.*, u.name AS referrer_name, c.name AS candidate_name, j.title AS job_title,
            a.stage AS application_stage,
            GREATEST(0, CEIL(EXTRACT(EPOCH FROM (rf.retention_ends_at - now())) / 86400))::int AS retention_days_left
       FROM referrals rf
       JOIN users u ON u.id = rf.referrer_id
       JOIN candidates c ON c.id = rf.candidate_id
       JOIN jobs j ON j.id = rf.job_id
       LEFT JOIN applications a ON a.id = rf.application_id
      WHERE ($1::text IS NULL OR rf.reward_status = $1)
      ORDER BY rf.created_at DESC LIMIT 300`,
    [req.query.rewardStatus || null],
  );
  res.json({ referrals: rows });
});

const NEXT = {
  approve: { from: 'eligible', to: 'approved' },
  send_to_payroll: { from: 'approved', to: 'sent_to_payroll' },
  mark_paid: { from: 'sent_to_payroll', to: 'paid' },
  void: { from: null, to: 'void' },
};

const rewardSchema = z.object({
  action: z.enum(['approve', 'send_to_payroll', 'mark_paid', 'void']),
  reference: z.string().trim().max(200).optional(),
  reason: z.string().trim().max(1000).optional(),
});

/**
 * Paid exactly once: every transition is a guarded UPDATE on the expected current state,
 * so a double click or a retry can never pay a reward twice.
 */
referralsRouter.post('/:id/reward', requireRole('hr_admin'), validate(rewardSchema), async (req, res) => {
  const { action, reference, reason } = req.body;
  const step = NEXT[action];
  if (action === 'void' && !reason) throw badRequest('A reason is required to void a reward');
  const referral = await tx(async (db) => {
    const { rows } = await db.query(
      `UPDATE referrals SET reward_status = $2,
              reward_approved_by = CASE WHEN $2 = 'approved' THEN $4::uuid ELSE reward_approved_by END,
              reward_approved_at = CASE WHEN $2 = 'approved' THEN now() ELSE reward_approved_at END,
              payroll_sent_at = CASE WHEN $2 = 'sent_to_payroll' THEN now() ELSE payroll_sent_at END,
              paid_at = CASE WHEN $2 = 'paid' THEN now() ELSE paid_at END,
              payout_reference = COALESCE($5, payout_reference)
        WHERE id = $1
          AND ( ($3::text IS NOT NULL AND reward_status = $3)
             OR ($3::text IS NULL AND reward_status IN ('retention_pending','eligible','approved')) )
          AND status = 'active'
        RETURNING *`,
      [req.params.id, step.to, step.from, req.user.id, reference ?? null],
    );
    if (!rows[0]) {
      const { rows: cur } = await db.query('SELECT reward_status FROM referrals WHERE id = $1', [req.params.id]);
      if (!cur[0]) throw notFound('Referral not found');
      throw conflict(`Cannot ${action.replace('_', ' ')} a reward that is ${cur[0].reward_status.replace('_', ' ')}`);
    }
    await audit(db, req.user, `referral.reward_${step.to}`, 'referral', rows[0].id, {
      amount: rows[0].reward_amount, reference: reference ?? null, reason: reason ?? null,
    });
    if (step.to === 'paid' || step.to === 'approved') {
      await notify(db, {
        userId: rows[0].referrer_id,
        title: step.to === 'paid' ? 'Your referral reward has been paid' : 'Your referral reward was approved',
        link: '/referrals',
      });
    }
    return rows[0];
  });
  res.json({ referral });
});
