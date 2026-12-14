import { Router } from 'express';
import { z } from 'zod';
import { query, tx } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { notify, notifyCandidate } from '../lib/notify.js';
import { loadApplicationContext, canManageApplication, setStage } from '../lib/pipeline.js';
import { interviewsForApplication, renderInvite } from '../lib/interviews.js';
import { awardForApplication } from '../lib/referrals.js';

export const interviewsRouter = Router();
interviewsRouter.use(authenticate);

/** Interviews I am on the panel for (any staff role). */
interviewsRouter.get('/mine', requireRole('hr_admin', 'manager', 'employee'), async (req, res) => {
  const { rows } = await query(
    `SELECT i.id, i.application_id, i.round_name, i.mode, i.scheduled_at, i.duration_min, i.location, i.status,
            c.name AS candidate_name, j.title AS job_title,
            EXISTS (SELECT 1 FROM scorecards s WHERE s.interview_id = i.id AND s.interviewer_id = $1) AS my_submitted
       FROM interview_panel p
       JOIN interviews i ON i.id = p.interview_id
       JOIN applications a ON a.id = i.application_id
       JOIN candidates c ON c.id = a.candidate_id
       JOIN jobs j ON j.id = a.job_id
      WHERE p.user_id = $1 AND i.status <> 'cancelled'
      ORDER BY my_submitted, i.scheduled_at`,
    [req.user.id],
  );
  res.json({ interviews: rows });
});

/** All interviews for HR Admin (calendar view). */
interviewsRouter.get('/', requireRole('hr_admin'), async (req, res) => {
  const { rows } = await query(
    `SELECT i.*, c.name AS candidate_name, j.title AS job_title,
            (SELECT count(*) FROM interview_panel p WHERE p.interview_id = i.id) AS panel_size,
            (SELECT count(*) FROM scorecards s WHERE s.interview_id = i.id) AS submitted_count
       FROM interviews i
       JOIN applications a ON a.id = i.application_id
       JOIN candidates c ON c.id = a.candidate_id
       JOIN jobs j ON j.id = a.job_id
      WHERE ($1::text IS NULL OR i.status = $1)
      ORDER BY i.scheduled_at DESC LIMIT 300`,
    [req.query.status || null],
  );
  res.json({ interviews: rows });
});

const bookingSchema = z.object({
  applicationId: z.string().uuid(),
  roundName: z.string().trim().min(2).max(120),
  mode: z.enum(['google_meet', 'zoom', 'in_person']),
  scheduledAt: z.string().datetime({ offset: true }),
  durationMin: z.number().int().min(10).max(480).default(45),
  location: z.string().trim().max(300).optional(),
  panelIds: z.array(z.string().uuid()).min(1, 'Choose at least one interviewer').max(10),
});

/** "Invite previewed before sending". */
interviewsRouter.post('/preview', requireRole('hr_admin'), validate(bookingSchema), async (req, res) => {
  const ctx = await loadApplicationContext(null, req.body.applicationId);
  res.json({
    invite: renderInvite({ ...req.body, candidateName: ctx.candidate_name, jobTitle: ctx.job_title }),
    to: ctx.candidate_email,
  });
});

