import path from 'node:path';
import multer from 'multer';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { badRequest, forbidden } from './errors.js';
import { parseResumeText } from './cvParse.js';

const PDF = 'application/pdf';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
});

export function resumeUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(badRequest('Resume must be 8 MB or smaller'));
    return next(badRequest('Could not read that file'));
  });
}

export function safeFileName(name) {
  const base = path.basename(name || 'resume').replace(/[^\w.\- ()]/g, '_').slice(0, 120);
  return base || 'resume';
}

export function readUploadedResume(file) {
  if (!file?.buffer?.length) throw badRequest('Choose a resume file');
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ext === '.doc') throw badRequest('Save the resume as PDF or .docx and upload that');
  const mime = detectMime(file.buffer, ext, file.mimetype);
  return { buffer: file.buffer, mime, fileName: safeFileName(file.originalname) };
}

function detectMime(buffer, ext, mime) {
  const pdfMagic = buffer.subarray(0, 5).toString('latin1') === '%PDF-';
  const zipMagic = buffer[0] === 0x50 && buffer[1] === 0x4b;
  if (ext === '.pdf' || mime === PDF || pdfMagic) {
    if (!pdfMagic) throw badRequest('That file is not a PDF');
    return PDF;
  }
  if (ext === '.docx' || mime === DOCX || zipMagic) {
    if (!zipMagic) throw badRequest('That file is not a Word document');
    return DOCX;
  }
  throw badRequest('Upload a PDF or Word (.docx) resume');
}

export async function parseResumeBuffer(buffer, fileName, mime) {
  try {
    const text = mime === PDF ? await pdfToText(buffer) : await docxToText(buffer);
    return parseResumeText(text);
  } catch (err) {
    console.error('[resume] could not read text from', fileName, err?.message || err);
    return {};
  }
}

async function pdfToText(buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const pageCount = Math.min(pdf.numPages || 1, 15);
  const { text } = await extractText(pdf, {
    mergePages: true,
    pages: Array.from({ length: pageCount }, (_, i) => i + 1),
  });
  return Array.isArray(text) ? text.join('\n') : text;
}

async function docxToText(buffer) {
  const result = await mammoth.extractRawText({ buffer });
  return result.value || '';
}

export async function insertResumeFile(db, { fileName, mime, bytes, uploadedBy }) {
  const { rows } = await db.query(
    `INSERT INTO resume_files (file_name, mime, bytes, uploaded_by) VALUES ($1,$2,$3,$4) RETURNING id, file_name`,
    [fileName, mime, bytes, uploadedBy ?? null],
  );
  return { id: rows[0].id, fileName: rows[0].file_name };
}

export async function getOwnedResume(db, id, userId) {
  const { rows } = await db.query(
    'SELECT id, file_name, mime, bytes, uploaded_by FROM resume_files WHERE id = $1',
    [id],
  );
  if (!rows[0]) throw badRequest('Upload the resume again');
  if (rows[0].uploaded_by !== userId) throw forbidden('That resume upload is not yours');
  return rows[0];
}

/** Parse a résumé this user just uploaded. Missing file id means there is nothing to read. */
export async function extractionFor(db, resumeFileId, userId) {
  if (!resumeFileId) return {};
  const file = await getOwnedResume(db, resumeFileId, userId);
  return parseResumeBuffer(file.bytes, file.file_name, file.mime);
}
