import { query } from '../db/pool.js';

export const SETTING_DEFAULTS = {
  referral_retention_days: 90,
  referral_reward_amount: 83000,
  offer_expiry_days: 7,
  compass_enabled: true,
};

export async function getSettings(db) {
  const { rows } = await (db || { query }).query('SELECT key, value FROM settings');
  const out = { ...SETTING_DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}
