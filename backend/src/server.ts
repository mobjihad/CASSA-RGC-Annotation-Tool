import { createApp } from './app';
import { connectDb } from './config/db';
import { env } from './config/env';
import { logger } from './utils/logger';
import { seedAdmin } from './services/seedService';

async function main(): Promise<void> {
  await connectDb();
  await seedAdmin();
  const app = createApp();
  app.listen(env.PORT, () => logger.info(`backend listening on :${env.PORT}`));
}

main().catch((err) => {
  logger.error(`fatal: ${err instanceof Error ? err.stack : String(err)}`);
  process.exit(1);
});
