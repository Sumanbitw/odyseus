import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { conflict, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { notifyRole } from '../lib/notify.js';

export const onboardingRouter = Router();
onboardingRouter.use(authenticate);

const HR_CATEGORIES = ['verification', 'equipment', 'accounts'];

const patchSchema = z.object({
  status: z.enum(['pending', 'submitted', 'done']).optional(),
  documentName: z.string().trim().min(1).max(200).optional(),
});

onboardingRouter.patch('/:id', requireRole('hr_admin', 'candidate'), validate(patchSchema), async (req, res) => {
  const { rows } = await query(
    `SELECT o.*, a.stage, c.user_id AS candidate_user_id, c.name AS candidate_name
       FROM onboarding_items o JOIN applications a ON a.id = o.application_id
       JOIN candidates c ON c.id = a.candidate_id WHERE o.id = $1`,
    [req.params.id],
  );
  const item = rows[0];
  if (!item) throw notFound('Item not found');
  if (!['accepted', 'pre_boarding'].includes(item.stage)) throw conflict('Pre-boarding is not open for this application');

  let status = req.body.status;
  let documentName = req.body.documentName;
  if (req.user.role === 'candidate') {
    // candidates upload their own documents; everything else is handled by HR
    if (item.candidate_user_id !== req.user.id || item.category !== 'document') throw notFound('Item not found');
    if (item.status === 'done') throw conflict('This document was already verified');
    if (!documentName) throw conflict('Choose a document to upload');
    status = 'submitted';
  } else if (HR_CATEGORIES.includes(item.category) && status === 'submitted') {
    status = 'done';
  }

  const { rows: up } = await query(
    `UPDATE onboarding_items SET status = COALESCE($2, status), document_name = COALESCE($3, document_name),
            completed_at = CASE WHEN COALESCE($2, status) = 'done' THEN now() ELSE NULL END, updated_at = now()
      WHERE id = $1 RETURNING *`,
    [item.id, status ?? null, documentName ?? null],
  );
  await audit(null, req.user, 'onboarding.updated', 'application', item.application_id, {
    item: item.title, status: up[0].status,
  });
  if (req.user.role === 'candidate') {
    await notifyRole(null, 'hr_admin', {
      title: `${item.candidate_name} uploaded: ${item.title}`, link: `/pipeline/${item.application_id}`,
    });
  }
  res.json({ item: up[0] });
});

const addSchema = z.object({
  category: z.enum(['document', 'verification', 'equipment', 'accounts']),
  title: z.string().trim().min(2).max(160),
});

onboardingRouter.post('/application/:applicationId', requireRole('hr_admin'), validate(addSchema), async (req, res) => {
  const { rows } = await query(
    `INSERT INTO onboarding_items (application_id, category, title)
     SELECT id, $2, $3 FROM applications WHERE id = $1 AND stage IN ('accepted','pre_boarding') RETURNING *`,
    [req.params.applicationId, req.body.category, req.body.title],
  );
  if (!rows[0]) throw conflict('Pre-boarding is not open for this application');
  res.status(201).json({ item: rows[0] });
});
