import { query } from '../db/pool.js';
import { audit } from './audit.js';
import { notify } from './notify.js';

/** "Points reward quality, not volume" */
export const POINTS = { accepted: 10, shortlisted: 25, interviewed: 40, hired: 200, stayed_on: 150 };

/** Talent levels to climb */
export const LEVELS = [
  { name: 'Spotter', min: 0 },
  { name: 'Scout', min: 100 },
  { name: 'Champion', min: 400 },
  { name: 'Ambassador', min: 1000 },
];

export function levelFor(points) {
  let idx = 0;
  LEVELS.forEach((l, i) => {
    if (points >= l.min) idx = i;
  });
  const next = LEVELS[idx + 1] || null;
  return {
    level: LEVELS[idx].name,
    nextLevel: next?.name ?? null,
    pointsToNext: next ? next.min - points : 0,
    progress: next ? (points - LEVELS[idx].min) / (next.min - LEVELS[idx].min) : 1,
  };
}

/** Award a milestone once per referral (idempotent). Returns true when points were newly granted. */
export async function awardPoints(db, referralId, event) {
  const conn = db || { query };
  const { rows } = await conn.query(
    `INSERT INTO point_events (user_id, referral_id, event, points)
     SELECT referrer_id, id, $2, $3 FROM referrals WHERE id = $1 AND status = 'active'
     ON CONFLICT (referral_id, event) DO NOTHING
     RETURNING user_id`,
    [referralId, event, POINTS[event]],
  );
  if (!rows[0]) return false;
  await notify(conn, {
    userId: rows[0].user_id,
    title: `+${POINTS[event]} referral points`,
    body: `Your referral reached: ${event.replace('_', ' ')}.`,
    link: '/referrals',
  });
  return true;
}

/** Award points for the referral attached to an application, if there is one. */
export async function awardForApplication(db, applicationId, event) {
  const conn = db || { query };
  const { rows } = await conn.query(
    "SELECT id FROM referrals WHERE application_id = $1 AND status = 'active'",
    [applicationId],
  );
  if (rows[0]) await awardPoints(conn, rows[0].id, event);
}

/**
 * Referrals whose retention window has passed become eligible for payout (and earn the "stayed on" points).
 * Runs on a timer and lazily before HR / employee referral views.
 */
export async function promoteRetention(db) {
  const conn = db || { query };
  const { rows } = await conn.query(
    `UPDATE referrals SET reward_status = 'eligible'
     WHERE reward_status = 'retention_pending' AND retention_ends_at <= now()
     RETURNING id, referrer_id`,
  );
  for (const r of rows) {
    await awardPoints(conn, r.id, 'stayed_on');
    await audit(conn, null, 'referral.reward_eligible', 'referral', r.id, {});
  }
  return rows.length;
}
