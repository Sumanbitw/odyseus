import { query } from '../db/pool.js';

/**
 * In-app notification, plus an "email" (logged to the console until a real mail provider is wired in).
 * Pass `userId` for people with an account, `email` for people without one yet (e.g. a referred candidate).
 */
export async function notify(db, { userId = null, email = null, title, body = null, link = null }) {
  const conn = db || { query };
  if (!userId && !email) return;
  await conn.query(
    'INSERT INTO notifications (user_id, email, title, body, link) VALUES ($1, $2, $3, $4, $5)',
    [userId, userId ? null : email, title, body, link],
  );
  if (process.env.NODE_ENV !== 'test') {
    console.log(`[mail] to=${email || userId} subject="${title}"`);
  }
}

export async function notifyRole(db, role, payload) {
  const conn = db || { query };
  const { rows } = await conn.query('SELECT id FROM users WHERE role = $1 AND active', [role]);
  for (const r of rows) await notify(conn, { ...payload, userId: r.id });
}

/** Notify a candidate by user account when they have one, otherwise by email. */
export async function notifyCandidate(db, candidateId, payload) {
  const conn = db || { query };
  const { rows } = await conn.query('SELECT user_id, email FROM candidates WHERE id = $1', [candidateId]);
  if (!rows[0]) return;
  await notify(conn, { ...payload, userId: rows[0].user_id, email: rows[0].email });
}
