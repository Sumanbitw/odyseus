import { Router } from 'express';
import { z } from 'zod';
import { query, tx } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { notify, notifyCandidate, notifyRole } from '../lib/notify.js';
import {
  ACTIVE_STAGES, MANUAL_TRANSITIONS, assertCanManage, canManageApplication, loadApplicationContext, setStage,
} from '../lib/pipeline.js';
import { feedbackStatus, interviewsForApplication } from '../lib/interviews.js';
import { awardForApplication } from '../lib/referrals.js';
import { getSettings } from '../lib/settings.js';
import { profileInput, resumeInput, applyExtractedProfile, updateCandidateDetails, upsertCandidate, filledFromResume } from '../lib/candidates.js';
import {
  extractionFor, insertResumeFile, parseResumeBuffer, readUploadedResume, resumeUpload,
} from '../lib/resumes.js';

export const applicationsRouter = Router();
applicationsRouter.use(authenticate);

const LIST_SELECT = `
  SELECT a.id, a.job_id, a.candidate_id, a.source, a.stage, a.created_at, a.stage_changed_at, a.rejection_reason,
         c.name AS candidate_name, c.email AS candidate_email, c.headline,
         j.title AS job_title, j.department,
         ref_u.name AS referrer_name,
         (SELECT count(*) FROM interviews i WHERE i.application_id = a.id AND i.status <> 'cancelled') AS interview_count
    FROM applications a
    JOIN candidates c ON c.id = a.candidate_id
    JOIN jobs j ON j.id = a.job_id
    JOIN hiring_requests r ON r.id = j.request_id
    LEFT JOIN referrals rf ON rf.application_id = a.id AND rf.status = 'active'
    LEFT JOIN users ref_u ON ref_u.id = rf.referrer_id`;

/** Pipeline for HR Admin (everything) or a manager (their own jobs). */
applicationsRouter.get('/', requireRole('hr_admin', 'manager'), async (req, res) => {
  const { jobId, stage, q } = req.query;
  const { rows } = await query(
    `${LIST_SELECT}
      WHERE ($1::boolean OR r.requester_id = $2)
        AND ($3::uuid IS NULL OR a.job_id = $3)
        AND ($4::text IS NULL OR a.stage = $4)
        AND ($5::text IS NULL OR c.name ILIKE $5 OR c.email ILIKE $5)
      ORDER BY a.created_at DESC LIMIT 500`,
    [req.user.role === 'hr_admin', req.user.id, jobId || null, stage || null, q ? `%${q}%` : null],
  );
  res.json({ applications: rows });
});

