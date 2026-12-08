// End-to-end test of the whole hiring journey against a real PostgreSQL database.
// WARNING: wipes the schema. Only runs when TEST_DATABASE_URL is set:
//   TEST_DATABASE_URL=postgres://odyssey:odyssey@localhost:5432/odyssey_test npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'set TEST_DATABASE_URL to run the end-to-end test';

let server, base, pool, promoteRetention;
const tokens = {};

async function api(method, path, { token, body } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ...json };
}
const ok = async (p, expected = 200) => {
  const r = await p;
  assert.equal(r.status, expected, `expected ${expected}, got ${r.status}: ${JSON.stringify(r)}`);
  return r;
};

before(async () => {
  if (skip) return;
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';
  const { migrate } = await import('../src/db/migrate.js');
  ({ pool } = await import('../src/db/pool.js'));
  await migrate({ reset: true });
  const { seed } = await import('../src/db/seed.js');
  await seed();
  ({ promoteRetention } = await import('../src/lib/referrals.js'));
  const { createApp } = await import('../src/app.js');
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [key, email] of Object.entries({
    hr: 'hr@odyssey.test', mgr: 'manager@odyssey.test', emp: 'employee@odyssey.test',
    emp2: 'employee2@odyssey.test', cand: 'candidate@odyssey.test',
  })) {
    tokens[key] = (await ok(api('POST', '/auth/login', { body: { email, password: 'Odyssey123!' } }))).token;
  }
});

after(async () => {
  if (skip) return;
  server?.close();
  await pool?.end();
});

test('auth: bad credentials and role guards', { skip }, async () => {
  assert.equal((await api('POST', '/auth/login', { body: { email: 'hr@odyssey.test', password: 'nope' } })).status, 401);
  assert.equal((await api('GET', '/requests')).status, 401);
  assert.equal((await api('GET', '/reports/overview', { token: tokens.emp })).status, 403);
  assert.equal((await api('GET', '/users', { token: tokens.mgr })).status, 403);
});

test('public careers site shows only active public jobs and hides salary', { skip }, async () => {
  const anon = await ok(api('GET', '/jobs'));
  assert.ok(anon.jobs.length >= 2);
  assert.ok(anon.jobs.every((j) => j.visibility === 'public' && j.status === 'active'));
  assert.equal(anon.jobs[0].salaryMax, undefined);
  const staff = await ok(api('GET', '/jobs', { token: tokens.emp }));
  assert.ok(staff.jobs.some((j) => j.visibility === 'internal'), 'employees also see internal jobs');
});

test('request -> approval -> job -> publish', { skip }, async () => {
  const created = await ok(api('POST', '/requests', {
    token: tokens.mgr,
    body: { title: 'QA Engineer', department: 'Engineering', headcount: 1, salaryMin: 60000, salaryMax: 80000, budget: 80000 },
  }), 201);
  const id = created.request.id;
  // cannot submit without justification
  assert.equal((await api('POST', `/requests/${id}/submit`, { token: tokens.mgr })).status, 400);
  await ok(api('PATCH', `/requests/${id}`, { token: tokens.mgr, body: { justification: 'Quality bar' } }));
  const sub = await ok(api('POST', `/requests/${id}/submit`, { token: tokens.mgr }));
  assert.equal(sub.request.status, 'pending_approval');
  // a manager cannot approve; a reason is needed to reject
  assert.equal((await api('POST', `/requests/${id}/decision`, { token: tokens.mgr, body: { decision: 'approve' } })).status, 403);
  assert.equal((await api('POST', `/requests/${id}/decision`, { token: tokens.hr, body: { decision: 'reject' } })).status, 400);
  // job cannot be made before approval
  assert.equal((await api('POST', '/jobs', { token: tokens.hr, body: { requestId: id } })).status, 409);
  await ok(api('POST', `/requests/${id}/decision`, { token: tokens.hr, body: { decision: 'approve' } }));
  // decided already
  assert.equal((await api('POST', `/requests/${id}/decision`, { token: tokens.hr, body: { decision: 'approve' } })).status, 409);
  const job = await ok(api('POST', '/jobs', { token: tokens.hr, body: { requestId: id, location: 'Pune' } }), 201);
  assert.equal(job.job.status, 'draft');
  assert.equal((await api('POST', '/jobs', { token: tokens.hr, body: { requestId: id } })).status, 409, 'one job per request');
  const pub = await ok(api('POST', `/jobs/${job.job.id}/status`, { token: tokens.hr, body: { status: 'active' } }));
  assert.equal(pub.job.status, 'active');
  const history = await ok(api('GET', `/requests/${id}`, { token: tokens.mgr }));
  assert.deepEqual(history.history.map((h) => h.action), ['request.created', 'request.updated', 'request.submitted', 'request.approve']);
});

