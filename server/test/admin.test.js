import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startDb, stopDb, clearDb, api, makeUser, makeProperty, login, auth } from './helpers.js';
import { ActivityLog, OwnerProfile, Property, User } from '../src/models/index.js';
import { seedAdmin } from '../scripts/seedAdmin.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

async function adminToken() {
  await seedAdmin({ email: 'admin@test.dev', password: 'Admin12345' });
  return login('admin@test.dev', 'Admin12345', '/api/v1/admin/auth/login');
}

describe('admin moderation', () => {
  it('approves and rejects owners (reason required) and logs it', async () => {
    const t = await adminToken();
    const o1 = await makeUser('owner', { ownerStatus: 'pending' });
    const o2 = await makeUser('owner', { ownerStatus: 'pending' });
    const queue = await api().get('/api/v1/admin/owners?status=pending').set(auth(t));
    expect(queue.body.items).toHaveLength(2);
    expect((await api().patch(`/api/v1/admin/owners/${o2.user._id}/verify`).set(auth(t)).send({ decision: 'reject' })).status).toBe(400);
    await api().patch(`/api/v1/admin/owners/${o1.user._id}/verify`).set(auth(t)).send({ decision: 'approve' });
    await api().patch(`/api/v1/admin/owners/${o2.user._id}/verify`).set(auth(t)).send({ decision: 'reject', reason: 'Documents unclear' });
    expect((await OwnerProfile.findOne({ userId: o1.user._id })).verificationStatus).toBe('approved');
    const p2 = await OwnerProfile.findOne({ userId: o2.user._id });
    expect(p2.verificationStatus).toBe('rejected');
    expect(p2.rejectionReason).toBe('Documents unclear');
    const actions = (await ActivityLog.find()).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['owner.approved', 'owner.rejected']));
  });

  it('verifies, removes and restores properties, suspends users and resolves reports, all logged', async () => {
    const t = await adminToken();
    const o = await makeUser('owner');
    const { property } = await makeProperty(o.user._id, { verificationStatus: 'pending' });
    expect((await api().patch(`/api/v1/admin/properties/${property._id}/verify`).set(auth(t)).send({ decision: 'approve' })).status).toBe(200);
    expect((await api().get(`/api/v1/properties/${property.slug}`)).status).toBe(200);

    const rep = await api().post('/api/v1/reports').send({ propertyId: String(property._id), reason: 'wrong_price', details: '<b>Price</b> is wrong' });
    expect(rep.status).toBe(201);
    const reports = await api().get('/api/v1/admin/reports').set(auth(t));
    expect(reports.body.items[0].details).toBe('Price is wrong');

    expect((await api().patch(`/api/v1/admin/properties/${property._id}/remove`).set(auth(t)).send({ remove: true })).status).toBe(400);
    await api().patch(`/api/v1/admin/properties/${property._id}/remove`).set(auth(t)).send({ remove: true, reason: 'Fake photos' });
    expect((await api().get(`/api/v1/properties/${property.slug}`)).status).toBe(404);
    await api().patch(`/api/v1/admin/properties/${property._id}/remove`).set(auth(t)).send({ remove: false });
    expect((await Property.findById(property._id)).isRemoved).toBe(false);

    await api().patch(`/api/v1/admin/reports/${reports.body.items[0]._id}`).set(auth(t)).send({ status: 'action_taken', adminNote: 'Price fixed' });
    await api().patch(`/api/v1/admin/users/${o.user._id}/status`).set(auth(t)).send({ status: 'suspended' });
    expect((await User.findById(o.user._id)).status).toBe('suspended');
    expect((await api().get(`/api/v1/properties/${property.slug}`)).status).toBe(404);

    const log = await api().get('/api/v1/admin/activity').set(auth(t));
    const actions = log.body.items.map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['property.approved', 'property.removed', 'property.restored', 'report.action_taken', 'user.suspended']));
    const filtered = await api().get('/api/v1/admin/activity?action=property.').set(auth(t));
    expect(filtered.body.items.every((a) => a.action.startsWith('property.'))).toBe(true);
  });

  it('returns dashboard stats with a 30-day series', async () => {
    const t = await adminToken();
    const o = await makeUser('owner');
    await makeUser('seeker');
    await makeProperty(o.user._id);
    await makeProperty(o.user._id, { isPublished: false });
    const res = await api().get('/api/v1/admin/stats').set(auth(t));
    expect(res.body.seekers).toBe(1);
    expect(res.body.owners.approved).toBe(1);
    expect(res.body.properties.approved).toBe(2);
    expect(res.body.properties.published).toBe(1);
    expect(res.body.properties.unpublished).toBe(1);
    expect(res.body.beds).toEqual({ total: 8, available: 4 });
    expect(res.body.series).toHaveLength(30);
  });

  it('admins can create further admins; an admin cannot suspend themself', async () => {
    const t = await adminToken();
    const res = await api().post('/api/v1/admin/admins').set(auth(t)).send({ name: 'Second Admin', email: 'two@test.dev', password: 'Admin12345' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('admin');
    const me = await User.findOne({ email: 'admin@test.dev' });
    expect((await api().patch(`/api/v1/admin/users/${me._id}/status`).set(auth(t)).send({ status: 'suspended' })).status).toBe(400);
  });

  it('never leaks password hashes in admin user lists', async () => {
    const t = await adminToken();
    await makeUser('seeker');
    const res = await api().get('/api/v1/admin/users').set(auth(t));
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });
});

describe('security middleware', () => {
  it('blocks NoSQL operator injection in login', async () => {
    await makeUser('seeker');
    const res = await api().post('/api/v1/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
  });

  it('uses the standard error format for unknown routes', async () => {
    const res = await api().get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
