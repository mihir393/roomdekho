import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';

async function main() {
  await connectDB();
  // Optional bootstrap for hosts without a shell: creates the first admin from env vars if none exists.
  if (process.env.SEED_ADMIN_ON_START === 'true' && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const { seedAdmin } = await import('../scripts/seedAdmin.js');
    const { created, user } = await seedAdmin().catch((e) => { console.error('Admin seed failed:', e.message); return {}; });
    if (created) console.log(`First admin created: ${user.email}`);
  }
  const app = createApp();
  app.listen(env.port, () => console.log(`RoomDekho API listening on http://localhost:${env.port}`));
}

main().catch((err) => {
  console.error('Failed to start server', err);
  process.exit(1);
});