test('full journey: apply -> interview -> fair feedback -> select -> two-key offer -> accept -> join', { skip }, async () => {
  const jobs = await ok(api('GET', '/jobs?q=Senior%20Backend'));
  const job = jobs.jobs[0];

  // candidate applies once
  // Ananya already applied in the seed -> duplicate guard
  assert.equal((await api('POST', `/jobs/${job.id}/apply`, { token: tokens.cand, body: { coverNote: 'Hello' } })).status, 409);
  const mine = await ok(api('GET', '/applications/mine', { token: tokens.cand }));
  assert.equal(mine.applications.length, 1);

  // a fresh candidate registers and applies
  const reg = await ok(api('POST', '/auth/register', { body: { name: 'Zed Candidate', email: 'zed@example.com', password: 'password123' } }), 201);
  const zed = reg.token;
  const appRes = await ok(api('POST', `/jobs/${job.id}/apply`, { token: zed, body: { coverNote: 'Pick me' } }), 201);
  const appId = appRes.application.id;
  assert.equal((await api('POST', `/jobs/${job.id}/apply`, { token: zed, body: {} })).status, 409);

  // interviewers can't see an application they are not on
  assert.equal((await api('GET', `/applications/${appId}`, { token: tokens.emp })).status, 403);
  // cannot interview before shortlisting
  const people = (await ok(api('GET', '/users/directory', { token: tokens.hr }))).users;
  const mgr = people.find((p) => p.email === 'manager@odyssey.test');
  const emp = people.find((p) => p.email === 'employee@odyssey.test');
  const when = new Date(Date.now() + 2 * 86400000).toISOString();
  const booking = { applicationId: appId, roundName: 'Tech', mode: 'zoom', scheduledAt: when, durationMin: 45, panelIds: [mgr.id, emp.id] };
  assert.equal((await api('POST', '/interviews', { token: tokens.hr, body: booking })).status, 409);

  await ok(api('POST', `/applications/${appId}/stage`, { token: tokens.hr, body: { stage: 'screening' } }));
  await ok(api('POST', `/applications/${appId}/stage`, { token: tokens.hr, body: { stage: 'shortlisted' } }));
  const preview = await ok(api('POST', '/interviews/preview', { token: tokens.hr, body: booking }));
  assert.match(preview.invite.subject, /Interview invitation/);
  const iv = (await ok(api('POST', '/interviews', { token: tokens.hr, body: booking }), 201)).interview;

  // fair feedback: nobody sees anything until they submit their own
  let view = await ok(api('GET', `/applications/${appId}`, { token: tokens.mgr }));
  assert.equal(view.application.stage, 'interview');
  assert.deepEqual(view.application.interviews[0].scorecards, []);
  await ok(api('POST', `/interviews/${iv.id}/scorecard`, { token: tokens.emp, body: { rating: 3, recommendation: 'yes', strengths: 'ok' } }), 201);
  assert.equal((await api('POST', `/interviews/${iv.id}/scorecard`, { token: tokens.emp, body: { rating: 5, recommendation: 'yes' } })).status, 409, 'scorecards are immutable');
  // manager is on the panel and has not submitted: still hidden, even though emp has
  view = await ok(api('GET', `/applications/${appId}`, { token: tokens.mgr }));
  assert.deepEqual(view.application.interviews[0].scorecards, []);
  assert.equal(view.application.interviews[0].scorecardsHidden, true);
  // cannot select while feedback is pending, unless an exception is recorded
  const early = await api('POST', `/applications/${appId}/select`, { token: tokens.mgr, body: {} });
  assert.equal(early.status, 409);
  assert.equal(early.details.code, 'FEEDBACK_PENDING');
  await ok(api('POST', `/interviews/${iv.id}/scorecard`, { token: tokens.mgr, body: { rating: 5, recommendation: 'strong_yes' } }), 201);
  view = await ok(api('GET', `/applications/${appId}`, { token: tokens.mgr }));
  assert.equal(view.application.interviews[0].scorecards.length, 2);
  // an outsider employee on no panel cannot read scorecards
  assert.equal((await api('GET', `/interviews/${iv.id}`, { token: tokens.emp2 })).status, 403);

  await ok(api('POST', `/applications/${appId}/select`, { token: tokens.mgr, body: {} }));

  // offer: out-of-range salary needs an exception, then two keys
  const draft = { applicationId: appId, salary: 200000, joiningDate: '2027-03-01' };
  assert.equal((await api('POST', '/offers', { token: tokens.hr, body: draft })).status, 409);
  const offer = (await ok(api('POST', '/offers', { token: tokens.hr, body: { ...draft, exceptionReason: 'Competing offer' } }), 201)).offer;
  assert.equal(offer.status, 'pending_manager');
  assert.equal((await api('POST', `/offers/${offer.id}/hr-approval`, { token: tokens.hr, body: { decision: 'approve' } })).status, 409, 'HR cannot skip the manager key');
  assert.equal((await api('POST', `/offers/${offer.id}/manager-approval`, { token: tokens.hr, body: { decision: 'approve' } })).status, 403, 'only the hiring manager gives key one');
  await ok(api('POST', `/offers/${offer.id}/manager-approval`, { token: tokens.mgr, body: { decision: 'approve' } }));
  const sent = await ok(api('POST', `/offers/${offer.id}/hr-approval`, { token: tokens.hr, body: { decision: 'approve' } }));
  assert.equal(sent.offer.status, 'sent');
  assert.ok(sent.offer.expiresAt);

  // candidate accepts; another candidate cannot
  assert.equal((await api('POST', `/offers/${offer.id}/respond`, { token: tokens.cand, body: { decision: 'accept' } })).status, 404);
  await ok(api('POST', `/offers/${offer.id}/respond`, { token: zed, body: { decision: 'accept' } }));
  assert.equal((await api('POST', `/offers/${offer.id}/respond`, { token: zed, body: { decision: 'accept' } })).status, 409);

  // pre-boarding
  const myApps = await ok(api('GET', '/applications/mine', { token: zed }));
  assert.equal(myApps.applications[0].stage, 'accepted');
  const items = myApps.applications[0].onboarding;
  assert.equal(items.length, 6);
  await ok(api('POST', `/applications/${appId}/stage`, { token: tokens.hr, body: { stage: 'pre_boarding' } }));
  const docItem = items.find((i) => i.category === 'document');
  await ok(api('PATCH', `/onboarding/${docItem.id}`, { token: zed, body: { documentName: 'passport.pdf' } }));
  const hrItem = items.find((i) => i.category === 'equipment');
  assert.equal((await api('PATCH', `/onboarding/${hrItem.id}`, { token: zed, body: { documentName: 'x.pdf' } })).status, 404, 'candidates only handle documents');
  const open = await api('POST', `/applications/${appId}/join`, { token: tokens.hr, body: {} });
  assert.equal(open.status, 409);
  const joined = await ok(api('POST', `/applications/${appId}/join`, { token: tokens.hr, body: { force: true } }));
  assert.equal(joined.application.stage, 'joined');
  assert.equal(joined.job.filled, 1);

  // audit trail captured the journey
  const hist = await ok(api('GET', `/applications/${appId}`, { token: tokens.hr }));
  const actions = hist.application.history.map((h) => h.action);
  for (const a of ['application.created', 'interview.scheduled', 'application.selected', 'offer.sent', 'offer.accepted', 'application.joined']) {
    assert.ok(actions.includes(a), `audit has ${a}`);
  }
});

