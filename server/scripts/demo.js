/**
 * Zero-setup demo: starts an in-memory MongoDB, seeds an admin and sample data,
 * then starts the API on PORT (default 4000). Data is lost when the process exits.
 * Usage: npm run demo   (then, in another terminal: npm run dev:client)
 */
import { MongoMemoryServer } from 'mongodb-memory-server';

const mem = await MongoMemoryServer.create();
process.env.MONGODB_URI = mem.getUri('roomdekho');
process.env.ADMIN_EMAIL ||= 'admin@roomdekho.test';
process.env.ADMIN_PASSWORD ||= 'Admin12345';

const { connectDB } = await import('../src/config/db.js');
const { env } = await import('../src/config/env.js');
const { createApp } = await import('../src/app.js');
const { seedSample } = await import('./seedSample.js');

await connectDB(process.env.MONGODB_URI);
await seedSample();
createApp().listen(env.port, () => {
  console.log(`\nRoomDekho demo API on http://localhost:${env.port} (in-memory MongoDB)`);
  console.log(`Admin: ${process.env.ADMIN_EMAIL} / ${process.env.ADMIN_PASSWORD}`);
  console.log('Owner: owner.rakesh@roomdekho.test / Password123 · Seeker: seeker.demo@roomdekho.test / Password123\n');
});

const stop = async () => { await mem.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
