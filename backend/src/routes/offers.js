import { Router } from 'express';
import { z } from 'zod';
import { query, tx } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { notify, notifyCandidate, notifyRole } from '../lib/notify.js';
import { DEFAULT_ONBOARDING, assertCanManage, loadApplicationContext, setStage } from '../lib/pipeline.js';
import { getSettings } from '../lib/settings.js';

export const offersRouter = Router();
offersRouter.use(authenticate);

const OFFER_SELECT = `
  SELECT o.*, a.job_id, a.candidate_id, c.name AS candidate_name, j.title AS job_title,
         r.requester_id, rq.name AS manager_name, r.salary_min, r.salary_max,
         mu.name AS manager_approved_by_name, hu.name AS hr_approved_by_name
    FROM offers o
    JOIN applications a ON a.id = o.application_id
    JOIN candidates c ON c.id = a.candidate_id
    JOIN jobs j ON j.id = a.job_id
    JOIN hiring_requests r ON r.id = j.request_id
    JOIN users rq ON rq.id = r.requester_id
    LEFT JOIN users mu ON mu.id = o.manager_approved_by
    LEFT JOIN users hu ON hu.id = o.hr_approved_by`;

/** Offers that expired are closed and the candidate returns to "selected". */
export async function expireOffers(db) {
  const conn = db || { query };
  const { rows } = await conn.query(
    `UPDATE offers SET status = 'expired' WHERE status = 'sent' AND expires_at < now()
      RETURNING id, application_id`,
  );
  for (const o of rows) {
    await conn.query(`UPDATE applications SET stage = 'selected', stage_changed_at = now()
                       WHERE id = $1 AND stage = 'offered'`, [o.application_id]);
    await audit(conn, null, 'offer.expired', 'application', o.application_id, { offerId: o.id });
  }
  return rows.length;
}

offersRouter.get('/', requireRole('hr_admin', 'manager'), async (req, res) => {
  await expireOffers();
  const { rows } = await query(
    `${OFFER_SELECT}
      WHERE ($1::boolean OR r.requester_id = $2) AND ($3::text IS NULL OR o.status = $3)
      ORDER BY o.created_at DESC LIMIT 300`,
    [req.user.role === 'hr_admin', req.user.id, req.query.status || null],
  );
  res.json({ offers: rows });
});

const createSchema = z.object({
  applicationId: z.string().uuid(),
  salary: z.number().positive().max(100_000_000),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  exceptionReason: z.string().trim().min(3).max(2000).optional(),
});

