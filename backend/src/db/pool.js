import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

// numeric -> number, bigint -> number, date -> 'YYYY-MM-DD' string
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));
pg.types.setTypeParser(1082, (v) => v);

const supabase = /supabase\.co/.test(config.databaseUrl);

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  // Ceiling only. Signed-in work never takes more than one of these per user.
  max: supabase ? 10 : 10,
  idleTimeoutMillis: supabase ? 1000 : 10000,
  connectionTimeoutMillis: 15000,
  allowExitOnIdle: supabase,
  // Supabase requires TLS. Local Postgres does not.
  ...(supabase ? { ssl: { rejectUnauthorized: false } } : {}),
});

pool.on('error', (err) => {
  console.error('[db] idle connection closed', err.message);
});

const TRANSIENT = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', '57P01', '08003', '08006', '53300', 'XX000']);

function isTransient(err) {
  return TRANSIENT.has(err?.code) || /connection terminated|Connection terminated|timeout expired|max clients/i.test(err?.message ?? '');
}

/** One checkout per user id. Anonymous and background work share "anon". */
const slots = new Map();
const dbStore = new AsyncLocalStorage();

function slotFor(userId) {
  let slot = slots.get(userId);
  if (!slot) {
    slot = { client: null, connecting: null, chain: Promise.resolve(), pending: 0, idle: null };
    slots.set(userId, slot);
  }
  if (slot.idle) {
    clearTimeout(slot.idle);
    slot.idle = null;
  }
  return slot;
}

async function ensureClient(slot) {
  if (slot.client) return slot.client;
  if (!slot.connecting) {
    slot.connecting = pool.connect().then(
      (client) => {
        slot.client = client;
        slot.connecting = null;
        client.on('error', () => {
          if (slot.client === client) slot.client = null;
        });
        return client;
      },
      (err) => {
        slot.connecting = null;
        throw err;
      },
    );
  }
  return slot.connecting;
}

function dropClient(slot) {
  const client = slot.client;
  slot.client = null;
  slot.connecting = null;
  if (client) client.release();
}

function scheduleRelease(userId, slot) {
  if (slot.idle) clearTimeout(slot.idle);
  slot.idle = setTimeout(() => {
    slot.idle = null;
    if (slot.pending > 0) return;
    dropClient(slot);
    if (slots.get(userId) === slot) slots.delete(userId);
  }, supabase ? 1000 : 10000);
  slot.idle.unref?.();
}

function enqueue(userId, fn) {
  const slot = slotFor(userId);
  slot.pending += 1;
  const run = slot.chain.then(async () => {
    const store = dbStore.getStore();
    const previous = store?.client;
    try {
      const client = await ensureClient(slot);
      if (store) store.client = client;
      try {
        return await fn(client);
      } catch (err) {
        if (!isTransient(err)) throw err;
        dropClient(slot);
        const fresh = await ensureClient(slot);
        if (store) store.client = fresh;
        return await fn(fresh);
      }
    } finally {
      if (store) store.client = previous;
      slot.pending -= 1;
      if (slot.pending === 0) scheduleRelease(userId, slot);
    }
  });
  slot.chain = run.then(() => {}, () => {});
  return run;
}

function currentUserId() {
  return dbStore.getStore()?.userId || 'anon';
}

/** Bind later queries in this request to the signed-in user, one connection each. */
export function attachDbUser(req, _res, next) {
  let userId = 'anon';
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    try {
      userId = jwt.verify(token, config.jwtSecret).sub || 'anon';
    } catch {
      userId = 'anon';
    }
  }
  dbStore.run({ userId, client: null }, () => next());
}

export async function query(text, params) {
  const store = dbStore.getStore();
  if (store?.client) return store.client.query(text, params);
  return enqueue(currentUserId(), (client) => client.query(text, params));
}

/** Run `fn(client)` inside a transaction, on that user's single connection. */
export async function tx(fn) {
  const store = dbStore.getStore();
  if (store?.client) {
    const client = store.client;
    await client.query('BEGIN');
    try {
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    }
  }
  return enqueue(currentUserId(), async (client) => {
    const active = dbStore.getStore();
    if (active) active.client = client;
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      if (active) active.client = null;
    }
  });
}
