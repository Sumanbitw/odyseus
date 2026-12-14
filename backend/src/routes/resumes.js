import { Router } from 'express';
import { query } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { forbidden, notFound } from '../lib/errors.js';
import { canManageApplication, loadApplicationContext } from '../lib/pipeline.js';
import {
  insertResumeFile, parseResumeBuffer, readUploadedResume, resumeUpload, safeFileName,
} from '../lib/resumes.js';

export const resumesRouter = Router();
resumesRouter.use(authenticate);

resumesRouter.post('/', resumeUpload, async (req, res) => {
  const file = readUploadedResume(req.file);
  const extracted = await parseResumeBuffer(file.buffer, file.fileName, file.mime);
  const resumeFile = await insertResumeFile(queryable(req), {
    fileName: file.fileName, mime: file.mime, bytes: file.buffer, uploadedBy: req.user.id,
  });
  res.status(201).json({ resumeFile, extracted });
});

resumesRouter.get('/:id', async (req, res) => {
  const file = await loadReadableResume(req.user, req.params.id);
  res.setHeader('Content-Type', file.mime);
  res.setHeader('Content-Disposition', `inline; filename="${safeFileName(file.file_name)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(file.bytes);
});

function queryable() {
  return { query };
}

async function loadReadableResume(user, fileId) {
  const { rows } = await query(
    'SELECT id, file_name, mime, uploaded_by FROM resume_files WHERE id = $1',
    [fileId],
  );
  const meta = rows[0];
  if (!meta) throw notFound('Resume not found');
  if (meta.uploaded_by !== user.id) {
    const { rows: apps } = await query(
      `SELECT a.id, c.user_id AS candidate_user_id
         FROM applications a
         JOIN candidates c ON c.id = a.candidate_id
        WHERE a.resume_file_id = $1 OR c.resume_file_id = $1`,
      [fileId],
    );
    let allowed = false;
    for (const app of apps) {
      if (user.role === 'candidate' && app.candidate_user_id === user.id) {
        allowed = true;
        break;
      }
      const ctx = await loadApplicationContext(null, app.id);
      if (canManageApplication(user, ctx)) {
        allowed = true;
        break;
      }
      const { rows: panel } = await query(
        `SELECT 1 FROM interview_panel p
           JOIN interviews i ON i.id = p.interview_id
          WHERE i.application_id = $1 AND p.user_id = $2 AND i.status <> 'cancelled'`,
        [app.id, user.id],
      );
      if (panel.length) {
        allowed = true;
        break;
      }
    }
    if (!allowed) throw forbidden();
  }
  const { rows: full } = await query('SELECT file_name, mime, bytes FROM resume_files WHERE id = $1', [fileId]);
  return full[0];
}
