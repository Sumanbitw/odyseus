import { query } from '../db/pool.js';
import { forbidden, notFound } from './errors.js';

/** Allowed manual stage moves (the rest happen through interviews / offers / joining). */
export const MANUAL_TRANSITIONS = {
  applied: ['screening', 'shortlisted', 'rejected'],
  screening: ['shortlisted', 'rejected'],
  shortlisted: ['rejected'],
  interview: ['rejected'],
  selected: ['rejected'],
  accepted: ['pre_boarding'],
};

export const ACTIVE_STAGES = [
  'applied', 'screening', 'shortlisted', 'interview', 'selected', 'offered', 'accepted', 'pre_boarding',
];

export const DEFAULT_ONBOARDING = [
  ['document', 'Government ID'],
  ['document', 'Education certificates'],
  ['document', 'Signed offer letter'],
  ['verification', 'Background verification'],
  ['equipment', 'Laptop and equipment'],
  ['accounts', 'Email and system accounts'],
];

/** Application + candidate + job + the manager who raised the request. */
export async function loadApplicationContext(db, id) {
  const { rows } = await (db || { query }).query(
    `SELECT a.*, c.name AS candidate_name, c.email AS candidate_email, c.user_id AS candidate_user_id,
            j.title AS job_title, j.status AS job_status, j.openings, j.filled, j.request_id,
            r.requester_id, r.salary_min, r.salary_max, r.currency AS request_currency, r.title AS request_title
       FROM applications a
       JOIN candidates c ON c.id = a.candidate_id
       JOIN jobs j ON j.id = a.job_id
       JOIN hiring_requests r ON r.id = j.request_id
      WHERE a.id = $1`,
    [id],
  );
  if (!rows[0]) throw notFound('Application not found');
  return rows[0];
}

/** HR Admin, or the manager who raised the hiring request. */
export const canManageApplication = (user, ctx) =>
  user.role === 'hr_admin' || (user.role === 'manager' && ctx.requester_id === user.id);

export function assertCanManage(user, ctx) {
  if (!canManageApplication(user, ctx)) throw forbidden();
}

export async function setStage(db, applicationId, stage, extra = {}) {
  const { rows } = await db.query(
    `UPDATE applications
        SET stage = $2, stage_changed_at = now(),
            rejection_reason = COALESCE($3, rejection_reason)
      WHERE id = $1 RETURNING *`,
    [applicationId, stage, extra.rejectionReason ?? null],
  );
  return rows[0];
}
