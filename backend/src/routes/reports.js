import { Router } from 'express';
import { query } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { promoteRetention } from '../lib/referrals.js';

export const reportsRouter = Router();
reportsRouter.use(authenticate, requireRole('hr_admin'));

const FUNNEL = ['applied', 'screening', 'shortlisted', 'interview', 'selected', 'offered', 'accepted', 'pre_boarding', 'joined'];

/** Live reports for HR Admin: answers, not spreadsheets. */
reportsRouter.get('/overview', async (_req, res) => {
  await promoteRetention();
  const counts = await query(`SELECT
        (SELECT count(*) FROM hiring_requests WHERE status = 'pending_approval') AS pending_requests,
        (SELECT count(*) FROM jobs WHERE status = 'active') AS active_jobs,
        (SELECT count(*) FROM applications WHERE stage NOT IN ('rejected','withdrawn','joined')) AS active_candidates,
        (SELECT count(*) FROM offers WHERE status IN ('pending_manager','pending_hr')) AS offers_awaiting_approval,
        (SELECT count(*) FROM interviews WHERE status = 'scheduled' AND scheduled_at >= now()) AS upcoming_interviews,
        (SELECT count(*) FROM referrals WHERE reward_status = 'eligible') AS rewards_to_approve`);
  const stages = await query('SELECT stage, count(*) AS n FROM applications GROUP BY stage');
  const sources = await query(`SELECT source, count(*) AS applications,
                  count(*) FILTER (WHERE stage = 'joined') AS hires
             FROM applications GROUP BY source ORDER BY applications DESC`);
  const time = await query(`SELECT COALESCE(round(avg(EXTRACT(EPOCH FROM (joined_at - created_at)) / 86400)::numeric, 1), 0) AS days
             FROM applications WHERE stage = 'joined'`);
  const offers = await query(`SELECT count(*) FILTER (WHERE status IN ('accepted')) AS accepted,
                  count(*) FILTER (WHERE status IN ('accepted','declined','expired')) AS answered
             FROM offers`);
  const referrals = await query(`SELECT count(*) AS total,
                  count(*) FILTER (WHERE status = 'duplicate') AS duplicates,
                  count(*) FILTER (WHERE reward_status IN ('retention_pending','eligible','approved','sent_to_payroll','paid')) AS hires,
                  COALESCE(sum(reward_amount) FILTER (WHERE reward_status = 'paid'), 0) AS paid,
                  COALESCE(sum(reward_amount) FILTER (WHERE reward_status IN ('retention_pending','eligible','approved','sent_to_payroll')), 0) AS pending
             FROM referrals`);
  const openings = await query(`SELECT COALESCE(sum(openings), 0) AS openings, COALESCE(sum(filled), 0) AS filled
             FROM jobs WHERE status IN ('active','paused')`);
  const recent = await query('SELECT id, actor_name, action, entity_type, entity_id, details, created_at FROM audit_log ORDER BY created_at DESC, id DESC LIMIT 12');
  const byStage = Object.fromEntries(stages.rows.map((r) => [r.stage, r.n]));
  // funnel: a candidate who reached a later stage also passed the earlier ones
  const funnel = FUNNEL.map((stage, i) => ({
    stage,
    count: FUNNEL.slice(i).reduce((s, st) => s + (byStage[st] || 0), 0),
  }));
  const o = offers.rows[0];
  res.json({
    counts: counts.rows[0],
    funnel,
    rejected: byStage.rejected || 0,
    withdrawn: byStage.withdrawn || 0,
    sources: sources.rows,
    avgDaysToHire: time.rows[0].days,
    offerAcceptanceRate: o.answered ? Math.round((o.accepted / o.answered) * 100) : null,
    referrals: referrals.rows[0],
    openings: openings.rows[0],
    recentActivity: recent.rows,
  });
});
