import { config } from './config.js';
import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { startScheduler } from './scheduler.js';

await migrate();
const app = createApp();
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
