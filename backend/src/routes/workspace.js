import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { audit } from '../lib/audit.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { answerCompass, compassEnabled } from '../lib/compass.js';

const HR = ['hr_admin'];
const HIRING = ['hr_admin', 'manager'];

const TRIGGERS = [
  'Application received', 'Referral received', 'Hiring request submitted', 'Candidate shortlisted',
  'Interview completed', 'Offer released', 'Offer accepted', 'Joining verified', 'All vacancies filled',
];
const CONDITIONS = [
  'Always', 'Feedback not submitted in 24 hours', 'No decision in 3 working days',
  '2 days before expiry with no response', 'Candidate came through a referral',
  'Time in step is over the target',
];
const ACTIONS = [
  'Send “Application received” to the candidate', 'Remind the interviewer', 'Remind the approver',
  'Remind the candidate', 'Tell HR Admin',
  'Create the pre-boarding checklist and send the welcome note',
  'Start the retention countdown for the reward',
  'Close the job to new applications and tell HR Admin',
];

function uniqueViolation(err) {
  return err?.code === '23505';
}

/* ---------- talent pools ---------- */
export const poolsRouter = Router();
poolsRouter.use(authenticate, requireRole(...HIRING));

poolsRouter.get('/', async (_req, res) => {
  const { rows } = await query(
    `SELECT p.*, u.name AS owner_name,
            (SELECT count(*)::int FROM talent_pool_members m WHERE m.pool_id = p.id) AS member_count
       FROM talent_pools p
       JOIN users u ON u.id = p.owner_id
      ORDER BY p.name`,
  );
  res.json({ pools: rows });
});

poolsRouter.get('/:id', async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, u.name AS owner_name
       FROM talent_pools p JOIN users u ON u.id = p.owner_id
      WHERE p.id = $1`,
    [req.params.id],
  );
  const pool = rows[0];
  if (!pool) throw notFound('Pool not found');
  const members = await query(
    `SELECT c.id, c.name, c.email, c.headline, m.added_at
       FROM talent_pool_members m
       JOIN candidates c ON c.id = m.candidate_id
      WHERE m.pool_id = $1
      ORDER BY c.name`,
    [pool.id],
  );
  res.json({ pool, members: members.rows });
});

const poolSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(400),
});

poolsRouter.post('/', requireRole(...HR), validate(poolSchema), async (req, res) => {
  try {
    const { rows } = await query(
      `INSERT INTO talent_pools (name, description, owner_id) VALUES ($1,$2,$3) RETURNING *`,
      [req.body.name, req.body.description, req.user.id],
    );
    await audit(null, req.user, 'pool.created', 'talent_pool', rows[0].id, { name: rows[0].name });
    res.status(201).json({ pool: rows[0] });
  } catch (err) {
    if (uniqueViolation(err)) throw conflict('A pool with this name already exists');
    throw err;
  }
});

poolsRouter.post('/:id/contact', requireRole(...HR), async (req, res) => {
  const { rows } = await query(
    `UPDATE talent_pools SET last_contact_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id],
  );
  if (!rows[0]) throw notFound('Pool not found');
  await audit(null, req.user, 'pool.contact', 'talent_pool', rows[0].id, { name: rows[0].name });
  res.json({ pool: rows[0] });
});

const memberSchema = z.object({ candidateId: z.string().uuid() });

poolsRouter.post('/:id/members', requireRole(...HR), validate(memberSchema), async (req, res) => {
  const pool = await query('SELECT id, name FROM talent_pools WHERE id = $1', [req.params.id]);
  if (!pool.rows[0]) throw notFound('Pool not found');
  const cand = await query('SELECT id, name FROM candidates WHERE id = $1', [req.body.candidateId]);
  if (!cand.rows[0]) throw notFound('Candidate not found');
  try {
    await query(
      `INSERT INTO talent_pool_members (pool_id, candidate_id, added_by) VALUES ($1,$2,$3)`,
      [req.params.id, req.body.candidateId, req.user.id],
    );
  } catch (err) {
    if (uniqueViolation(err)) throw conflict('That person is already in this pool');
    throw err;
  }
  await audit(null, req.user, 'pool.member_added', 'talent_pool', pool.rows[0].id, { candidate: cand.rows[0].name });
  res.status(201).json({ ok: true });
});

