/* Node entry for local development: `npm run dev -w server`. Serves the API and dev uploads. */
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from './app.js';
import { loadConfig } from './lib/config.js';

export const UPLOAD_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../uploads');

const safe = (rel) => {
  const full = path.resolve(UPLOAD_DIR, rel);
  if (!full.startsWith(UPLOAD_DIR + path.sep)) throw new Error('bad path');
  return full;
};

export const localStore = {
  async save(rel, bytes) {
    const full = safe(rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, bytes);
  },
  async remove(rel) { await fs.rm(safe(rel), { force: true }); },
};

export function createNodeApp() {
  const app = createApp({
    localStore,
    remoteAddr: (c) => c.env?.incoming?.socket?.remoteAddress,
  });
  return app;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const cfg = loadConfig(process.env);
  const port = Number(process.env.PORT || 4000);
  const root = new (await import('hono')).Hono();
  root.use('/uploads/*', serveStatic({ root: path.relative(process.cwd(), path.resolve(UPLOAD_DIR, '..')) || '.' }));
  root.route('/', createNodeApp());
  serve({ fetch: root.fetch, port }, () => {
    console.log(`RoomDekho API on http://localhost:${port} (auth: ${cfg.authProvider}, storage: ${cfg.storageProvider})`);
  });
}
