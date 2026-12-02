import 'dotenv/config';
import { loadConfig } from '../src/lib/config.js';
import { createSql } from '../src/lib/db.js';

/** Config + a Postgres client for scripts (uses DATABASE_URL from server/.env). */
export function scriptContext() {
  const cfg = loadConfig(process.env);
  return { cfg, sql: createSql(cfg) };
}

export const isMain = (url) => url === `file://${process.argv[1]}`;
