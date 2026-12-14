import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const ink = rgb(0.12, 0.16, 0.18);
const muted = rgb(0.33, 0.38, 0.4);
const teal = rgb(0.1, 0.42, 0.4);

/**
 * Demo people already in the seed. A stored file is attached once.
 * The PDF matches the sample resumes used to test Open resume.
 */
const PEOPLE = [
  person({
    name: 'Ananya Rao',
    email: 'candidate@odyssey.test',
    headline: 'Backend engineer, 5 yrs',
    phone: '+91 98450 11220',
    linkedin: 'https://www.linkedin.com/in/ananya-rao',
    location: 'Bengaluru',
    currentCtc: '18 LPA',
    expectedCtc: '24 LPA',
    notice: '30 days',
    tenure: '5 years',
    summary: [
      'Backend engineer who has shipped billing and identity services for a product used across India.',
      'Comfortable owning an API from design through production incidents.',
    ],
    roles: [
      role('Backend Engineer, Northwind Software', 'Bengaluru', 'Mar 2021 - Present', [
        'Own the billing API used by 400 enterprise accounts.',
        'Cut p95 latency on invoice generation from 1.8s to 320ms.',
        'Mentor two engineers and review the payments pull requests.',
      ]),
      role('Software Engineer, Brightline Systems', 'Pune', 'Jul 2019 - Feb 2021', [
        'Built the first version of the customer identity service.',
        'Moved nightly jobs off a single server onto a queue.',
      ]),
    ],
    education: 'B.Tech, Computer Science, PES University, Bengaluru  ·  2019',
    skills: 'Node.js, Postgres, API design, payments, on-call',
  }),
  person({
    name: 'Kabir Shah',
    email: 'kabir.shah@example.com',
    headline: 'Platform engineer, 7 yrs',
    phone: '+91 98200 44110',
    linkedin: 'https://www.linkedin.com/in/kabir-shah',
    location: 'Mumbai',
    currentCtc: '22 LPA',
    expectedCtc: '28 LPA',
    notice: '60 days',
    tenure: '7 years',
    summary: [
      'Platform engineer focused on the shared services other product teams ship on.',
      'Has run Kubernetes, CI, and the internal developer portal.',
    ],
    roles: [
      role('Platform Engineer, Harbor Systems', 'Mumbai', 'Jan 2020 - Present', [
        'Run the cluster platform used by 14 product teams.',
        'Cut deploy time from 40 minutes to 9 minutes.',
        'Wrote the runbooks the on-call rotation still uses.',
      ]),
      role('DevOps Engineer, Brightline Systems', 'Mumbai', 'Aug 2017 - Dec 2019', [
        'Moved the monolith build onto a shared pipeline.',
        'Introduced staging that matched production.',
      ]),
    ],
    education: 'B.E., Information Technology, Mumbai University  ·  2017',
    skills: 'Kubernetes, CI, Terraform, observability, incident response',
  }),
  person({
    name: 'Lena Fischer',
    email: 'lena.fischer@example.com',
    headline: 'Staff engineer, 9 yrs',
    phone: '+49 151 23456789',
    linkedin: 'https://www.linkedin.com/in/lena-fischer',
    location: 'Berlin',
    currentCtc: '32 LPA',
    expectedCtc: '38 LPA',
    notice: '90 days',
    tenure: '9 years',
    summary: [
      'Staff engineer who sets the technical direction for a multi-team product.',
      'Spends time on design reviews, reliability, and the hardest migrations.',
    ],
    roles: [
      role('Staff Engineer, Northwind Software', 'Berlin', 'Apr 2019 - Present', [
        'Lead the design of the shared data platform.',
        'Drove a two-year migration off a legacy billing core.',
        'Coach senior engineers across three squads.',
      ]),
      role('Senior Engineer, Harbor Systems', 'Berlin', 'Jun 2015 - Mar 2019', [
        'Owned the search service through a tenfold traffic increase.',
        'Introduced the design-doc practice the team still follows.',
      ]),
    ],
    education: 'M.Sc., Computer Science, TU Berlin  ·  2015',
    skills: 'Distributed systems, design reviews, Postgres, mentoring',
  }),
  person({
    name: 'Dev Patel',
    email: 'dev.patel@example.com',
    headline: 'Full-stack developer, 4 yrs',
    phone: '+91 97654 22001',
    linkedin: 'https://www.linkedin.com/in/dev-patel',
    location: 'Pune',
    currentCtc: '12 LPA',
    expectedCtc: '16 LPA',
    notice: 'Immediate',
    tenure: '4 years',
    summary: [
      'Full-stack developer who ships product features from the API through the interface.',
      'Immediate joiner. Available to start this week.',
    ],
    roles: [
      role('Full-stack Developer, Brightline Systems', 'Pune', 'Aug 2021 - Present', [
        'Ship hiring and onboarding flows used by the internal HR team.',
        'Rebuilt the candidate list so filters stay fast past 50,000 rows.',
      ]),
      role('Junior Developer, Northwind Software', 'Pune', 'Jun 2020 - Jul 2021', [
        'Fixed production bugs and added the first automated tests on the web app.',
      ]),
    ],
    education: 'B.E., Computer Engineering, Pune University  ·  2020',
    skills: 'TypeScript, React, Node.js, Postgres, testing',
  }),
  person({
    name: 'Noor Ahmed',
    email: 'noor.ahmed@example.com',
    headline: 'Backend engineer, 6 yrs',
    phone: '+91 99000 77881',
    linkedin: 'https://www.linkedin.com/in/noor-ahmed',
    location: 'Hyderabad',
    currentCtc: '20 LPA',
    expectedCtc: '26 LPA',
    notice: '45 days',
    tenure: '6 years',
    summary: [
      'Backend engineer with six years on high-volume order and notification systems.',
      'Prefers small services with clear ownership and measured rollouts.',
    ],
    roles: [
      role('Backend Engineer, Harbor Systems', 'Hyderabad', 'Feb 2021 - Present', [
        'Own the notification service that sends 2 million messages a day.',
        'Added idempotent retries that removed a class of duplicate charges.',
      ]),
      role('Software Engineer, Northwind Software', 'Hyderabad', 'Jul 2018 - Jan 2021', [
        'Built the order-status API used by the mobile app.',
        'On-call lead for a quarter with no customer-facing outage.',
      ]),
    ],
    education: 'B.Tech, Computer Science, JNTU Hyderabad  ·  2018',
    skills: 'Java, Postgres, queues, reliability, API design',
  }),
  person({
    name: 'Tara Menon',
    email: 'tara.menon@example.com',
    headline: 'Senior backend engineer, 8 yrs',
    phone: '+91 98451 66770',
    linkedin: 'https://www.linkedin.com/in/tara-menon',
    location: 'Bengaluru',
    currentCtc: '27 LPA',
    expectedCtc: '32 LPA',
    notice: '30 days',
    tenure: '8 years',
    summary: [
      'Senior backend engineer who has led small teams and still writes the hard parts.',
      'Recent work is on data pipelines and the APIs that sit on top of them.',
    ],
    roles: [
      role('Senior Backend Engineer, Northwind Software', 'Bengaluru', 'May 2019 - Present', [
        'Lead a team of four on the analytics ingestion path.',
        'Replaced a nightly batch with a stream that lands events in under a minute.',
        'Set the on-call rotation and the error budget the team reviews weekly.',
      ]),
      role('Backend Engineer, Brightline Systems', 'Bengaluru', 'Jan 2016 - Apr 2019', [
        'Built the reporting API used by finance each month-end.',
      ]),
    ],
    education: 'B.Tech, Information Science, RV College of Engineering  ·  2016',
    skills: 'Go, Postgres, streaming, team leadership, design docs',
  }),
  person({
    name: 'Isha Sen',
    email: 'isha.sen@example.com',
    headline: 'Product designer, 5 yrs',
    phone: '+91 98111 33445',
    linkedin: 'https://www.linkedin.com/in/isha-sen',
    location: 'Mumbai',
    currentCtc: '15 LPA',
    expectedCtc: '19 LPA',
    notice: 'Serving notice',
    tenure: '5 years',
    summary: [
      'Product designer for complex B2B tools, from research through a shipped interface.',
      'Currently serving notice. Last working day is already agreed.',
    ],
    roles: [
      role('Product Designer, Harbor Systems', 'Mumbai', 'Nov 2021 - Present', [
        'Designed the hiring pipeline used by a 40-person recruiting team.',
        'Ran weekly research sessions and turned them into a shared pattern library.',
      ]),
      role('UI Designer, Brightline Systems', 'Mumbai', 'Jun 2019 - Oct 2021', [
        'Redesigned the settings and billing screens. Support tickets on those flows dropped by half.',
      ]),
    ],
    education: 'B.Des, Communication Design, MIT Institute of Design  ·  2019',
    skills: 'Product design, research, Figma, design systems, prototyping',
  }),
  person({
    name: 'Omar Siddiqui',
    email: 'omar.siddiqui@example.com',
    headline: 'UX designer, 3 yrs',
    phone: '+91 98765 12009',
    linkedin: 'https://www.linkedin.com/in/omar-siddiqui',
    location: 'Delhi',
    currentCtc: '9 LPA',
    expectedCtc: '12 LPA',
    notice: '15 days',
    tenure: '3 years',
    summary: [
      'UX designer who pairs with engineers and ships the flows he draws.',
      'Most of the recent work is on mobile onboarding and empty states.',
    ],
    roles: [
      role('UX Designer, Northwind Software', 'Delhi', 'Sep 2022 - Present', [
        'Redesigned onboarding. Activation in the first week rose from 31% to 47%.',
        'Write the empty, loading, and error states before engineering starts.',
      ]),
      role('Design Intern, Harbor Systems', 'Delhi', 'Jan 2022 - Aug 2022', [
        'Supported the marketing site and the first version of the help center.',
      ]),
    ],
    education: 'B.Des, Industrial Design, Delhi Technological University  ·  2022',
    skills: 'UX, interaction design, Figma, usability tests, content design',
  }),
];