/** A candidate's own applications (status, offer and next steps; never internal notes). */
applicationsRouter.get('/mine', requireRole('candidate'), async (req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.job_id, a.stage, a.created_at, a.stage_changed_at, j.title AS job_title, j.department, j.location,
            (SELECT row_to_json(o) FROM (
               SELECT id, salary, currency, joining_date, status, expires_at FROM offers
                WHERE application_id = a.id AND status IN ('sent','accepted') ORDER BY created_at DESC LIMIT 1) o) AS offer,
            COALESCE((SELECT json_agg(row_to_json(i) ORDER BY i.scheduled_at) FROM (
               SELECT id, round_name, mode, scheduled_at, duration_min, location, status FROM interviews
                WHERE application_id = a.id AND status <> 'cancelled') i), '[]') AS interviews,
            COALESCE((SELECT json_agg(row_to_json(o) ORDER BY o.category, o.title) FROM (
               SELECT id, category, title, status, document_name FROM onboarding_items
                WHERE application_id = a.id) o), '[]') AS onboarding
       FROM applications a
       JOIN candidates c ON c.id = a.candidate_id AND c.user_id = $1
       JOIN jobs j ON j.id = a.job_id
      ORDER BY a.created_at DESC`,
    [req.user.id],
  );
  res.json({ applications: rows });
});

/* ---------- create ---------- */

export const applySchema = z.object({
  coverNote: z.string().trim().max(4000).optional(),
  ...profileInput,
  ...resumeInput,
});

/** Candidate applies from the careers site. */
export async function applyToJob(req, res) {
  const b = req.body;
  const app = await tx(async (db) => {
    const { rows } = await db.query('SELECT * FROM jobs WHERE id = $1', [req.params.id]);
    const job = rows[0];
    if (!job || job.status !== 'active' || job.visibility !== 'public') throw notFound('This job is not open');
    if (!b.resumeFileId) throw badRequest('Upload your resume to apply');
    const { rows: cr } = await db.query('SELECT * FROM candidates WHERE user_id = $1', [req.user.id]);
    if (!cr[0]) throw badRequest('Candidate profile missing');
    const extracted = await extractionFor(db, b.resumeFileId, req.user.id);
    const candidate = await applyExtractedProfile(db, cr[0], extracted, {
      resumeFileId: b.resumeFileId, resumeUrl: b.resumeUrl,
    });
    const ins = await db
      .query(
        `INSERT INTO applications (job_id, candidate_id, source, cover_note, resume_url, resume_file_id)
         VALUES ($1,$2,'careers_site',$3,$4,$5) RETURNING *`,
        [job.id, candidate.id, b.coverNote ?? null, b.resumeUrl ?? candidate.resume_url, b.resumeFileId ?? null],
      )
      .catch((e) => {
        if (e.code === '23505') throw conflict('You have already applied to this job');
        throw e;
      });
    await audit(db, req.user, 'application.created', 'application', ins.rows[0].id, { source: 'careers_site' });
    await notify(db, { userId: req.user.id, title: `Application received: ${job.title}`, link: '/my-applications' });
    await notifyRole(db, 'hr_admin', {
      title: `New application: ${job.title}`, body: `${req.user.name} applied via the careers site.`, link: '/pipeline',
    });
    return ins.rows[0];
  });
  res.status(201).json({ application: app });
}
const sourceSchema = z.object({
  jobId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  ...profileInput,
  ...resumeInput,
});

/** HR Admin adds a sourced résumé to the same pipeline. */
applicationsRouter.post('/', requireRole('hr_admin'), validate(sourceSchema), async (req, res) => {
  const b = req.body;
  const result = await tx(async (db) => {
    const { rows } = await db.query('SELECT * FROM jobs WHERE id = $1', [b.jobId]);
    if (!rows[0] || !['active', 'paused'].includes(rows[0].status)) throw conflict('Job is not open for applications');
    const extracted = await extractionFor(db, b.resumeFileId, req.user.id);
    const { candidate, existed } = await upsertCandidate(db, b, extracted);
    const ins = await db
      .query(
        `INSERT INTO applications (job_id, candidate_id, source, resume_url, resume_file_id)
         VALUES ($1,$2,'sourced',$3,$4) RETURNING *`,
        [b.jobId, candidate.id, b.resumeUrl ?? candidate.resume_url, b.resumeFileId ?? candidate.resume_file_id],
      )
      .catch((e) => {
        if (e.code === '23505') throw conflict('This candidate is already in the pipeline for this job');
        throw e;
      });
    await audit(db, req.user, 'application.created', 'application', ins.rows[0].id, { source: 'sourced' });
    return { application: ins.rows[0], duplicateProfile: existed };
  });
  res.status(201).json(result);
});

/* ---------- detail ---------- */

applicationsRouter.get('/:id', async (req, res) => {
  const ctx = await loadApplicationContext(null, req.params.id);
  const user = req.user;

  // candidate: their own application, limited view
  if (user.role === 'candidate') {
    if (ctx.candidate_user_id !== user.id) throw notFound('Application not found');
    return res.json({ application: { id: ctx.id, stage: ctx.stage, jobTitle: ctx.job_title } });
  }

  const manage = canManageApplication(user, ctx);
  const interviews = await interviewsForApplication(null, ctx.id, user, { canReview: manage });
  const isPanelist = interviews.some((i) => i.isPanelist);
  if (!manage && !isPanelist) throw forbidden();

  const { rows: cand } = await query('SELECT * FROM candidates WHERE id = $1', [ctx.candidate_id]);
  const candidate = cand[0];
  const base = {
    id: ctx.id, stage: ctx.stage, source: ctx.source, createdAt: ctx.created_at, stageChangedAt: ctx.stage_changed_at,
    jobId: ctx.job_id, jobTitle: ctx.job_title, candidate, interviews,
    coverNote: ctx.cover_note,
    resumeUrl: ctx.resume_url || candidate.resume_url,
    resumeFileId: ctx.resume_file_id || candidate.resume_file_id,
  };
  if (!manage) {
    delete candidate.current_ctc;
    delete candidate.expected_ctc;
    delete candidate.notice_period;
  }
  if (!manage) return res.json({ application: base, canManage: false }); // interviewers: no offer, notes or history

  const offers = await query('SELECT * FROM offers WHERE application_id = $1 ORDER BY created_at DESC', [ctx.id]);
  const onboarding = await query('SELECT * FROM onboarding_items WHERE application_id = $1 ORDER BY category, title', [ctx.id]);
  const history = await query(
    `SELECT id, actor_name, action, details, created_at FROM audit_log
      WHERE entity_type = 'application' AND entity_id = $1 ORDER BY created_at, id`,
    [ctx.id],
  );
  const referral = await query(
    `SELECT rf.id, rf.status, rf.reward_status, u.name AS referrer_name FROM referrals rf
       JOIN users u ON u.id = rf.referrer_id WHERE rf.application_id = $1`,
    [ctx.id],
  );
  const feedback = await feedbackStatus(null, ctx.id);
  res.json({
    application: {
      ...base,
      screeningNotes: ctx.screening_notes,
      rejectionReason: ctx.rejection_reason,
      selectionExceptionReason: ctx.selection_exception_reason,
      joinedAt: ctx.joined_at,
      job: { id: ctx.job_id, title: ctx.job_title, openings: ctx.openings, filled: ctx.filled, requesterId: ctx.requester_id },
      salaryRange: { min: ctx.salary_min, max: ctx.salary_max, currency: ctx.request_currency },
      offers: offers.rows, onboarding: onboarding.rows, history: history.rows, referral: referral.rows[0] ?? null,
      feedback,
    },
    canManage: true,
    canAdmin: user.role === 'hr_admin',
  });
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  ...profileInput,
});

/** Recruiter corrects contact, compensation and notice details. */
applicationsRouter.patch('/:id/profile', requireRole('hr_admin', 'manager'), validate(profileSchema), async (req, res) => {
  const candidate = await tx(async (db) => {
    const ctx = await loadApplicationContext(db, req.params.id);
    assertCanManage(req.user, ctx);
    const { rows } = await db.query('SELECT * FROM candidates WHERE id = $1 FOR UPDATE', [ctx.candidate_id]);
    const updated = await updateCandidateDetails(db, rows[0], req.body);
    await audit(db, req.user, 'candidate.updated', 'application', ctx.id, { email: updated.email });
    return updated;
  });
  res.json({ candidate });
});

/** Store an uploaded résumé on this application and fill any empty profile fields from it. */
applicationsRouter.post('/:id/resume', requireRole('hr_admin', 'manager'), resumeUpload, async (req, res) => {
  const file = readUploadedResume(req.file);
  const extracted = await parseResumeBuffer(file.buffer, file.fileName, file.mime);
  const result = await tx(async (db) => {
    const ctx = await loadApplicationContext(db, req.params.id);
    assertCanManage(req.user, ctx);
    const saved = await insertResumeFile(db, {
      fileName: file.fileName, mime: file.mime, bytes: file.buffer, uploadedBy: req.user.id,
    });
    const { rows } = await db.query('SELECT * FROM candidates WHERE id = $1 FOR UPDATE', [ctx.candidate_id]);
    const { patch, filled } = filledFromResume(rows[0], extracted);
    const sets = ['resume_file_id = $2'];
    const params = [rows[0].id, saved.id];
    let n = 3;
    for (const [column, value] of Object.entries(patch)) {
      sets.push(`${column} = $${n}`);
      params.push(value);
      n += 1;
    }
    await db.query(`UPDATE candidates SET ${sets.join(', ')} WHERE id = $1`, params);
    await db.query('UPDATE applications SET resume_file_id = $2 WHERE id = $1', [ctx.id, saved.id]);
    await audit(db, req.user, 'candidate.resume_uploaded', 'application', ctx.id, { fileName: saved.fileName, filled });
    return { resumeFileId: saved.id, fileName: saved.fileName, filled };
  });
  res.json(result);
});

/* ---------- stage moves ---------- */

const stageSchema = z.object({
  stage: z.enum(['screening', 'shortlisted', 'rejected', 'pre_boarding']),
  reason: z.string().trim().max(2000).optional(),
  notes: z.string().trim().max(4000).optional(),
});

applicationsRouter.post('/:id/stage', requireRole('hr_admin', 'manager'), validate(stageSchema), async (req, res) => {
  const { stage, reason, notes } = req.body;
  const out = await tx(async (db) => {
    const ctx = await loadApplicationContext(db, req.params.id);
    assertCanManage(req.user, ctx);
    // managers may only decline candidates who reached the interview stage or later
    if (req.user.role === 'manager' && !(stage === 'rejected' && ['interview', 'selected'].includes(ctx.stage))) {
      throw forbidden('Managers can only decline candidates in interview or selected');
    }
    const allowed = MANUAL_TRANSITIONS[ctx.stage] || [];
    if (!allowed.includes(stage)) throw conflict(`Cannot move from ${ctx.stage} to ${stage}`);
    if (stage === 'rejected' && !reason) throw badRequest('A reason is required to reject a candidate');

    const updated = await setStage(db, ctx.id, stage, { rejectionReason: stage === 'rejected' ? reason : null });
    if (notes) await db.query('UPDATE applications SET screening_notes = $2 WHERE id = $1', [ctx.id, notes]);
    await audit(db, req.user, `application.${stage}`, 'application', ctx.id, { from: ctx.stage, reason: reason ?? null });
    if (stage === 'shortlisted') await awardForApplication(db, ctx.id, 'shortlisted');
    if (stage === 'rejected') {
      await db.query(
        `UPDATE offers SET status = 'withdrawn' WHERE application_id = $1 AND status IN ('pending_manager','pending_hr','sent')`,
        [ctx.id],
      );
    }
    const copy = {
      screening: 'Your application is being reviewed',
      shortlisted: 'You have been shortlisted',
      rejected: 'An update on your application',
      pre_boarding: 'Welcome aboard: pre-boarding has started',
    }[stage];
    await notifyCandidate(db, ctx.candidate_id, { title: `${copy}: ${ctx.job_title}`, link: '/my-applications' });
    return updated;
  });
  res.json({ application: out });
});

/** Select once all feedback is in. Selecting early needs a recorded exception reason. */
applicationsRouter.post(
  '/:id/select',
  requireRole('hr_admin', 'manager'),
  validate(z.object({ exceptionReason: z.string().trim().min(3).max(2000).optional() })),
  async (req, res) => {
    const out = await tx(async (db) => {
      const ctx = await loadApplicationContext(db, req.params.id);
      assertCanManage(req.user, ctx);
      if (ctx.stage !== 'interview') throw conflict('Only candidates in the interview stage can be selected');
      const fb = await feedbackStatus(db, ctx.id);
      if (!fb.complete && !req.body.exceptionReason) {
        throw conflict(
          fb.interviews === 0
            ? 'No interviews have taken place yet. Record an exception reason to select anyway.'
            : `${fb.pending} interview(s) still have pending feedback. Record an exception reason to select anyway.`,
          { code: 'FEEDBACK_PENDING', ...fb },
        );
      }
      const updated = await setStage(db, ctx.id, 'selected');
      if (!fb.complete) {
        await db.query('UPDATE applications SET selection_exception_reason = $2 WHERE id = $1', [
          ctx.id, req.body.exceptionReason,
        ]);
      }
      await audit(db, req.user, 'application.selected', 'application', ctx.id, {
        exceptionReason: req.body.exceptionReason ?? null,
      });
      await notifyRole(db, 'hr_admin', {
        title: `Candidate selected: ${ctx.candidate_name}`,
        body: `${ctx.job_title}. Ready for an offer.`,
        link: `/pipeline/${ctx.id}`,
      });
      return updated;
    });
    res.json({ application: out });
  },
);

/** Candidate withdraws before an offer is accepted. */
applicationsRouter.post('/:id/withdraw', requireRole('candidate'), async (req, res) => {
  await tx(async (db) => {
    const ctx = await loadApplicationContext(db, req.params.id);
    if (ctx.candidate_user_id !== req.user.id) throw notFound('Application not found');
    if (!['applied', 'screening', 'shortlisted', 'interview', 'selected', 'offered'].includes(ctx.stage)) {
      throw conflict('This application can no longer be withdrawn');
    }
    await setStage(db, ctx.id, 'withdrawn');
    await db.query(
      `UPDATE offers SET status = 'withdrawn' WHERE application_id = $1 AND status IN ('pending_manager','pending_hr','sent')`,
      [ctx.id],
    );
    await db.query(`UPDATE interviews SET status = 'cancelled' WHERE application_id = $1 AND status = 'scheduled'`, [ctx.id]);
    await audit(db, req.user, 'application.withdrawn', 'application', ctx.id, {});
  });
  res.json({ ok: true });
});

/** Confirm joining: the vacancy fills itself and the job closes when every seat is filled. */
applicationsRouter.post(
  '/:id/join',
  requireRole('hr_admin'),
  validate(z.object({ force: z.boolean().optional() })),
  async (req, res) => {
    const out = await tx(async (db) => {
      const ctx = await loadApplicationContext(db, req.params.id);
      if (ctx.stage !== 'pre_boarding') throw conflict('Candidate must be in pre-boarding to confirm joining');
      const { rows: open } = await db.query(
        `SELECT count(*) AS n FROM onboarding_items WHERE application_id = $1 AND status <> 'done'`,
        [ctx.id],
      );
      if (open[0].n > 0 && !req.body.force) {
        throw conflict(`${open[0].n} pre-boarding item(s) are still open`, { code: 'CHECKLIST_OPEN', open: open[0].n });
      }
      const { rows } = await db.query(
        `UPDATE applications SET stage = 'joined', stage_changed_at = now(), joined_at = now()
          WHERE id = $1 AND stage = 'pre_boarding' RETURNING *`,
        [ctx.id],
      );
      const { rows: job } = await db.query(
        `UPDATE jobs SET filled = filled + 1,
            status = CASE WHEN filled + 1 >= openings THEN 'closed' ELSE status END,
            closed_at = CASE WHEN filled + 1 >= openings THEN now() ELSE closed_at END
          WHERE id = $1 RETURNING status, filled, openings`,
        [ctx.job_id],
      );
      // referral: hired points + start the retention countdown (90 days by default, set by HR)
      const { rows: rf } = await db.query(
        "SELECT id FROM referrals WHERE application_id = $1 AND status = 'active'", [ctx.id],
      );
      if (rf[0]) {
        const s = await getSettings(db);
        await awardForApplication(db, ctx.id, 'hired');
        await db.query(
          `UPDATE referrals SET reward_status = 'retention_pending', reward_amount = $2,
                  retention_ends_at = now() + ($3 || ' days')::interval WHERE id = $1`,
          [rf[0].id, s.referral_reward_amount, String(s.referral_retention_days)],
        );
        await audit(db, req.user, 'referral.retention_started', 'referral', rf[0].id, {
          days: s.referral_retention_days,
        });
      }
      await audit(db, req.user, 'application.joined', 'application', ctx.id, {
        jobFilled: job[0].filled, jobOpenings: job[0].openings, jobStatus: job[0].status,
      });
      await notifyCandidate(db, ctx.candidate_id, { title: `Welcome to the team! (${ctx.job_title})` });
      return { application: rows[0], job: job[0] };
    });
    res.json(out);
  },
);

export { ACTIVE_STAGES };
