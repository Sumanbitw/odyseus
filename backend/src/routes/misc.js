import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { audit } from '../lib/audit.js';
import { getSettings } from '../lib/settings.js';

/* ---------- notifications ---------- */
export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

notificationsRouter.get('/', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
    [req.user.id],
  );
  const unread = rows.filter((n) => !n.read_at).length;
  res.json({ notifications: rows, unread });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
  res.json({ ok: true });
});

notificationsRouter.post('/:id/read', async (req, res) => {
  await query('UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2', [
    req.params.id,
    req.user.id,
  ]);
  res.json({ ok: true });
});

/* ---------- settings ---------- */
export const settingsRouter = Router();
settingsRouter.use(authenticate, requireRole('hr_admin'));

settingsRouter.get('/', async (_req, res) => {
  res.json({ settings: await getSettings() });
});

const settingsSchema = z.object({
  referralRetentionDays: z.number().int().min(0).max(730).optional(),
  referralRewardAmount: z.number().min(0).max(1_000_000).optional(),
  offerExpiryDays: z.number().int().min(1).max(60).optional(),
  compassEnabled: z.boolean().optional(),
});
const SETTING_KEYS = {
  referralRetentionDays: 'referral_retention_days',
  referralRewardAmount: 'referral_reward_amount',
  offerExpiryDays: 'offer_expiry_days',
  compassEnabled: 'compass_enabled',
};

settingsRouter.patch('/', validate(settingsSchema), async (req, res) => {
  for (const [name, value] of Object.entries(req.body)) {
    const key = SETTING_KEYS[name];
    await query(
      `INSERT INTO settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, JSON.stringify(value)],
    );
  }
  await audit(null, req.user, 'settings.updated', 'settings', null, req.body);
  res.json({ settings: await getSettings() });
});

/* ---------- audit trail ---------- */
export const auditRouter = Router();
auditRouter.use(authenticate, requireRole('hr_admin'));

auditRouter.get('/', async (req, res) => {
  const { entityType, entityId } = req.query;
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const { rows } = await query(
    `SELECT * FROM audit_log
      WHERE ($1::text IS NULL OR entity_type = $1) AND ($2::uuid IS NULL OR entity_id = $2)
      ORDER BY created_at DESC, id DESC LIMIT $3`,
    [entityType || null, entityId || null, limit],
  );
  res.json({ entries: rows });
});
