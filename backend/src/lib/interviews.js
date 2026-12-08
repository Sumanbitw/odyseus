import { query } from '../db/pool.js';

export function renderInvite({ candidateName, jobTitle, roundName, mode, scheduledAt, durationMin, location }) {
  const when = new Date(scheduledAt).toUTCString();
  const where =
    mode === 'in_person'
      ? `In person${location ? ` at ${location}` : ''}`
      : `${mode === 'zoom' ? 'Zoom' : 'Google Meet'}${location ? `: ${location}` : ''}`;
  return {
    subject: `Interview invitation: ${jobTitle} (${roundName})`,
    body:
      `Hi ${candidateName},\n\nWe would like to invite you to the "${roundName}" interview for ${jobTitle}.\n\n` +
      `When: ${when}\nDuration: ${durationMin} minutes\nWhere: ${where}\n\nSee you there,\nThe Odyssey team`,
  };
}

/**
 * Interviews of an application as seen by `user`.
 * Fair, independent feedback: scorecards stay hidden until you submit your own. Non-panel reviewers
 * (HR Admin / the hiring manager) see them once the whole panel has submitted.
 */
export async function interviewsForApplication(db, applicationId, user, { canReview }) {
  const conn = db || { query };
  const { rows: interviews } = await conn.query(
    'SELECT * FROM interviews WHERE application_id = $1 ORDER BY scheduled_at',
    [applicationId],
  );
  if (!interviews.length) return [];
  const ids = interviews.map((i) => i.id);
  const { rows: panel } = await conn.query(
    `SELECT p.interview_id, u.id AS user_id, u.name, u.role,
            EXISTS (SELECT 1 FROM scorecards s WHERE s.interview_id = p.interview_id AND s.interviewer_id = u.id) AS submitted
       FROM interview_panel p JOIN users u ON u.id = p.user_id
      WHERE p.interview_id = ANY($1) ORDER BY u.name`,
    [ids],
  );
  const { rows: cards } = await conn.query(
    `SELECT s.*, u.name AS interviewer_name FROM scorecards s JOIN users u ON u.id = s.interviewer_id
      WHERE s.interview_id = ANY($1) ORDER BY s.submitted_at`,
    [ids],
  );

  return interviews.map((iv) => {
    const members = panel.filter((p) => p.interview_id === iv.id);
    const submittedCount = members.filter((m) => m.submitted).length;
    const mine = members.find((m) => m.user_id === user.id);
    const allIn = members.length > 0 && submittedCount === members.length;
    const visible = mine ? mine.submitted : canReview && allIn;
    return {
      ...iv,
      panel: members.map(({ interview_id, ...m }) => m),
      panelSize: members.length,
      submittedCount,
      isPanelist: !!mine,
      mySubmitted: !!mine?.submitted,
      feedbackComplete: allIn,
      scorecards: visible ? cards.filter((c) => c.interview_id === iv.id) : [],
      scorecardsHidden: !visible && submittedCount > 0,
    };
  });
}

/** True when every non-cancelled interview exists and every panelist has submitted. */
export async function feedbackStatus(db, applicationId) {
  const { rows } = await (db || { query }).query(
    `SELECT i.id,
            (SELECT count(*) FROM interview_panel p WHERE p.interview_id = i.id) AS panel,
            (SELECT count(*) FROM scorecards s WHERE s.interview_id = i.id) AS cards
       FROM interviews i WHERE i.application_id = $1 AND i.status <> 'cancelled'`,
    [applicationId],
  );
  const pending = rows.filter((r) => r.cards < r.panel || r.panel === 0).length;
  return { interviews: rows.length, pending, complete: rows.length > 0 && pending === 0 };
}
