import { config } from './config.js';
import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { startScheduler } from './scheduler.js';

const app = createApp();

// Vercel imports this file and invokes the exported app. Migrating or calling
// listen() during that import crashes the function (FUNCTION_INVOCATION_FAILED).
// Schema changes stay a manual `npm run migrate` against Supabase.
if (!process.env.VERCEL) {
  await migrate();
  const server = app.listen(config.port, () => {
    console.log(`Odyssey API listening on http://localhost:${config.port}`);
  });
  const stopScheduler = startScheduler();

  const shutdown = () => {
    stopScheduler();
    server.close(() => pool.end().then(() => process.exit(0)));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export default app;
