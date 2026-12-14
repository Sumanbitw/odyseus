import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config.js';
import { attachDbUser, query } from './db/pool.js';
import { camelizeResponses } from './lib/camelize.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { requestsRouter } from './routes/requests.js';
import { jobsRouter } from './routes/jobs.js';
import { applicationsRouter } from './routes/applications.js';
import { resumesRouter } from './routes/resumes.js';
import { interviewsRouter } from './routes/interviews.js';
import { offersRouter } from './routes/offers.js';
import { onboardingRouter } from './routes/onboarding.js';
import { referralsRouter } from './routes/referrals.js';
import { reportsRouter } from './routes/reports.js';
import { auditRouter, notificationsRouter, settingsRouter } from './routes/misc.js';
import {
  automationsRouter, compassRouter, integrationsRouter, messagesRouter, planRouter, poolsRouter, templatesRouter,
} from './routes/workspace.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.isProd) app.set('trust proxy', 1); // correct client IPs behind a load balancer
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: false, exposedHeaders: ['Content-Disposition'] }));
  app.use(express.json({ limit: '1mb' }));
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
  app.use(camelizeResponses);
  app.use(attachDbUser);

  const health = async (_req, res) => {
    await query('SELECT 1');
    res.json({ status: 'ok', service: 'odyssey-api' });
  };
  app.get('/api', health);
  app.get('/api/health', health);

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/requests', requestsRouter);
  app.use('/api/jobs', jobsRouter);
  app.use('/api/applications', applicationsRouter);
  app.use('/api/resumes', resumesRouter);
  app.use('/api/interviews', interviewsRouter);
  app.use('/api/offers', offersRouter);
  app.use('/api/onboarding', onboardingRouter);
  app.use('/api/referrals', referralsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/pools', poolsRouter);
  app.use('/api/templates', templatesRouter);
  app.use('/api/messages', messagesRouter);
  app.use('/api/automations', automationsRouter);
  app.use('/api/integrations', integrationsRouter);
  app.use('/api/plan', planRouter);
  app.use('/api/compass', compassRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

// Vercel loads this file and requires a default export that is the Express app.
export default createApp();
