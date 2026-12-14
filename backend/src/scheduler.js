import { query } from './db/pool.js';
import { notify } from './lib/notify.js';
import { promoteRetention } from './lib/referrals.js';
import { expireOffers } from './routes/offers.js';

/** Interview reminders: panel + candidate get a nudge within 24h of the interview. */
export async function sendInterviewReminders() {
  const { rows } = await query(
    `UPDATE interviews SET reminded_at = now()
      WHERE status = 'scheduled' AND reminded_at IS NULL
        AND scheduled_at > now() AND scheduled_at <= now() + interval '24 hours'
      RETURNING id, application_id, round_name, scheduled_at`,
  );
  for (const iv of rows) {
    const { rows: panel } = await query('SELECT user_id FROM interview_panel WHERE interview_id = $1', [iv.id]);
    for (const p of panel) {
      await notify(null, { userId: p.user_id, title: `Reminder: ${iv.round_name} interview`, body: new Date(iv.scheduled_at).toUTCString(), link: '/my-interviews' });
    }
    const { rows: c } = await query(
      'SELECT c.user_id, c.email FROM applications a JOIN candidates c ON c.id = a.candidate_id WHERE a.id = $1',
      [iv.application_id],
    );
    if (c[0]) await notify(null, { userId: c[0].user_id, email: c[0].email, title: `Reminder: ${iv.round_name} interview`, body: new Date(iv.scheduled_at).toUTCString(), link: '/my-applications' });
  }
  return rows.length;
}

/** Background housekeeping. Cheap and idempotent, safe to run on every instance. */
export function startScheduler(intervalMs = 5 * 60 * 1000) {
  const tick = async () => {
    try {
      await promoteRetention();
      await expireOffers();
      await sendInterviewReminders();
    } catch (err) {
      console.error('[scheduler]', err.message);
    }
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