function person(input) {
  return {
    ...input,
    file: `${input.name.replace(/\s+/g, '-')}-resume.pdf`,
  };
}

function role(title, city, dates, lines) {
  return { title, city, dates, lines };
}

function blocksFor(person) {
  const blocks = [
    { text: person.name.toUpperCase(), size: 22, font: 'bold', gap: 6 },
    { text: `${person.headline.replace(/,.*/, '')}  ·  ${person.tenure}`, size: 12, font: 'body', color: muted, gap: 14 },
    { text: `Email: ${person.email}`, size: 11, font: 'body' },
    { text: `Phone: ${person.phone}`, size: 11, font: 'body' },
    { text: `LinkedIn: ${person.linkedin}`, size: 11, font: 'body' },
    { text: `Current location: ${person.location}`, size: 11, font: 'body' },
    { text: `Current CTC: ${person.currentCtc}`, size: 11, font: 'body' },
    { text: `Expected CTC: ${person.expectedCtc}`, size: 11, font: 'body' },
    { text: `Notice period: ${person.notice}`, size: 11, font: 'body', gap: 18 },
    { text: 'SUMMARY', size: 12, font: 'bold', gap: 8 },
  ];
  person.summary.forEach((line, i) => {
    blocks.push({ text: line, size: 11, font: 'body', gap: i === person.summary.length - 1 ? 16 : 5 });
  });
  blocks.push({ text: 'EXPERIENCE', size: 12, font: 'bold', gap: 8 });
  person.roles.forEach((job) => {
    blocks.push({ text: `${job.title}  ·  ${job.city}`, size: 11, font: 'bold' });
    blocks.push({ text: job.dates, size: 10, font: 'body', color: muted, gap: 6 });
    job.lines.forEach((line, i) => {
      blocks.push({ text: line, size: 11, font: 'body', gap: i === job.lines.length - 1 ? 12 : 5 });
    });
  });
  blocks.push({ text: 'EDUCATION', size: 12, font: 'bold', gap: 8 });
  blocks.push({ text: person.education, size: 11, font: 'body', gap: 16 });
  blocks.push({ text: 'SKILLS', size: 12, font: 'bold', gap: 8 });
  blocks.push({ text: person.skills, size: 11, font: 'body' });
  return blocks;
}

