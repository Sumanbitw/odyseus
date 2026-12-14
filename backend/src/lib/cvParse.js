/**
 * Pull the fields recruiters keep retyping out of résumé text.
 * Anything missing stays unset so a person can type it in.
 */

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const NOT_NAME = /resume|curriculum|vitae|\bcv\b|engineer|developer|designer|manager|profile|objective|summary|experience|education|skills|contact|phone|email|address|professional|linkedin|github|portfolio/i;

export function parseResumeText(raw) {
  const text = String(raw || '').replace(/\r/g, '');
  const lines = text
    .split('\n')
    .flatMap((line) => line.split(/\s*[|•]\s*/))
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const extracted = {};

  const email = extractEmail(text);
  const phone = extractPhone(text);
  const linkedinUrl = extractLinkedIn(text);
  const name = extractName(lines);
  if (email) extracted.email = email;
  if (phone) extracted.phone = phone;
  if (linkedinUrl) extracted.linkedinUrl = linkedinUrl;
  if (name) extracted.name = name;

  let currentCtc = null;
  let expectedCtc = null;
  let noticePeriod = null;
  let currentLocation = null;

  for (const line of lines) {
    const expected = labeled(line, /^(?:expected|desired)\s*(?:ctc|salary|compensation)\b|^(?:ectc|e-ctc)\b/i);
    if (expected && !expectedCtc) expectedCtc = expected;
    const current = labeled(line, /^(?:current|present)\s*(?:ctc|salary|compensation)\b/i);
    if (current && !currentCtc) currentCtc = current;
    if (!currentCtc && !expected) {
      const plain = labeled(line, /^ctc\b/i);
      if (plain) currentCtc = plain;
    }
    const notice = labeled(line, /^(?:notice\s*period|joining\s*timeline|np)\b/i);
    if (notice && !noticePeriod) noticePeriod = notice;
    const location = labeled(line, /^(?:current\s*location|present\s*location|based\s+in|located\s+in|location)\b/i);
    if (location && !currentLocation) currentLocation = location;
    const headline = labeled(line, /^(?:headline|current\s+role|current\s+designation|designation|job\s+title|position)\b/i);
    if (headline && !extracted.headline) extracted.headline = headline;
  }

  if (!noticePeriod && /immediate\s+join/i.test(text)) noticePeriod = 'Immediate';
  if (currentCtc) extracted.currentCtc = currentCtc;
  if (expectedCtc) extracted.expectedCtc = expectedCtc;
  if (noticePeriod) extracted.noticePeriod = noticePeriod;
  if (currentLocation) extracted.currentLocation = currentLocation;
  if (!extracted.headline) {
    const headline = inferHeadline(lines, name);
    if (headline) extracted.headline = headline;
  }
  return extracted;
}

function labeled(line, labelRe) {
  if (!labelRe.test(line)) return null;
  const rest = line.replace(labelRe, '').replace(/^[\s:–—-]+/, '');
  return tidy(rest);
}

function tidy(value) {
  let v = String(value).replace(/[|•].*$/, '').replace(/\s+/g, ' ').trim();
  v = v.replace(/[.,;]+$/, '').trim();
  if (!v || v.length > 80) return null;
  if (/^(n\/a|na|nil|none|not specified|-)$/i.test(v)) return null;
  return v;
}

function extractEmail(text) {
  const matches = text.match(EMAIL_RE) || [];
  return matches.map((e) => e.toLowerCase()).find((e) => !e.startsWith('noreply@')) || null;
}

function extractPhone(text) {
  const labeledPhone = text.match(/(?:phone|mobile|tel|cell)\s*[:\-–—]?\s*(\+?\d[\d\s().-]{7,18}\d)/i);
  if (labeledPhone) return cleanPhone(labeledPhone[1]);
  const contact = text.match(/contact(?:\s*(?:no\.?|number))?\s*[:\-–—]?\s*(\+?\d[\d\s().-]{7,18}\d)/i);
  if (contact) return cleanPhone(contact[1]);
  const intl = text.match(/(?:\+\d{1,3})[\s.-]?\d[\d\s().-]{6,16}\d/);
  if (intl) return cleanPhone(intl[0]);
  const local = text.match(/(?<!\d)[6-9]\d{4}[\s-]?\d{5}(?!\d)/);
  if (local) return cleanPhone(local[0]);
  return null;
}

function cleanPhone(value) {
  const compact = value.replace(/[().]/g, ' ').replace(/[\s-]+/g, ' ').trim();
  if (compact.replace(/\D/g, '').length < 10) return null;
  return compact.slice(0, 40);
}

function extractLinkedIn(text) {
  const match = text.match(/(?:https?:\/\/)?(?:[\w.-]+\.)?linkedin\.com\/in\/[a-z0-9_%-]+/i);
  if (!match) return null;
  let url = match[0].replace(/[),.;]+$/, '');
  if (!/^https?:/i.test(url)) url = `https://${url}`;
  return url.slice(0, 300);
}

function extractName(lines) {
  for (const line of lines.slice(0, 8)) {
    if (line.includes('@') || /https?:|linkedin|github/i.test(line)) continue;
    if (NOT_NAME.test(line)) continue;
    if (/^\d/.test(line)) continue;
    const words = line.split(/\s+/);
    if (words.length < 2 || words.length > 4) continue;
    if (words.every((word) => /^\p{L}[\p{L}.'-]*$/u.test(word))) return presentName(line);
  }
  return null;
}

const ROLE = /\b(engineer|developer|designer|manager|analyst|consultant|architect|director|specialist|executive|lead|intern|recruiter|scientist|officer|associate)\b/i;

function inferHeadline(lines, name) {
  const nameAt = name
    ? lines.findIndex((line) => presentName(line).toLowerCase() === name.toLowerCase())
    : -1;
  const nearby = nameAt >= 0 ? lines.slice(nameAt + 1, nameAt + 5) : lines.slice(0, 8);
  return nearby.find(looksLikeHeadline) || null;
}

function looksLikeHeadline(line) {
  if (!line || line.length > 80 || line.split(/\s+/).length > 10) return false;
  if (line.includes('@') || /https?:|linkedin\.com/i.test(line)) return false;
  if (/^(summary|experience|education|skills|projects|contact|profile|objective|email|e-mail|phone|mobile|tel|notice|location)\b/i.test(line)) return false;
  if (/^(current|expected|present)\s+(ctc|salary|location|compensation)\b/i.test(line)) return false;
  return ROLE.test(line);
}

function presentName(line) {
  const letters = line.replace(/[^\p{L}]/gu, '');
  if (!letters || letters !== letters.toUpperCase()) return line;
  return line.toLowerCase().replace(/\p{L}+/gu, (word) => word.charAt(0).toUpperCase() + word.slice(1));
}