poolsRouter.delete('/:id/members/:candidateId', requireRole(...HR), async (req, res) => {
  const { rowCount } = await query(
    'DELETE FROM talent_pool_members WHERE pool_id = $1 AND candidate_id = $2',
    [req.params.id, req.params.candidateId],
  );
  if (!rowCount) throw notFound('That person is not in this pool');
  await audit(null, req.user, 'pool.member_removed', 'talent_pool', req.params.id, { candidateId: req.params.candidateId });
  res.json({ ok: true });
});

/* ---------- message templates and the send log ---------- */
export const templatesRouter = Router();
templatesRouter.use(authenticate, requireRole(...HR));

templatesRouter.get('/', async (_req, res) => {
  const { rows } = await query('SELECT * FROM message_templates ORDER BY group_name, name');
  res.json({ templates: rows });
});

const templateSchema = z.object({
  subject: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(8000),
  active: z.boolean(),
});
const PLACEHOLDER = /\{\{(\w+)\}\}/g;
const KNOWN = new Set([
  'candidate_name', 'job_title', 'company', 'recruiter_name', 'interview_date', 'stage',
  'offer_expiry', 'joining_date', 'employee_name', 'ref_id', 'round', 'duration',
  'time_zone', 'meeting_details', 'interviewers',
]);

templatesRouter.patch('/:id', validate(templateSchema), async (req, res) => {
  const text = `${req.body.subject} ${req.body.body}`;
  const unknown = [...text.matchAll(PLACEHOLDER)].map((m) => m[1]).filter((k) => !KNOWN.has(k));
  if (unknown.length) throw badRequest(`Unknown placeholder: {{${unknown[0]}}}`);
  const { rows } = await query(
    `UPDATE message_templates
        SET subject = $2, body = $3, active = $4, version = version + 1, updated_at = now()
      WHERE id = $1 RETURNING *`,
    [req.params.id, req.body.subject, req.body.body, req.body.active],
  );
  if (!rows[0]) throw notFound('Template not found');
  await audit(null, req.user, 'template.updated', 'message_template', rows[0].id, { version: rows[0].version });
  res.json({ template: rows[0] });
});

export const messagesRouter = Router();
messagesRouter.use(authenticate, requireRole(...HR));

messagesRouter.get('/', async (_req, res) => {
  const { rows } = await query(
    `SELECT m.*, t.name AS template_name
       FROM outbound_messages m
       LEFT JOIN message_templates t ON t.id = m.template_id
      ORDER BY m.sent_at DESC LIMIT 200`,
  );
  res.json({ messages: rows });
});

messagesRouter.post('/:id/retry', async (req, res) => {
  const { rows } = await query(
    `UPDATE outbound_messages
        SET status = 'delivered', error = NULL, tries = tries + 1, sent_at = now()
      WHERE id = $1 AND status = 'failed'
      RETURNING *`,
    [req.params.id],
  );
  if (!rows[0]) throw notFound('Only a failed message can be retried');
  await audit(null, req.user, 'message.retried', 'outbound_message', rows[0].id, { to: rows[0].to_email });
  res.json({ message: rows[0] });
});

/* ---------- automations ---------- */
export const automationsRouter = Router();
automationsRouter.use(authenticate, requireRole(...HR));

automationsRouter.get('/', async (_req, res) => {
  const { rows } = await query('SELECT * FROM automations ORDER BY created_at');
  res.json({ automations: rows });
});

const oneOf = (values) => z.string().refine((v) => values.includes(v), 'Choose one of the listed options');
const automationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  trigger: oneOf(TRIGGERS),
  condition: oneOf(CONDITIONS),
  action: oneOf(ACTIONS),
  escalate: z.string().trim().max(200).optional().default(''),
});

automationsRouter.post('/', validate(automationSchema), async (req, res) => {
  const dup = await query(
    `SELECT id FROM automations WHERE trigger = $1 AND condition = $2 AND action = $3`,
    [req.body.trigger, req.body.condition, req.body.action],
  );
  if (dup.rows[0]) throw conflict('Another automation already does exactly this');
  const { rows } = await query(
    `INSERT INTO automations (name, trigger, condition, action, escalate, enabled)
     VALUES ($1,$2,$3,$4,$5,false) RETURNING *`,
    [req.body.name, req.body.trigger, req.body.condition, req.body.action, req.body.escalate || ''],
  );
  await audit(null, req.user, 'automation.created', 'automation', rows[0].id, { name: rows[0].name });
  res.status(201).json({ automation: rows[0] });
});

