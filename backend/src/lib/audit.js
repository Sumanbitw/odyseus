import { query } from '../db/pool.js';

/** Record an audit entry. `db` is a pg Pool or a transaction client. */
export async function audit(db, actor, action, entityType, entityId, details = {}) {
  await (db || { query }).query(
    `INSERT INTO audit_log (actor_id, actor_name, action, entity_type, entity_id, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [actor?.id ?? null, actor?.name ?? 'System', action, entityType, entityId, JSON.stringify(details)],
  );
}
