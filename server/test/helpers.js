import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { User, OwnerProfile, Property, RoomType } from '../src/models/index.js';
import { refreshPropertyRoomStats } from '../src/services/propertyStats.js';

let mem;

/** Uses MONGODB_TEST_URI when set, otherwise an in-memory MongoDB. */
export async function startDb() {
  let uri = process.env.MONGODB_TEST_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    mem = await MongoMemoryServer.create();
    uri = mem.getUri();
  }
  await mongoose.connect(uri, { dbName: `roomdekho_test_${process.pid}_${Date.now()}` });
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}

export async function stopDb() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (mem) await mem.stop();
}

export async function clearDb() {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

export const app = createApp();
export const api = () => request(app);

let n = 0;
export async function makeUser(role = 'seeker', { status = 'active', ownerStatus = 'approved', password = 'Password123' } = {}) {
  n += 1;
  const email = `${role}${n}@test.dev`;
  const user = await User.create({ name: `${role} ${n}`, email, phone: '+919876543210', role, status, passwordHash: await bcrypt.hash(password, 4) });
  if (role === 'owner') await OwnerProfile.create({ userId: user._id, whatsappNumber: '+919876543210', verificationStatus: ownerStatus });
  return { user, email, password };
}

export async function login(email, password = 'Password123', path = '/api/v1/auth/login') {
  const res = await api().post(path).send({ email, password });
  return res.body.accessToken;
}

export const auth = (token) => ({ Authorization: `Bearer ${token}` });

export async function makeProperty(ownerId, overrides = {}, roomOverrides = {}) {
  n += 1;
  const property = await Property.create({
    ownerId, name: `Test PG ${n}`, slug: `test-pg-${n}`, description: 'desc',
    address: { line1: '1 Road', locality: 'Sector 32', city: 'Chandigarh', state: 'Chandigarh', pincode: '160030' },
    location: { type: 'Point', coordinates: [76.7735, 30.7614] }, genderPreference: 'boys',
    amenities: ['wifi'], images: [{ url: 'http://localhost:4000/uploads/x.jpg', publicId: 'seed/x' }],
    additionalCharges: [], isPublished: true, verificationStatus: 'approved', submittedAt: new Date(),
    ...overrides,
  });
  const room = await RoomType.create({
    propertyId: property._id, category: 'double', title: 'Double', rentPerMonth: 5500, securityDeposit: 5500,
    minDurationMonths: 1, totalBeds: 4, availableBeds: 2, ...roomOverrides,
  });
  await refreshPropertyRoomStats(property._id);
  return { property, room };
}

export const isoDate = (offsetDays = 0) => {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