/** Draft the offer for a selected candidate. Starts the two-key approval. */
offersRouter.post('/', requireRole('hr_admin', 'manager'), validate(createSchema), async (req, res) => {
  const b = req.body;
  const offer = await tx(async (db) => {
    const ctx = await loadApplicationContext(db, b.applicationId);
    assertCanManage(req.user, ctx);
    if (ctx.stage !== 'selected') throw conflict('Only selected candidates can receive an offer');
    const outOfRange = ctx.salary_max != null && b.salary > ctx.salary_max;
    if (outOfRange && !b.exceptionReason) {
      throw conflict(`Offer exceeds the approved salary range (max ${ctx.salary_max}). Record an exception reason.`, {
        code: 'OUT_OF_RANGE',
      });
    }
    // if the hiring manager drafts it, their key is given straight away
    const managerKey = req.user.role === 'manager' && ctx.requester_id === req.user.id;
    const { rows } = await db.query(
      `INSERT INTO offers (application_id, salary, currency, joining_date, exception_reason, status,
                           manager_approved_by, manager_approved_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [ctx.id, b.salary, b.currency ?? ctx.request_currency ?? 'USD', b.joiningDate ?? null,
        outOfRange ? b.exceptionReason : null, managerKey ? 'pending_hr' : 'pending_manager',
        managerKey ? req.user.id : null, managerKey ? new Date() : null, req.user.id],
    );
    await setStage(db, ctx.id, 'offered');
    await audit(db, req.user, 'offer.drafted', 'application', ctx.id, { offerId: rows[0].id, salary: b.salary });
    if (managerKey) {
      await notifyRole(db, 'hr_admin', { title: `Offer awaiting HR sign-off: ${ctx.candidate_name}`, link: '/offers' });
    } else {
      await notify(db, { userId: ctx.requester_id, title: `Offer awaiting your approval: ${ctx.candidate_name}`, link: '/offers' });
    }
    return rows[0];
  });
  res.status(201).json({ offer });
});

const decisionSchema = z
  .object({ decision: z.enum(['approve', 'reject']), reason: z.string().trim().max(2000).optional() })
  .refine((v) => v.decision === 'approve' || (v.reason && v.reason.length >= 3), {
    message: 'A reason is required to reject', path: ['reason'],
  });

async function loadOffer(db, id) {
  const { rows } = await db.query(`${OFFER_SELECT} WHERE o.id = $1 FOR UPDATE OF o`, [id]);
  if (!rows[0]) throw notFound('Offer not found');
  return rows[0];
}

async function rejectOffer(db, offer, user, reason) {
  await db.query(`UPDATE offers SET status = 'rejected', rejected_reason = $2 WHERE id = $1`, [offer.id, reason]);
  await db.query(`UPDATE applications SET stage = 'selected', stage_changed_at = now() WHERE id = $1`, [offer.application_id]);
  await audit(db, user, 'offer.rejected', 'application', offer.application_id, { offerId: offer.id, reason });
  await notify(db, { userId: offer.created_by, title: `Offer returned: ${offer.candidate_name}`, body: reason, link: '/offers' });
}

/** Key one: the hiring manager approves. */
offersRouter.post('/:id/manager-approval', requireRole('manager', 'hr_admin'), validate(decisionSchema), async (req, res) => {
  const { decision, reason } = req.body;
  await tx(async (db) => {
    const offer = await loadOffer(db, req.params.id);
    if (offer.requester_id !== req.user.id) throw forbidden('Only the hiring manager can give this approval');
    if (offer.status !== 'pending_manager') throw conflict('This offer is not waiting for manager approval');
    if (decision === 'reject') return rejectOffer(db, offer, req.user, reason);
    await db.query(
      `UPDATE offers SET status = 'pending_hr', manager_approved_by = $2, manager_approved_at = now() WHERE id = $1`,
      [offer.id, req.user.id],
    );
    await audit(db, req.user, 'offer.manager_approved', 'application', offer.application_id, { offerId: offer.id });
    await notifyRole(db, 'hr_admin', { title: `Offer awaiting HR sign-off: ${offer.candidate_name}`, link: '/offers' });
  });
  res.json({ offer: await loadOffer({ query }, req.params.id) });
});

/** Key two: HR Admin signs off the budget. Must be a different person from key one. */
offersRouter.post('/:id/hr-approval', requireRole('hr_admin'), validate(decisionSchema), async (req, res) => {
  const { decision, reason } = req.body;
  await tx(async (db) => {
    const offer = await loadOffer(db, req.params.id);
    if (offer.status !== 'pending_hr') throw conflict('This offer is not waiting for HR sign-off');
    if (offer.manager_approved_by === req.user.id) throw forbidden('The two approvals must come from different people');
    if (decision === 'reject') return rejectOffer(db, offer, req.user, reason);
    const s = await getSettings(db);
    await db.query(
      `UPDATE offers SET status = 'sent', hr_approved_by = $2, hr_approved_at = now(), sent_at = now(),
              expires_at = now() + ($3 || ' days')::interval WHERE id = $1`,
      [offer.id, req.user.id, String(s.offer_expiry_days)],
    );
    await audit(db, req.user, 'offer.sent', 'application', offer.application_id, { offerId: offer.id });
    await notifyCandidate(db, offer.candidate_id, {
      title: `You have an offer: ${offer.job_title}`,
      body: `Please respond within ${s.offer_expiry_days} days.`,
      link: '/my-applications',
    });
  });
  res.json({ offer: await loadOffer({ query }, req.params.id) });
});

/** HR Admin pulls an offer back before it is accepted. */
offersRouter.post('/:id/withdraw', requireRole('hr_admin'), async (req, res) => {
  await tx(async (db) => {
    const offer = await loadOffer(db, req.params.id);
    if (!['pending_manager', 'pending_hr', 'sent'].includes(offer.status)) throw conflict('This offer can no longer be withdrawn');
    await db.query(`UPDATE offers SET status = 'withdrawn' WHERE id = $1`, [offer.id]);
    await db.query(`UPDATE applications SET stage = 'selected', stage_changed_at = now() WHERE id = $1`, [offer.application_id]);
    await audit(db, req.user, 'offer.withdrawn', 'application', offer.application_id, { offerId: offer.id });
  });
  res.json({ ok: true });
});

/** The candidate accepts or declines online. */
offersRouter.post(
  '/:id/respond',
  requireRole('candidate'),
  validate(z.object({ decision: z.enum(['accept', 'decline']), reason: z.string().trim().max(2000).optional() })),
  async (req, res) => {
    const { decision, reason } = req.body;
    const out = await tx(async (db) => {
      const offer = await loadOffer(db, req.params.id);
      const { rows: own } = await db.query('SELECT 1 FROM candidates WHERE id = $1 AND user_id = $2', [offer.candidate_id, req.user.id]);
      if (!own.length) throw notFound('Offer not found');
      if (offer.status !== 'sent') throw conflict('This offer is no longer open');
      if (new Date(offer.expires_at) < new Date()) {
        await expireOffers(db);
        throw conflict('This offer has expired');
      }
      if (decision === 'accept') {
        await db.query(`UPDATE offers SET status = 'accepted', responded_at = now() WHERE id = $1`, [offer.id]);
        await setStage(db, offer.application_id, 'accepted');
        for (const [category, title] of DEFAULT_ONBOARDING) {
          await db.query('INSERT INTO onboarding_items (application_id, category, title) VALUES ($1,$2,$3)', [
            offer.application_id, category, title,
          ]);
        }
        await audit(db, req.user, 'offer.accepted', 'application', offer.application_id, { offerId: offer.id });
        await notifyRole(db, 'hr_admin', { title: `Offer accepted: ${offer.candidate_name}`, body: offer.job_title, link: `/pipeline/${offer.application_id}` });
        await notify(db, { userId: offer.requester_id, title: `Offer accepted: ${offer.candidate_name}`, link: '/offers' });
      } else {
        await db.query(`UPDATE offers SET status = 'declined', responded_at = now(), decline_reason = $2 WHERE id = $1`, [offer.id, reason ?? null]);
        await setStage(db, offer.application_id, 'rejected', { rejectionReason: `Offer declined${reason ? `: ${reason}` : ''}` });
        await audit(db, req.user, 'offer.declined', 'application', offer.application_id, { offerId: offer.id, reason: reason ?? null });
        await notifyRole(db, 'hr_admin', { title: `Offer declined: ${offer.candidate_name}`, body: reason, link: `/pipeline/${offer.application_id}` });
      }
      return decision;
    });
    res.json({ ok: true, decision: out });
  },
);

export { badRequest };
