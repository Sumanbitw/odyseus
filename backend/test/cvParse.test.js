import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { parseResumeText } from '../src/lib/cvParse.js';
import { mergeProfile, profileFromResume } from '../src/lib/candidates.js';
import { parseResumeBuffer } from '../src/lib/resumes.js';

const SAMPLE = `
CURRICULUM VITAE

Ananya Rao
Backend engineer
Email: Ananya.Rao@Example.com
Phone: +91 98450 11220
LinkedIn: linkedin.com/in/ananya-rao
Current location: Bengaluru
Current CTC: 18 LPA | Expected CTC: 24 LPA
Notice period: 30 days
`;

test('reads contact, pay and notice lines from résumé text', () => {
  const got = parseResumeText(SAMPLE);
  assert.equal(got.name, 'Ananya Rao');
  assert.equal(got.email, 'ananya.rao@example.com');
  assert.equal(got.phone, '+91 98450 11220');
  assert.equal(got.linkedinUrl, 'https://linkedin.com/in/ananya-rao');
  assert.equal(got.currentLocation, 'Bengaluru');
  assert.equal(got.currentCtc, '18 LPA');
  assert.equal(got.expectedCtc, '24 LPA');
  assert.equal(got.noticePeriod, '30 days');
  assert.equal(got.headline, 'Backend engineer');
});

test('reads an all-caps name and the role line under it', () => {
  const got = parseResumeText('STUTI MOUDGIL\nSales Manager  ·  6 years 10 months\nEmail: stuti@example.com\nPhone: 8757748280');
  assert.equal(got.name, 'Stuti Moudgil');
  assert.equal(got.headline, 'Sales Manager · 6 years 10 months');
  assert.equal(got.phone, '8757748280');
});

test('a candidate résumé replaces stored details and keeps anything it does not mention', () => {
  const got = profileFromResume(
    { name: 'Old Name', phone: '+91 90000 00000', headline: null, current_ctc: '9 LPA', current_location: 'Delhi' },
    { name: 'Ananya Rao', phone: '+91 98450 11220', headline: 'Backend engineer', currentLocation: 'Bengaluru' },
  );
  assert.equal(got.name, 'Ananya Rao');
  assert.equal(got.phone, '+91 98450 11220');
  assert.equal(got.headline, 'Backend engineer');
  assert.equal(got.current_location, 'Bengaluru');
  assert.equal(got.current_ctc, '9 LPA');
});

test('treats an immediate joiner line as the notice period', () => {
  const got = parseResumeText('Dev Patel\nEmail: dev@example.com\nImmediate joiner\nBased in Pune');
  assert.equal(got.name, 'Dev Patel');
  assert.equal(got.noticePeriod, 'Immediate');
  assert.equal(got.currentLocation, 'Pune');
  assert.equal(got.currentCtc, undefined);
});

test('a cleared form field is not filled back in from the résumé', () => {
  const extracted = { phone: '+91 98450 11220', currentCtc: '18 LPA', expectedCtc: '24 LPA' };
  const merged = mergeProfile(null, { phone: '', currentCtc: '20 LPA' }, extracted);
  assert.equal(merged.phone, null);
  assert.equal(merged.current_ctc, '20 LPA');
  assert.equal(merged.expected_ctc, '24 LPA');
});

test('stored values are kept when the form leaves them blank', () => {
  const merged = mergeProfile(
    { phone: '+91 90000 00000', current_ctc: '18 LPA', linkedin_url: null },
    { phone: '' },
    { phone: '+91 11111 11111', linkedinUrl: 'https://linkedin.com/in/kept' },
  );
  assert.equal(merged.phone, '+91 90000 00000');
  assert.equal(merged.current_ctc, '18 LPA');
  assert.equal(merged.linkedin_url, 'https://linkedin.com/in/kept');
});

test('a PDF résumé round-trips through the text extractor', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let y = 720;
  for (const line of ['Kabir Shah', 'Platform engineer, 7 yrs', 'Email: kabir.shah@example.com', 'Phone: +91 98200 44110', 'Current CTC: 22 LPA', 'Expected CTC: 28 LPA', 'Notice period: 60 days', 'Current location: Mumbai']) {
    page.drawText(line, { x: 50, y, size: 12, font });
    y -= 18;
  }
  const got = await parseResumeBuffer(Buffer.from(await doc.save()), 'kabir.pdf', 'application/pdf');
  assert.equal(got.name, 'Kabir Shah');
  assert.equal(got.email, 'kabir.shah@example.com');
  assert.equal(got.phone, '+91 98200 44110');
  assert.equal(got.currentCtc, '22 LPA');
  assert.equal(got.expectedCtc, '28 LPA');
  assert.equal(got.noticePeriod, '60 days');
  assert.equal(got.currentLocation, 'Mumbai');
  assert.equal(got.headline, 'Platform engineer, 7 yrs');
});
