/**
 * Creates the first admin from environment variables:
 *   ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME (optional)
 * Usage: npm run seed:admin
 */
import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/index.js';

export async function seedAdmin({ email = process.env.ADMIN_EMAIL, password = process.env.ADMIN_PASSWORD, name = process.env.ADMIN_NAME || 'Platform Admin' } = {}) {
  if (!email || !password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters with a letter and a number');
  }
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    if (existing.role !== 'admin') throw new Error(`${email} already exists with role ${existing.role}`);
    return { created: false, user: existing };
  }
  const user = await User.create({ name, email, role: 'admin', passwordHash: await bcrypt.hash(password, env.bcryptCost) });
  return { created: true, user };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await connectDB();
    const { created, user } = await seedAdmin();
    console.log(created ? `Admin created: ${user.email}` : `Admin already exists: ${user.email}`);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}