automationsRouter.patch('/:id', validate(automationSchema), async (req, res) => {
  const { rows } = await query(
    `UPDATE automations
        SET name = $2, trigger = $3, condition = $4, action = $5, escalate = $6, version = version + 1
      WHERE id = $1 RETURNING *`,
    [req.params.id, req.body.name, req.body.trigger, req.body.condition, req.body.action, req.body.escalate || ''],
  );
  if (!rows[0]) throw notFound('Automation not found');
  await audit(null, req.user, 'automation.updated', 'automation', rows[0].id, { version: rows[0].version });
  res.json({ automation: rows[0] });
});

automationsRouter.post('/:id/toggle', async (req, res) => {
  const { rows } = await query(
    `UPDATE automations SET enabled = NOT enabled WHERE id = $1 RETURNING *`,
    [req.params.id],
  );
  if (!rows[0]) throw notFound('Automation not found');
  await audit(null, req.user, rows[0].enabled ? 'automation.enabled' : 'automation.disabled', 'automation', rows[0].id, {});
  res.json({ automation: rows[0] });
});

async function previewAutomation(row) {
  if (row.trigger === 'Interview completed') {
    const { rows } = await query(
      `SELECT c.name AS candidate_name, u.name AS interviewer_name
         FROM interviews i
         JOIN applications a ON a.id = i.application_id
         JOIN candidates c ON c.id = a.candidate_id
         JOIN interview_panel p ON p.interview_id = i.id
         JOIN users u ON u.id = p.user_id
        WHERE i.status = 'completed'
          AND NOT EXISTS (
            SELECT 1 FROM scorecards s WHERE s.interview_id = i.id AND s.interviewer_id = p.user_id
          )
        LIMIT 12`,
    );
    return rows.map((r) => `${r.interviewer_name} — feedback on ${r.candidate_name}`);
  }
  if (row.trigger === 'Offer released') {
    const { rows } = await query(
      `SELECT c.name FROM offers o
         JOIN applications a ON a.id = o.application_id
         JOIN candidates c ON c.id = a.candidate_id
        WHERE o.status = 'sent' LIMIT 12`,
    );
    return rows.map((r) => `${r.name} — offer waiting for a reply`);
  }
  if (row.trigger === 'Hiring request submitted') {
    const { rows } = await query(
      `SELECT title FROM hiring_requests WHERE status = 'pending_approval' LIMIT 12`,
    );
    return rows.map((r) => r.title);
  }
  if (row.trigger === 'Application received') {
    const { rows } = await query(
      `SELECT c.name, j.title FROM applications a
         JOIN candidates c ON c.id = a.candidate_id
         JOIN jobs j ON j.id = a.job_id
        WHERE a.stage = 'applied' LIMIT 12`,
    );
    return rows.map((r) => `${r.name} — ${r.title}`);
  }
  if (row.trigger === 'Offer accepted') {
    const { rows } = await query(
      `SELECT c.name FROM applications a
         JOIN candidates c ON c.id = a.candidate_id
        WHERE a.stage IN ('accepted', 'pre_boarding') LIMIT 12`,
    );
    return rows.map((r) => `${r.name} — pre-boarding`);
  }
  return [];
}

automationsRouter.post('/:id/test', async (req, res) => {
  const { rows } = await query('SELECT * FROM automations WHERE id = $1', [req.params.id]);
  if (!rows[0]) throw notFound('Automation not found');
  const matches = await previewAutomation(rows[0]);
  res.json({ matches, note: 'Nothing is sent during a test.' });
});

/* ---------- integrations ---------- */
export const integrationsRouter = Router();
integrationsRouter.use(authenticate, requireRole(...HR));

const INT_INFO = {
  'Job portals': 'Odyssey sends job posts; the portal sends back applications. Without it, share a link or import a spreadsheet.',
  'Email & calendar': 'Invitations travel both ways. Without it, schedule by hand.',
  'Video meetings': 'Odyssey can store a meeting link for each interview. Without it, paste a link by hand.',
  'HRMS & payroll': 'The HR system can receive approved hires and rewards. Without it, export a spreadsheet.',
  'Background checks': 'A provider can return a verified result. Without it, record the result by hand.',
  'Sign-in & messaging': 'Staff can use one sign-in. Without it, email sign-in is enough.',
  'E-signature': 'Signed acceptance with a record of who signed. Without it, acceptance stays in the candidate portal.',
};