async function resumePdf(blocks) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const fonts = {
    body: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  page.drawRectangle({ x: 0, y: 760, width: 612, height: 8, color: teal });
  let y = 730;
  for (const block of blocks) {
    const font = fonts[block.font];
    page.drawText(block.text, { x: 56, y, size: block.size, font, color: block.color || ink });
    y -= block.size + (block.gap ?? 5);
  }
  return Buffer.from(await doc.save());
}

async function attach(db, candidateId, fileName, bytes) {
  const { rows: files } = await db.query(
    `INSERT INTO resume_files (file_name, mime, bytes) VALUES ($1, 'application/pdf', $2) RETURNING id`,
    [fileName, bytes],
  );
  return files[0].id;
}

export async function backfillDemoResumes(db) {
  let added = 0;
  for (const person of PEOPLE) {
    const { rows } = await db.query(
      'SELECT id, resume_file_id FROM candidates WHERE lower(email) = lower($1)',
      [person.email],
    );
    const candidate = rows[0];
    if (!candidate || candidate.resume_file_id) continue;
    const bytes = await resumePdf(blocksFor(person));
    const fileId = await attach(db, candidate.id, person.file, bytes);
    await db.query(
      `UPDATE candidates SET
         phone = CASE WHEN phone IS NULL OR phone = '+91 90000 00000' THEN $2 ELSE phone END,
         linkedin_url = COALESCE(linkedin_url, $3),
         current_ctc = COALESCE(current_ctc, $4),
         expected_ctc = COALESCE(expected_ctc, $5),
         notice_period = COALESCE(notice_period, $6),
         current_location = COALESCE(current_location, $7),
         resume_file_id = $8
       WHERE id = $1`,
      [candidate.id, person.phone, person.linkedin, person.currentCtc, person.expectedCtc, person.notice, person.location, fileId],
    );
    await db.query(
      'UPDATE applications SET resume_file_id = $2 WHERE candidate_id = $1 AND resume_file_id IS NULL',
      [candidate.id, fileId],
    );
    added += 1;
  }
  if (added) console.log(`Attached demo resumes for ${added} candidate${added === 1 ? '' : 's'}.`);
}

/** Replace the short contact-only demo PDFs with the full one-page resume. Leaves any other file alone. */
export async function upgradeSparseDemoResumes(db) {
  let upgraded = 0;
  for (const person of PEOPLE) {
    const { rows } = await db.query(
      `SELECT c.id, c.resume_file_id, rf.file_name, octet_length(rf.bytes) AS bytes
         FROM candidates c
         JOIN resume_files rf ON rf.id = c.resume_file_id
        WHERE lower(c.email) = lower($1)`,
      [person.email],
    );
    const row = rows[0];
    if (!row || row.file_name !== person.file || row.bytes > 1800) continue;
    const bytes = await resumePdf(blocksFor(person));
    await db.query('UPDATE resume_files SET bytes = $2, mime = $3 WHERE id = $1', [row.resume_file_id, bytes, 'application/pdf']);
    await db.query(
      'UPDATE applications SET resume_file_id = $2 WHERE candidate_id = $1 AND resume_file_id IS NULL',
      [row.id, row.resume_file_id],
    );
    upgraded += 1;
  }
  return upgraded;
}
