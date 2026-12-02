import bcrypt from 'bcryptjs';

let DUMMY;
/** Compared against when the email is unknown, so response time does not reveal which emails exist. */
const dummyHash = (cost) => (DUMMY ||= bcrypt.hashSync('not-a-real-password-1', cost));

/**
 * Built-in provider: bcrypt hashes in the local_credentials table.
 * Used for local development and tests. In production Supabase Auth stores passwords.
 */
export const localProvider = {
  name: 'local',

  /** Creates the credential for a users row that already exists (inside the caller's transaction). */
  async createCredential(cfg, sql, { userId, password }) {
    const hash = await bcrypt.hash(password, cfg.bcryptCost);
    await sql`insert into local_credentials (user_id, password_hash) values (${userId}, ${hash})`;
    return { userId };
  },

  /** Returns true when the password matches. userId may be null (unknown email). */
  async verifyPassword(cfg, sql, { userId, password }) {
    if (!userId) { await bcrypt.compare(password, dummyHash(cfg.bcryptCost)); return false; }
    const [row] = await sql`select password_hash from local_credentials where user_id = ${userId}`;
    if (!row) { await bcrypt.compare(password, dummyHash(cfg.bcryptCost)); return false; }
    return bcrypt.compare(password, row.password_hash);
  },

  async setPassword(cfg, sql, { userId, password }) {
    const hash = await bcrypt.hash(password, cfg.bcryptCost);
    await sql`insert into local_credentials (user_id, password_hash) values (${userId}, ${hash})
      on conflict (user_id) do update set password_hash = excluded.password_hash`;
  },

  async deleteCredential() { /* removed by cascade with the users row */ },
};