interviewsRouter.post('/', requireRole('hr_admin'), validate(bookingSchema), async (req, res) => {
  const b = req.body;
  if (new Date(b.scheduledAt) < new Date()) throw badRequest('Choose a time in the future');
  const interview = await tx(async (db) => {
    const ctx = await loadApplicationContext(db, b.applicationId);
    if (!['shortlisted', 'interview'].includes(ctx.stage)) {
      throw conflict('Shortlist the candidate before booking interviews');
    }
    const { rows: people } = await db.query(
      `SELECT id, name FROM users WHERE id = ANY($1) AND role <> 'candidate' AND active`,
      [b.panelIds],
    );
    if (people.length !== new Set(b.panelIds).size) throw badRequest('One or more interviewers are not valid staff');
    const { rows } = await db.query(
      `INSERT INTO interviews (application_id, round_name, mode, scheduled_at, duration_min, location, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [ctx.id, b.roundName, b.mode, b.scheduledAt, b.durationMin, b.location ?? null, req.user.id],
    );
    for (const p of people) {
      await db.query('INSERT INTO interview_panel (interview_id, user_id) VALUES ($1, $2)', [rows[0].id, p.id]);
      await notify(db, {
        userId: p.id,
        title: `Interview: ${ctx.candidate_name} (${b.roundName})`,
        body: `${ctx.job_title}, ${new Date(b.scheduledAt).toUTCString()}`,
        link: '/my-interviews',
      });
    }
    if (ctx.stage === 'shortlisted') await setStage(db, ctx.id, 'interview');
    await awardForApplication(db, ctx.id, 'interviewed');
    const invite = renderInvite({ ...b, candidateName: ctx.candidate_name, jobTitle: ctx.job_title });
    await notifyCandidate(db, ctx.candidate_id, { title: invite.subject, body: invite.body, link: '/my-applications' });
    await audit(db, req.user, 'interview.scheduled', 'application', ctx.id, {
      interviewId: rows[0].id, round: b.roundName, mode: b.mode,
    });
    return rows[0];
  });
  res.status(201).json({ interview });
});

const patchSchema = z.object({
  scheduledAt: z.string().datetime({ offset: true }).optional(),
  location: z.string().trim().max(300).optional(),
  status: z.enum(['cancelled']).optional(),
});

interviewsRouter.patch('/:id', requireRole('hr_admin'), validate(patchSchema), async (req, res) => {
  const b = req.body;
  const { rows } = await query(
    `UPDATE interviews SET scheduled_at = COALESCE($2, scheduled_at), location = COALESCE($3, location),
            status = COALESCE($4, status), reminded_at = CASE WHEN $2::timestamptz IS NOT NULL THEN NULL ELSE reminded_at END
      WHERE id = $1 AND status = 'scheduled' RETURNING *`,
    [req.params.id, b.scheduledAt ?? null, b.location ?? null, b.status ?? null],
  );
  if (!rows[0]) throw notFound('Interview not found or no longer scheduled');
  await audit(null, req.user, b.status === 'cancelled' ? 'interview.cancelled' : 'interview.rescheduled',
    'application', rows[0].application_id, { interviewId: rows[0].id });
  res.json({ interview: rows[0] });
});

/** Everything an interviewer needs for one interview, with fair-feedback rules applied. */
interviewsRouter.get('/:id', async (req, res) => {
  const { rows } = await query('SELECT application_id FROM interviews WHERE id = $1', [req.params.id]);
  if (!rows[0]) throw notFound('Interview not found');
  const ctx = await loadApplicationContext(null, rows[0].application_id);
  const list = await interviewsForApplication(null, ctx.id, req.user, { canReview: canManageApplication(req.user, ctx) });
  const interview = list.find((i) => i.id === req.params.id);
  if (!interview.isPanelist && !canManageApplication(req.user, ctx)) throw forbidden();
  const { rows: cand } = await query(
    'SELECT name, email, headline, resume_url, resume_file_id FROM candidates WHERE id = $1',
    [ctx.candidate_id],
  );
  res.json({
    interview,
    candidate: {
      ...cand[0],
      resume_url: ctx.resume_url || cand[0].resume_url,
      resume_file_id: ctx.resume_file_id || cand[0].resume_file_id,
    },
    jobTitle: ctx.job_title,
  });
});

const scorecardSchema = z.object({
  rating: z.number().int().min(1).max(5),
  recommendation: z.enum(['strong_yes', 'yes', 'no', 'strong_no']),
  strengths: z.string().trim().max(4000).optional(),
  concerns: z.string().trim().max(4000).optional(),
});

/** Each interviewer scores once, independently. */
interviewsRouter.post('/:id/scorecard', validate(scorecardSchema), async (req, res) => {
  const b = req.body;
  await tx(async (db) => {
    const { rows } = await db.query(
      `SELECT i.*, EXISTS (SELECT 1 FROM interview_panel p WHERE p.interview_id = i.id AND p.user_id = $2) AS on_panel
         FROM interviews i WHERE i.id = $1 FOR UPDATE`,
      [req.params.id, req.user.id],
    );
    const iv = rows[0];
    if (!iv) throw notFound('Interview not found');
    if (!iv.on_panel) throw forbidden('You are not on this interview panel');
    if (iv.status === 'cancelled') throw conflict('This interview was cancelled');
    const ins = await db.query(
      `INSERT INTO scorecards (interview_id, interviewer_id, rating, recommendation, strengths, concerns)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (interview_id, interviewer_id) DO NOTHING RETURNING id`,
      [iv.id, req.user.id, b.rating, b.recommendation, b.strengths ?? null, b.concerns ?? null],
    );
    if (!ins.rowCount) throw conflict('You have already submitted your scorecard');
    await audit(db, req.user, 'scorecard.submitted', 'application', iv.application_id, { interviewId: iv.id });
    const { rows: counts } = await db.query(
      `SELECT (SELECT count(*) FROM interview_panel WHERE interview_id = $1) AS panel,
              (SELECT count(*) FROM scorecards WHERE interview_id = $1) AS cards`,
      [iv.id],
    );
    if (counts[0].cards >= counts[0].panel) {
      await db.query(`UPDATE interviews SET status = 'completed' WHERE id = $1`, [iv.id]);
      await notify(db, {
        userId: iv.created_by, title: 'All interview feedback is in', link: `/pipeline/${iv.application_id}`,
      });
    }
  });
  const ctx = await loadApplicationContext(null, (await query('SELECT application_id FROM interviews WHERE id = $1', [req.params.id])).rows[0].application_id);
  const list = await interviewsForApplication(null, ctx.id, req.user, { canReview: canManageApplication(req.user, ctx) });
  res.status(201).json({ interview: list.find((i) => i.id === req.params.id) });
});
