import { query } from '../db/pool.js';
import { getSettings } from './settings.js';

const PROMPTS = [
  'Where are candidates getting stuck?',
  'Draft a polite rejection email',
  'Who is in the pipeline?',
];

export async function compassEnabled() {
  const settings = await getSettings();
  return settings.compass_enabled !== false && settings.compass_enabled !== 'false';
}

/** Rule-based assistant. It only reads records the caller is already allowed to see. */
export async function answerCompass(user, text) {
  const q = text.trim().toLowerCase();
  const hr = user.role === 'hr_admin';

  if (/reject|turn down|not selected/.test(q) && /email|draft|message/.test(q)) {
    return {
      content: `Here is a draft you can adapt:\n\nHi [name],\n\nThank you for the time you gave us. After careful thought we will not be taking your application further this time. We would like to stay in touch for future roles.\n\nWishing you the very best,\n${user.name}`,
      sources: ['Message templates'],
    };
  }

  if (/stuck|bottleneck|slow|waiting|delay/.test(q)) {
    const { rows } = await query(
      `SELECT stage, count(*)::int AS n,
              COALESCE(round(avg(EXTRACT(EPOCH FROM (now() - stage_changed_at)) / 86400))::int, 0) AS days
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         JOIN hiring_requests r ON r.id = j.request_id
        WHERE a.stage NOT IN ('rejected', 'withdrawn', 'joined')
          AND ($1::boolean OR r.requester_id = $2)
        GROUP BY stage
        ORDER BY days DESC, n DESC`,
      [hr, user.id],
    );
    if (!rows.length) {
      return { content: 'Nothing is sitting in the pipeline right now.', sources: ['Pipeline records'] };
    }
    const lines = rows.slice(0, 4).map((r) => {
      const people = r.n === 1 ? '1 person' : `${r.n} people`;
      const days = r.days === 1 ? '1 day' : `${r.days} days`;
      return `${r.stage}: ${people}, about ${days} in this step`;
    });
    return {
      content: `Here is where applications are waiting longest:\n\n${lines.map((l) => `• ${l}`).join('\n')}\n\nClear interview feedback first. It unblocks people who have already been seen.`,
      sources: ['Pipeline records'],
    };
  }

  const term = q.replace(/[^a-z0-9@.\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3).slice(0, 4);
  if (term.length) {
    const like = `%${term[0]}%`;
    const { rows } = await query(
      `SELECT DISTINCT c.name, c.headline, c.email
         FROM candidates c
         JOIN applications a ON a.candidate_id = c.id
         JOIN jobs j ON j.id = a.job_id
         JOIN hiring_requests r ON r.id = j.request_id
        WHERE ($1::boolean OR r.requester_id = $2)
          AND (c.name ILIKE $3 OR c.headline ILIKE $3 OR c.email ILIKE $3 OR j.title ILIKE $3)
        ORDER BY c.name
        LIMIT 8`,
      [hr, user.id, like],
    );
    if (rows.length) {
      return {
        content: `People matching “${term[0]}”:\n\n${rows.map((c) => `• ${c.name}${c.headline ? ` — ${c.headline}` : ''}`).join('\n')}\n\nOpen Candidates to see the full record. This does not rank or reject anyone.`,
        sources: ['Candidate records you can access'],
      };
    }
  }

  return {
    content: `I can help with a few things. Try:\n\n${PROMPTS.map((p) => `• ${p}`).join('\n')}`,
    sources: [],
  };
}
