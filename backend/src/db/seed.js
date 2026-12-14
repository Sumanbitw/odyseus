import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool, tx } from './pool.js';
import { migrate } from './migrate.js';
import { backfillDemoResumes } from './demoResumes.js';

export const DEMO_PASSWORD = 'Odyssey123!';
const day = 86400 * 1000;
const ago = (d) => new Date(Date.now() - d * day);
const ahead = (d, h = 10) => {
  const t = new Date(Date.now() + d * day);
  t.setUTCHours(h, 0, 0, 0);
  return t;
};

export async function seed() {
  await migrate();
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM users');
  if (rows[0].n > 0) {
    await seedWorkspace();
    await backfillDemoResumes(pool);
    console.log('Database already has data. Run `npm run db:reset` to start fresh.');
    return false;
  }
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  await tx(async (db) => {
    const one = async (sql, p) => (await db.query(sql, p)).rows[0];
    const user = (email, name, role, department) =>
      one(
        'INSERT INTO users (email, name, password_hash, role, department) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [email, name, hash, role, department],
      );
    const log = (actor, action, type, id, details = {}, at = new Date()) =>
      db.query(
        'INSERT INTO audit_log (actor_id, actor_name, action, entity_type, entity_id, details, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [actor?.id ?? null, actor?.name ?? 'System', action, type, id, JSON.stringify(details), at],
      );

    const hr = await user('hr@odyssey.test', 'Priya Nair', 'hr_admin', 'People & Culture');
    const mgr = await user('manager@odyssey.test', 'Arjun Mehta', 'manager', 'Engineering');
    const mgr2 = await user('manager2@odyssey.test', 'Sara Khan', 'manager', 'Design');
    const emp = await user('employee@odyssey.test', 'Rohan Das', 'employee', 'Engineering');
    const emp2 = await user('employee2@odyssey.test', 'Meera Iyer', 'employee', 'Product');
    const candUser = await user('candidate@odyssey.test', 'Ananya Rao', 'candidate', null);

    const candidate = (name, email, headline, userId = null) =>
      one(
        'INSERT INTO candidates (user_id, name, email, headline, phone) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [userId, name, email, headline, '+91 90000 00000'],
      );
    const cAnanya = await candidate('Ananya Rao', 'candidate@odyssey.test', 'Backend engineer, 5 yrs', candUser.id);
    const cKabir = await candidate('Kabir Shah', 'kabir.shah@example.com', 'Platform engineer, 7 yrs');
    const cLena = await candidate('Lena Fischer', 'lena.fischer@example.com', 'Staff engineer, 9 yrs');
    const cDev = await candidate('Dev Patel', 'dev.patel@example.com', 'Full-stack developer, 4 yrs');
    const cNoor = await candidate('Noor Ahmed', 'noor.ahmed@example.com', 'Backend engineer, 6 yrs');
    const cTara = await candidate('Tara Menon', 'tara.menon@example.com', 'Senior backend engineer, 8 yrs');
    const cIsha = await candidate('Isha Sen', 'isha.sen@example.com', 'Product designer, 5 yrs');
    const cOmar = await candidate('Omar Siddiqui', 'omar.siddiqui@example.com', 'UX designer, 3 yrs');

    const request = (r, status, extra = {}) =>
      one(
        `INSERT INTO hiring_requests (title, department, team, headcount, salary_min, salary_max, currency, budget,
           target_join_date, justification, status, requester_id, decided_by, decided_at, decision_reason, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,'INR',$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
        [r.title, r.department, r.team, r.headcount, r.min, r.max, r.budget, r.join, r.why, status, r.by.id,
          extra.decided ? hr.id : null, extra.decided ? ago(extra.days ?? 10) : null, extra.reason ?? null, ago(extra.created ?? 14)],
      );

    const rBackend = await request(
      { title: 'Senior Backend Engineer', department: 'Engineering', team: 'Platform', headcount: 2, min: 10790000,
        max: 14110000, budget: 28220000, join: '2027-02-01', why: 'Platform roadmap needs two more senior engineers for the Q1 scale-up.', by: mgr },
      'approved', { decided: true, days: 12, created: 14 },
    );
    const rDesign = await request(
      { title: 'Product Designer', department: 'Design', team: 'Growth', headcount: 2, min: 7470000, max: 9960000,
        budget: 19920000, join: '2027-01-15', why: 'Growth squad has no dedicated designer.', by: mgr2 },
      'approved', { decided: true, days: 20, created: 25 },
    );
    const rEm = await request(
      { title: 'Engineering Manager (Internal)', department: 'Engineering', team: 'Payments', headcount: 1, min: 13280000,
        max: 16600000, budget: 16600000, join: '2027-03-01', why: 'Open to internal moves first.', by: mgr },
      'approved', { decided: true, days: 5, created: 8 },
    );
    await request(
      { title: 'Data Analyst', department: 'Product', team: 'Insights', headcount: 1, min: 5810000, max: 7885000,
        budget: 7885000, join: '2027-03-15', why: 'Self-serve reporting is bottlenecked on one analyst.', by: mgr2 },
      'pending_approval', { created: 2 },
    );
    await request(
      { title: 'Customer Success Lead', department: 'Customer Success', team: null, headcount: 1, min: null, max: null,
        budget: null, join: null, why: null, by: mgr },
      'draft', { created: 1 },
    );
    await db.query(
      `UPDATE hiring_requests SET decision_reason = 'Please attach the split between salary and bonus.', status = 'sent_back',
              decided_by = $2, decided_at = now() WHERE id = $1`,
      [(await request({ title: 'Support Engineer', department: 'Engineering', team: 'Support', headcount: 1, min: 4980000, max: 6640000,
        budget: 6640000, join: '2027-02-20', why: 'Ticket volume has doubled.', by: mgr }, 'draft', { created: 4 })).id, hr.id],
    );

    for (const r of [rBackend, rDesign, rEm]) {
      await log(r.requester_id === mgr.id ? mgr : mgr2, 'request.submitted', 'hiring_request', r.id, {}, ago(13));
      await log(hr, 'request.approve', 'hiring_request', r.id, { reason: null }, ago(11));
    }

    const job = (r, o) =>
      one(
        `INSERT INTO jobs (request_id, title, description, department, location, employment_type, visibility, status, openings,
           filled, created_by, published_at, closed_at) VALUES ($1,$2,$3,$4,$5,'full_time',$6,'active',$7,$8,$9,$10,NULL) RETURNING *`,
        [r.id, r.title, o.description, r.department, o.location, o.visibility ?? 'public', r.headcount, o.filled ?? 0, hr.id, ago(o.published)],
      );
    const jBackend = await job(rBackend, {
      location: 'Bengaluru / Remote',
      description:
        'Own the services that power the Odyssey platform.\n\nYou will design APIs, improve reliability and mentor engineers. Strong Node.js or Go and PostgreSQL experience expected.',
      published: 10,
    });
    const jDesign = await job(rDesign, {
      location: 'Mumbai',
      description: 'Shape the end-to-end experience of our growth surfaces, from research to polished UI.',
      published: 18, filled: 0,
    });
    await job(rEm, {
      location: 'Bengaluru',
      description: 'Lead the Payments engineering team. Internal applicants and referrals from within the company only.',
      visibility: 'internal', published: 4,
    });

    const application = (j, c, source, stage, daysAgo, extra = {}) =>
      one(
        `INSERT INTO applications (job_id, candidate_id, source, stage, created_at, stage_changed_at, screening_notes,
           rejection_reason, joined_at, selection_exception_reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL) RETURNING *`,
        [j.id, c.id, source, stage, ago(daysAgo), ago(Math.max(daysAgo - 2, 0)), extra.notes ?? null, extra.reject ?? null, extra.joined ?? null],
      );

    const aAnanya = await application(jBackend, cAnanya, 'careers_site', 'applied', 2);
    await application(jBackend, cKabir, 'careers_site', 'screening', 6);
    const aLena = await application(jBackend, cLena, 'sourced', 'interview', 9);
    const aDev = await application(jBackend, cDev, 'referral', 'shortlisted', 7);
    const aNoor = await application(jBackend, cNoor, 'careers_site', 'selected', 12);
    const aTara = await application(jBackend, cTara, 'referral', 'offered', 14);
    await application(jBackend, cOmar, 'careers_site', 'rejected', 8, { reject: 'Portfolio is not a fit for a backend role.' });
    const aIsha = await application(jDesign, cIsha, 'referral', 'joined', 70, { joined: ago(60) });
    await db.query('UPDATE jobs SET filled = 1 WHERE id = $1', [jDesign.id]);
    void aAnanya;

    // interviews: Lena has one scorecard in (hidden from the others until they submit their own)
    const iv = await one(
      `INSERT INTO interviews (application_id, round_name, mode, scheduled_at, duration_min, location, status, created_by)
       VALUES ($1,'Technical round','google_meet',$2,60,'https://meet.google.com/odyssey-demo','scheduled',$3) RETURNING *`,
      [aLena.id, ahead(1, 11), hr.id],
    );
    await db.query('INSERT INTO interview_panel (interview_id, user_id) VALUES ($1,$2), ($1,$3)', [iv.id, mgr.id, emp.id]);
    await db.query(
      `INSERT INTO scorecards (interview_id, interviewer_id, rating, recommendation, strengths, concerns)
       VALUES ($1,$2,4,'yes','Clear system design thinking, strong on trade-offs.','Less depth on observability.')`,
      [iv.id, mgr.id],
    );
    const iv2 = await one(
      `INSERT INTO interviews (application_id, round_name, mode, scheduled_at, duration_min, location, status, created_by)
       VALUES ($1,'Technical round','zoom',$2,60,'https://zoom.us/j/123456','completed',$3) RETURNING *`,
      [aNoor.id, ago(4), hr.id],
    );
    await db.query('INSERT INTO interview_panel (interview_id, user_id) VALUES ($1,$2), ($1,$3)', [iv2.id, mgr.id, emp.id]);
    await db.query(
      `INSERT INTO scorecards (interview_id, interviewer_id, rating, recommendation, strengths) VALUES
       ($1,$2,5,'strong_yes','Excellent communicator and very strong fundamentals.'),
       ($1,$3,4,'yes','Solid debugging approach.')`,
      [iv2.id, mgr.id, emp.id],
    );

    // Tara: offer already out
    await db.query(
      `INSERT INTO offers (application_id, salary, currency, joining_date, status, manager_approved_by, manager_approved_at,
         hr_approved_by, hr_approved_at, sent_at, expires_at, created_by)
       VALUES ($1,13695000,'INR','2027-02-01','sent',$2,$3,$4,$3,$3,$5,$4)`,
      [aTara.id, mgr.id, ago(1), hr.id, ahead(6)],
    );

    // Referrals: Rohan has a live referral + one in flight; Meera's referral has joined and is reward-eligible
    const referral = (job, by, cand, app, extra = {}) =>
      one(
        `INSERT INTO referrals (job_id, referrer_id, candidate_id, application_id, note, reward_amount, reward_status, retention_ends_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [job.id, by.id, cand.id, app.id, extra.note ?? null, extra.amount ?? null, extra.status ?? 'none', extra.ends ?? null],
      );
    const points = (by, ref, event, p, at) =>
      db.query('INSERT INTO point_events (user_id, referral_id, event, points, created_at) VALUES ($1,$2,$3,$4,$5)', [by.id, ref.id, event, p, at]);

    const rfDev = await referral(jBackend, emp, cDev, aDev, { note: 'Worked together at my last company.' });
    await points(emp, rfDev, 'accepted', 10, ago(7));
    await points(emp, rfDev, 'shortlisted', 25, ago(5));
    const rfTara = await referral(jBackend, emp, cTara, aTara, { note: 'Spoke at our meetup.' });
    await points(emp, rfTara, 'accepted', 10, ago(14));
    await points(emp, rfTara, 'shortlisted', 25, ago(12));
    await points(emp, rfTara, 'interviewed', 40, ago(9));
    const rfIsha = await referral(jDesign, emp2, cIsha, aIsha, {
      amount: 83000, status: 'eligible', ends: ago(1),
    });
    for (const [e, p, d] of [['accepted', 10, 70], ['shortlisted', 25, 66], ['interviewed', 40, 62], ['hired', 200, 60], ['stayed_on', 150, 1]]) {
      await points(emp2, rfIsha, e, p, ago(d));
    }
    await log(emp, 'referral.created', 'referral', rfDev.id, {}, ago(7));
    await log(hr, 'application.joined', 'application', aIsha.id, {}, ago(60));

    // onboarding checklist for Isha (history)
    for (const [cat, title] of [['document', 'Government ID'], ['verification', 'Background verification'], ['equipment', 'Laptop and equipment']]) {
      await db.query(
        `INSERT INTO onboarding_items (application_id, category, title, status, completed_at) VALUES ($1,$2,$3,'done',$4)`,
        [aIsha.id, cat, title, ago(62)],
      );
    }
  });

  console.log('Seeded demo data. All demo users share the password:', DEMO_PASSWORD);
  console.log('  hr@odyssey.test, manager@odyssey.test, manager2@odyssey.test, employee@odyssey.test, employee2@odyssey.test, candidate@odyssey.test');
  await seedWorkspace();
  await backfillDemoResumes(pool);
  return true;
}

/** Pools, templates, automations, integrations, plan and message log. Safe to re-run. */
async function seedWorkspace() {
  const existing = await pool.query('SELECT count(*)::int AS n FROM talent_pools');
  if (existing.rows[0].n > 0) return;
  const hr = (await pool.query(`SELECT id FROM users WHERE lower(email) = 'hr@odyssey.test'`)).rows[0];
  if (!hr) return;

  const templates = [
    ['app_ack', 'Application', 'Application received', 'We received your application for {{job_title}}', 'Hi {{candidate_name}},\n\nThank you for applying for the {{job_title}} role at {{company}}. Our team will review your application and get back to you soon.\n\n{{recruiter_name}}'],
    ['shortlist', 'Application', 'You have been shortlisted', 'Good news about your {{job_title}} application', 'Hi {{candidate_name}},\n\nYou have been shortlisted for {{job_title}} at {{company}}. We will be in touch to arrange an interview.\n\n{{recruiter_name}}'],
    ['reject', 'Application', 'Application not progressing', 'An update on your {{job_title}} application', 'Hi {{candidate_name}},\n\nThank you for the time you gave us. We will not be taking your application for {{job_title}} further this time.\n\n{{recruiter_name}}'],
    ['interview_invite', 'Interview', 'Interview invitation', 'Your interview for {{job_title}} on {{interview_date}}', 'Hi {{candidate_name}},\n\nWe would like to invite you to a {{round}} for {{job_title}} on {{interview_date}} ({{duration}}).\n\n{{meeting_details}}\n\nYou will meet: {{interviewers}}\n\n{{recruiter_name}}'],
    ['offer_release', 'Offer', 'Offer released', 'Your offer from {{company}}', 'Hi {{candidate_name}},\n\nWe are delighted to offer you the {{job_title}} role. Please respond in your candidate portal by {{offer_expiry}}.\n\n{{recruiter_name}}'],
    ['welcome', 'Joining', 'Welcome and first day', 'Your first day at {{company}}', 'Hi {{candidate_name}},\n\nWelcome to {{company}}. We are excited to have you join as {{job_title}} on {{joining_date}}.\n\n{{recruiter_name}}'],
    ['ref_ack', 'Referral', 'Referral received', 'Thanks for referring {{candidate_name}}', 'Hi {{employee_name}},\n\nThank you for referring {{candidate_name}} for {{job_title}}. Your reference is {{ref_id}}.'],
  ];
  const templateIds = {};
  for (const [key, group, name, subject, body] of templates) {
    const { rows } = await pool.query(
      `INSERT INTO message_templates (key, group_name, name, subject, body) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [key, group, name, subject, body],
    );
    templateIds[key] = rows[0].id;
  }

  const cand = async (email) => (await pool.query('SELECT id, name, email FROM candidates WHERE lower(email) = $1', [email])).rows[0];
  const ananya = await cand('candidate@odyssey.test');
  const kabir = await cand('kabir.shah@example.com');
  if (ananya) {
    await pool.query(
      `INSERT INTO outbound_messages (template_id, candidate_id, to_email, to_name, subject, status, correlation, sent_by)
       VALUES ($1,$2,$3,$4,$5,'delivered',$6,$7)`,
      [templateIds.app_ack, ananya.id, ananya.email, ananya.name, 'We received your application for Senior Backend Engineer', 'c-1001', hr.id],
    );
  }
  if (kabir) {
    await pool.query(
      `INSERT INTO outbound_messages (template_id, candidate_id, to_email, to_name, subject, status, tries, error, correlation, sent_by)
       VALUES ($1,$2,$3,$4,$5,'failed',3,$6,$7,$8)`,
      [templateIds.interview_invite, kabir.id, kabir.email, kabir.name, 'Your interview for Senior Backend Engineer', 'Mailbox temporarily unavailable', 'c-1002', hr.id],
    );
  }

  const autos = [
    ['Thank applicants straight away', 'Application received', 'Always', 'Send “Application received” to the candidate', '', true, 18],
    ['Chase interview feedback', 'Interview completed', 'Feedback not submitted in 24 hours', 'Remind the interviewer', 'After 48 hours tell HR Admin and the manager', true, 11],
    ['Offer about to expire', 'Offer released', '2 days before expiry with no response', 'Remind the candidate', 'Tell HR Admin on the last day', true, 4],
    ['Start pre-boarding', 'Offer accepted', 'Always', 'Create the pre-boarding checklist and send the welcome note', '', true, 3],
    ['Track referral reward', 'Joining verified', 'Candidate came through a referral', 'Start the retention countdown for the reward', 'Tell HR Admin when the reward becomes eligible', true, 2],
    ['Nudge slow approvals', 'Hiring request submitted', 'No decision in 3 working days', 'Remind the approver', 'After 5 days tell another HR Admin', false, 0],
  ];
  for (const [name, trigger, condition, action, escalate, enabled, runs] of autos) {
    await pool.query(
      `INSERT INTO automations (name, trigger, condition, action, escalate, enabled, runs, last_run_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7, CASE WHEN $6 THEN now() - interval '1 day' ELSE NULL END)`,
      [name, trigger, condition, action, escalate, enabled, runs],
    );
  }

  const tools = [
    ['linkedin', 'LinkedIn', 'Job portals', 'needs_attention', 'The connection timed out during the last job post.'],
    ['naukri', 'Naukri', 'Job portals', 'connected', ''],
    ['indeed', 'Indeed', 'Job portals', 'available', ''],
    ['outlook', 'Outlook', 'Email & calendar', 'connected', ''],
    ['gmail', 'Gmail', 'Email & calendar', 'available', ''],
    ['teams', 'Microsoft Teams', 'Video meetings', 'connected', ''],
    ['zoom', 'Zoom', 'Video meetings', 'available', ''],
    ['meet', 'Google Meet', 'Video meetings', 'connected', ''],
    ['keka', 'Keka', 'HRMS & payroll', 'available', ''],
    ['darwinbox', 'Darwinbox', 'HRMS & payroll', 'connected', ''],
    ['background-check', 'Background check provider', 'Background checks', 'connected', ''],
    ['entra', 'Microsoft Entra ID', 'Sign-in & messaging', 'connected', ''],
    ['docusign', 'DocuSign', 'E-signature', 'available', ''],
  ];
  for (const [slug, name, category, status, note] of tools) {
    await pool.query(
      `INSERT INTO integrations (slug, name, category, status, note, last_sync_at)
       VALUES ($1,$2,$3,$4,$5, CASE WHEN $4 = 'connected' THEN now() ELSE NULL END)`,
      [slug, name, category, status, note],
    );
  }

  const year = new Date().getFullYear();
  for (const [department, planned, occupied, budget] of [
    ['Engineering', 12, 8, 74700000],
    ['Design', 4, 2, 23240000],
    ['Product', 3, 2, 19920000],
    ['People & Culture', 2, 2, 13280000],
  ]) {
    await pool.query(
      `INSERT INTO workforce_plan (department, fiscal_year, planned_headcount, occupied, budget, notes)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [department, year, planned, occupied, budget, 'Approved headcount for the year'],
    );
  }

  const poolRow = async (name, description) => (await pool.query(
    `INSERT INTO talent_pools (name, description, owner_id, last_contact_at) VALUES ($1,$2,$3, now() - interval '12 days') RETURNING id`,
    [name, description, hr.id],
  )).rows[0];
  const bench = await poolRow('Engineering bench', 'Engineers to contact when a new role opens');
  const design = await poolRow('Design and research', 'Designers we would like to work with again');
  const add = async (poolId, person) => {
    if (person) await pool.query(
      'INSERT INTO talent_pool_members (pool_id, candidate_id, added_by) VALUES ($1,$2,$3)',
      [poolId, person.id, hr.id],
    );
  };
  for (const email of ['kabir.shah@example.com', 'lena.fischer@example.com', 'dev.patel@example.com', 'tara.menon@example.com', 'noor.ahmed@example.com']) {
    await add(bench.id, await cand(email));
  }
  await add(design.id, await cand('isha.sen@example.com'));
  await add(design.id, await cand('omar.siddiqui@example.com'));
  console.log('Seeded talent pools, templates, automations, integrations and the workforce plan.');
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  seed()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