test('job closes itself when the last seat is filled', { skip }, async () => {
  const { rows } = await pool.query(`SELECT id, openings FROM jobs WHERE title = 'QA Engineer'`);
  const job = rows[0];
  assert.equal(job.openings, 1);
  // sourced candidate takes the only seat
  const src = await ok(api('POST', '/applications', { token: tokens.hr, body: { jobId: job.id, name: 'Sam Sourced', email: 'sam@example.com' } }), 201);
  const id = src.application.id;
  await pool.query(`UPDATE applications SET stage = 'pre_boarding' WHERE id = $1`, [id]);
  const out = await ok(api('POST', `/applications/${id}/join`, { token: tokens.hr, body: { force: true } }));
  assert.equal(out.job.status, 'closed');
  assert.equal((await api('POST', `/jobs/${job.id}/status`, { token: tokens.hr, body: { status: 'active' } })).status, 409);
});

test('referrals: first referrer wins, privacy, retention countdown, pay exactly once', { skip }, async () => {
  const jobs = (await ok(api('GET', '/jobs?q=Senior%20Backend'))).jobs;
  const job = jobs[0];
  const body = { jobId: job.id, name: 'Rita Referred', email: 'rita@example.com' };
  const first = await ok(api('POST', '/referrals', { token: tokens.emp, body }), 201);
  assert.equal(first.duplicate, false);
  const second = await ok(api('POST', '/referrals', { token: tokens.emp2, body: { ...body, email: 'RITA@example.com' } }), 201);
  assert.equal(second.duplicate, true, 'second referrer is flagged as duplicate');
  assert.equal((await api('POST', '/referrals', { token: tokens.emp, body: { ...body, email: 'employee@odyssey.test' } })).status, 400);

  const sum2 = await ok(api('GET', '/referrals/summary', { token: tokens.emp2 }));
  const before = sum2.points;
  const mineDup = await ok(api('GET', '/referrals/mine', { token: tokens.emp2 }));
  assert.ok(mineDup.referrals.some((r) => r.status === 'duplicate' && r.stage === 'duplicate'));
  assert.equal((await ok(api('GET', '/referrals/summary', { token: tokens.emp2 }))).points, before, 'duplicates earn no points');

  // privacy: employees get progress only
  const mine = await ok(api('GET', '/referrals/mine', { token: tokens.emp }));
  const row = mine.referrals.find((r) => r.candidateName === 'Rita Referred');
  assert.equal(row.stage, 'applied');
  assert.equal(row.salary, undefined);
  assert.equal((await api('GET', `/applications/${first.referral.applicationId}`, { token: tokens.emp })).status, 403);

  // points go up when HR shortlists
  const s0 = (await ok(api('GET', '/referrals/summary', { token: tokens.emp }))).points;
  await ok(api('POST', `/applications/${first.referral.applicationId}/stage`, { token: tokens.hr, body: { stage: 'shortlisted' } }));
  assert.equal((await ok(api('GET', '/referrals/summary', { token: tokens.emp }))).points, s0 + 25);

  // hire -> retention countdown starts
  await pool.query(`UPDATE applications SET stage = 'pre_boarding' WHERE id = $1`, [first.referral.applicationId]);
  await ok(api('POST', `/applications/${first.referral.applicationId}/join`, { token: tokens.hr, body: { force: true } }));
  let hr = (await ok(api('GET', '/referrals?rewardStatus=retention_pending', { token: tokens.hr }))).referrals;
  const rf = hr.find((r) => r.id === first.referral.id);
  assert.ok(rf, 'in retention');
  assert.ok(rf.retentionDaysLeft >= 89 && rf.retentionDaysLeft <= 90);
  assert.equal((await api('POST', `/referrals/${rf.id}/reward`, { token: tokens.hr, body: { action: 'approve' } })).status, 409, 'cannot approve before retention ends');

  // time passes
  await pool.query(`UPDATE referrals SET retention_ends_at = now() - interval '1 day' WHERE id = $1`, [rf.id]);
  const p0 = (await ok(api('GET', '/referrals/summary', { token: tokens.emp }))).points;
  hr = (await ok(api('GET', '/referrals?rewardStatus=eligible', { token: tokens.hr }))).referrals;
  assert.ok(hr.some((r) => r.id === rf.id));
  assert.equal((await ok(api('GET', '/referrals/summary', { token: tokens.emp }))).points, p0, 'stayed-on points awarded once');

  const reward = (action, extra = {}) => api('POST', `/referrals/${rf.id}/reward`, { token: tokens.hr, body: { action, ...extra } });
  assert.equal((await reward('mark_paid')).status, 409, 'cannot skip payroll');
  assert.equal((await reward('approve')).status, 200);
  assert.equal((await reward('approve')).status, 409, 'cannot approve twice');
  assert.equal((await reward('send_to_payroll')).status, 200);
  const paid = await reward('mark_paid', { reference: 'PAY-001' });
  assert.equal(paid.status, 200);
  assert.equal((await reward('mark_paid')).status, 409, 'paid exactly once');
  assert.equal((await reward('void', { reason: 'oops' })).status, 409, 'cannot void a paid reward');

  const lb = await ok(api('GET', '/referrals/leaderboard', { token: tokens.emp }));
  assert.ok(lb.leaderboard.length >= 2);
  assert.ok(await promoteRetention() >= 0);
});

test('reports and notifications', { skip }, async () => {
  const rep = await ok(api('GET', '/reports/overview', { token: tokens.hr }));
  assert.equal(rep.funnel.length, 9);
  assert.ok(rep.funnel[0].count >= rep.funnel[8].count);
  assert.ok(rep.referrals.total >= 3);
  const n = await ok(api('GET', '/notifications', { token: tokens.hr }));
  assert.ok(n.unread > 0);
  await ok(api('POST', '/notifications/read-all', { token: tokens.hr }));
  assert.equal((await ok(api('GET', '/notifications', { token: tokens.hr }))).unread, 0);
});
