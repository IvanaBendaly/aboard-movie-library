import { createDatabase } from './db.js';
import { createApp } from './app.js';
import { readConfig } from './config.js';
import { localModels } from './ai/local.js';
const config = readConfig();
const db = createDatabase(config.DATABASE_URL);
await db.$connect();
const app = createApp(db, config, {
  models: config.LOCAL_MODELS === 'true' ? localModels(config) : undefined,
});
const server = app.listen(config.PORT, () =>
  console.log(`FRAME API listening on ${config.PORT}`),
);
// Films added later, by an admin or a seed, are picked up within a minute.
const prepare = app.locals.prepare as () => Promise<void>;
void prepare();
setInterval(() => void prepare(), 60_000).unref();
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  const deadline = setTimeout(() => process.exit(1), 10_000);
  deadline.unref();
  server.close(() => {
    void db.$disconnect().then(() => {
      clearTimeout(deadline);
      process.exit(0);
    });
  });
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
