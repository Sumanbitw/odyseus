import { z } from 'zod';
import { conflict } from './errors.js';

const text = (max) => z.string().trim().max(max).optional();

/** Shared profile fields. An omitted key is "not provided"; an empty string is "cleared". */
export const profileInput = {
  phone: text(40),
  linkedinUrl: text(300),
  headline: text(160),
  currentCtc: text(80),
  expectedCtc: text(80),
  noticePeriod: text(80),
  currentLocation: text(120),
};

export const resumeInput = {
  resumeUrl: z.string().trim().max(500).optional().refine(
    (value) => !value || /^https?:\/\/.+/i.test(value),
    'Use a web link starting with https://, or upload the file',
  ),
  resumeFileId: z.string().uuid().optional(),
};

const FIELDS = [
  ['phone', 'phone'],
  ['linkedinUrl', 'linkedin_url'],
  ['headline', 'headline'],
  ['currentCtc', 'current_ctc'],
  ['expectedCtc', 'expected_ctc'],
  ['noticePeriod', 'notice_period'],
  ['currentLocation', 'current_location'],
];

export function blank(value) {
  if (value == null) return null;
  const s = String(value).trim();
  return s || null;
}

/**
 * Non-empty form values win. A stored value is kept when the form is blank.
 * A blank form field blocks résumé extraction, so clearing a prefilled box stays cleared.
 * Omitted keys (the candidate apply form) fall through to the résumé.
 */
export function mergeProfile(existing, submitted, extracted = {}) {
  const out = {};
  for (const [camel, snake] of FIELDS) {
    const fromForm = blank(submitted?.[camel]);
    const fromExisting = blank(existing?.[snake]);
    const sent = submitted != null && Object.prototype.hasOwnProperty.call(submitted, camel);
    if (fromForm) out[snake] = fromForm;
    else if (fromExisting) out[snake] = fromExisting;
    else if (sent) out[snake] = null;
    else out[snake] = blank(extracted?.[camel]);
  }
  return out;
}

/**
 * Candidate apply. Every detail the résumé contains replaces what is stored.
 * Anything the résumé does not mention is left as it was. The account email is unchanged.
 */
export function profileFromResume(existing, extracted = {}) {
  const out = { name: blank(extracted?.name) || blank(existing?.name) };
  for (const [camel, snake] of FIELDS) {
    out[snake] = blank(extracted?.[camel]) || blank(existing?.[snake]);
  }
  return out;
}

export async function applyExtractedProfile(db, existing, extracted, { resumeFileId, resumeUrl } = {}) {
  const merged = profileFromResume(existing, extracted);
  const { rows } = await db.query(
    `UPDATE candidates SET
       name = $2, phone = $3, linkedin_url = $4, headline = $5, current_ctc = $6, expected_ctc = $7,
       notice_period = $8, current_location = $9,
       resume_url = COALESCE($10, resume_url),
       resume_file_id = COALESCE($11, resume_file_id)
     WHERE id = $1 RETURNING *`,
    [
      existing.id, merged.name, merged.phone, merged.linkedin_url, merged.headline, merged.current_ctc,
      merged.expected_ctc, merged.notice_period, merged.current_location,
      blank(resumeUrl), resumeFileId ?? null,
    ],
  );
  if (existing.user_id && merged.name && merged.name !== existing.name) {
    await db.query('UPDATE users SET name = $2 WHERE id = $1', [existing.user_id, merged.name]);
  }
  return rows[0];
}

/** Keys filled because the stored profile had nothing there yet. */
export function filledFromResume(existing, extracted) {
  const patch = {};
  const filled = [];
  for (const [camel, snake] of FIELDS) {
    const value = blank(extracted?.[camel]);
    if (!blank(existing?.[snake]) && value) {
      patch[snake] = value;
      filled.push(camel);
    }
  }
  return { patch, filled };
}

export async function saveMergedProfile(db, existing, submitted, extracted, { resumeFileId, resumeUrl } = {}) {
  const merged = mergeProfile(existing, submitted, extracted);
  const { rows } = await db.query(
    `UPDATE candidates SET
       phone = $2, linkedin_url = $3, headline = $4, current_ctc = $5, expected_ctc = $6,
       notice_period = $7, current_location = $8,
       resume_url = COALESCE($9, resume_url),
       resume_file_id = COALESCE($10, resume_file_id)
     WHERE id = $1 RETURNING *`,
    [
      existing.id, merged.phone, merged.linkedin_url, merged.headline, merged.current_ctc,
      merged.expected_ctc, merged.notice_period, merged.current_location,
      blank(resumeUrl), resumeFileId ?? null,
    ],
  );
  return rows[0];
}

/** Create or reuse a candidate by email. Never overwrites a stored value with a blank. */
export async function upsertCandidate(db, submitted, extracted = {}) {
  const email = submitted.email.trim().toLowerCase();
  const { rows } = await db.query('SELECT * FROM candidates WHERE lower(email) = lower($1)', [email]);
  if (rows[0]) {
    const candidate = await saveMergedProfile(db, rows[0], submitted, extracted, {
      resumeFileId: submitted.resumeFileId,
      resumeUrl: submitted.resumeUrl,
    });
    return { candidate, existed: true };
  }
  const merged = mergeProfile(null, submitted, extracted);
  const { rows: inserted } = await db.query(
    `INSERT INTO candidates (
       name, email, phone, resume_url, headline, linkedin_url, current_ctc, expected_ctc,
       notice_period, current_location, resume_file_id
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [
      submitted.name.trim(), email, merged.phone, blank(submitted.resumeUrl), merged.headline,
      merged.linkedin_url, merged.current_ctc, merged.expected_ctc, merged.notice_period,
      merged.current_location, submitted.resumeFileId ?? null,
    ],
  );
  return { candidate: inserted[0], existed: false };
}

/** Recruiter edit. Empty strings clear the optional fields. */
export async function updateCandidateDetails(db, candidate, fields) {
  const email = fields.email.trim().toLowerCase();
  const name = fields.name.trim();
  const { rows: clash } = await db.query(
    'SELECT id FROM candidates WHERE lower(email) = lower($1) AND id <> $2',
    [email, candidate.id],
  );
  if (clash[0]) throw conflict('Another candidate already uses that email');
  if (candidate.user_id) {
    const { rows: userClash } = await db.query(
      'SELECT id FROM users WHERE lower(email) = lower($1) AND id <> $2',
      [email, candidate.user_id],
    );
    if (userClash[0]) throw conflict('Another account already uses that email');
    await db.query('UPDATE users SET email = $2, name = $3 WHERE id = $1', [candidate.user_id, email, name]);
  }
  const { rows } = await db.query(
    `UPDATE candidates SET
       name = $2, email = $3, phone = $4, linkedin_url = $5, headline = $6,
       current_ctc = $7, expected_ctc = $8, notice_period = $9, current_location = $10
     WHERE id = $1 RETURNING *`,
    [
      candidate.id, name, email, blank(fields.phone), blank(fields.linkedinUrl), blank(fields.headline),
      blank(fields.currentCtc), blank(fields.expectedCtc), blank(fields.noticePeriod), blank(fields.currentLocation),
    ],
  );
  return rows[0];
}