integrationsRouter.get('/', async (_req, res) => {
  const { rows } = await query('SELECT * FROM integrations ORDER BY category, name');
  res.json({ integrations: rows, notes: INT_INFO });
});

integrationsRouter.post('/:id/connect', async (req, res) => {
  const { rows } = await query(
    `UPDATE integrations
        SET status = 'connected', note = '', last_sync_at = now()
      WHERE id = $1 RETURNING *`,
    [req.params.id],
  );
  if (!rows[0]) throw notFound('Integration not found');
  await audit(null, req.user, 'integration.connected', 'integration', rows[0].id, { name: rows[0].name });
  res.json({ integration: rows[0] });
});

integrationsRouter.post('/:id/disconnect', async (req, res) => {
  const { rows } = await query(
    `UPDATE integrations SET status = 'available', last_sync_at = NULL WHERE id = $1 RETURNING *`,
    [req.params.id],
  );
  if (!rows[0]) throw notFound('Integration not found');
  await audit(null, req.user, 'integration.disconnected', 'integration', rows[0].id, { name: rows[0].name });
  res.json({ integration: rows[0] });
});

/* ---------- workforce plan ---------- */
export const planRouter = Router();
planRouter.use(authenticate, requireRole(...HR));

planRouter.get('/', async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const { rows } = await query(
    `SELECT p.*,
            COALESCE((
              SELECT sum(j.openings - j.filled)::int FROM jobs j
               WHERE j.department = p.department AND j.status = 'active'
            ), 0) AS open_seats,
            COALESCE((
              SELECT sum(r.budget) FROM hiring_requests r
               WHERE r.department = p.department AND r.status = 'approved'
            ), 0) AS committed_budget
       FROM workforce_plan p
      WHERE p.fiscal_year = $1
      ORDER BY p.department`,
    [year],
  );
  res.json({ year, rows });
});

const planSchema = z.object({
  plannedHeadcount: z.number().int().min(0).max(10000),
  occupied: z.number().int().min(0).max(10000),
  budget: z.number().min(0),
  notes: z.string().trim().max(400).optional(),
});

planRouter.patch('/:id', validate(planSchema), async (req, res) => {
  const { rows } = await query(
    `UPDATE workforce_plan
        SET planned_headcount = $2, occupied = $3, budget = $4, notes = COALESCE($5, notes), updated_at = now()
      WHERE id = $1 RETURNING *`,
    [req.params.id, req.body.plannedHeadcount, req.body.occupied, req.body.budget, req.body.notes ?? null],
  );
  if (!rows[0]) throw notFound('Plan row not found');
  await audit(null, req.user, 'plan.updated', 'workforce_plan', rows[0].id, { department: rows[0].department });
  res.json({ row: rows[0] });
});

/* ---------- Ask Compass ---------- */
export const compassRouter = Router();
compassRouter.use(authenticate, requireRole(...HIRING));

compassRouter.get('/', async (req, res) => {
  const enabled = await compassEnabled();
  const { rows } = await query(
    `SELECT id, role, content, sources, created_at FROM compass_messages
      WHERE user_id = $1 ORDER BY created_at ASC LIMIT 100`,
    [req.user.id],
  );
  res.json({ enabled, messages: rows, prompts: [
    'Where are candidates getting stuck?',
    'Draft a polite rejection email',
    'Who is in the pipeline?',
  ] });
});

compassRouter.delete('/', async (req, res) => {
  await query('DELETE FROM compass_messages WHERE user_id = $1', [req.user.id]);
  res.json({ ok: true });
});

const askSchema = z.object({ text: z.string().trim().min(2).max(500) });

compassRouter.post('/', validate(askSchema), async (req, res) => {
  if (!(await compassEnabled())) throw conflict('Compass is switched off. An HR Admin can turn it on in Settings.');
  const answer = await answerCompass(req.user, req.body.text);
  await query(
    `INSERT INTO compass_messages (user_id, role, content) VALUES ($1, 'user', $2)`,
    [req.user.id, req.body.text],
  );
  const saved = await query(
    `INSERT INTO compass_messages (user_id, role, content, sources) VALUES ($1, 'assistant', $2, $3) RETURNING *`,
    [req.user.id, answer.content, JSON.stringify(answer.sources)],
  );
  await audit(null, req.user, 'compass.asked', 'compass', null, { text: req.body.text.slice(0, 80) });
  res.status(201).json({ message: saved.rows[0] });
});
