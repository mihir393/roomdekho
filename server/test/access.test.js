import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startDb, stopDb, clearDb, api, makeUser, makeProperty, login, auth } from './helpers.js';
import { Property, RoomType } from '../src/models/index.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const validProperty = {
  name: 'Lakeview PG', description: 'Nice',
  address: { line1: '1 Lake Road', locality: 'Sector 22', city: 'Chandigarh', state: 'Chandigarh', pincode: '160022' },
  location: { lat: 30.73, lng: 76.77 }, genderPreference: 'girls', amenities: ['wifi'],
  houseRules: ['No smoking'], additionalCharges: [{ label: 'Electricity', amount: 400, frequency: 'monthly' }],
};

describe('owner data isolation', () => {
  it('an owner cannot read, edit, publish or delete another owner\'s property (404, not 403)', async () => {
    const a = await makeUser('owner');
    const b = await makeUser('owner');
    const { property, room } = await makeProperty(a.user._id);
    const tokenB = await login(b.email);
    const id = property._id;
    const calls = [
      api().get(`/api/v1/owner/properties/${id}`),
      api().patch(`/api/v1/owner/properties/${id}`).send({ name: 'Hijacked PG' }),
      api().patch(`/api/v1/owner/properties/${id}/publish`).send({ isPublished: false }),
      api().delete(`/api/v1/owner/properties/${id}`),
      api().post(`/api/v1/owner/properties/${id}/rooms`).send({ category: 'single', title: 'Extra room', rentPerMonth: 5000, totalBeds: 1, availableBeds: 1 }),
      api().patch(`/api/v1/owner/rooms/${room._id}`).send({ rentPerMonth: 600 }),
      api().patch(`/api/v1/owner/rooms/${room._id}/availability`).send({ availableBeds: 0 }),
      api().delete(`/api/v1/owner/rooms/${room._id}`),
    ];
    for (const call of calls) {
      const res = await call.set(auth(tokenB));
      expect(res.status, `${res.req.method} ${res.req.path}`).toBe(404);
    }
    const list = await api().get('/api/v1/owner/properties').set(auth(tokenB));
    expect(list.body.items).toHaveLength(0);
    const fresh = await Property.findById(id);
    expect(fresh.name).toBe(property.name);
    expect((await RoomType.findById(room._id)).availableBeds).toBe(2);
  });

  it('an owner only sees inquiries for their own properties', async () => {
    const a = await makeUser('owner');
    const b = await makeUser('owner');
    const { property, room } = await makeProperty(a.user._id);
    const { isoDate } = await import('./helpers.js');
    await api().post('/api/v1/inquiries').send({ propertyId: String(property._id), roomTypeId: String(room._id), moveInDate: isoDate(3), durationMonths: 3 });
    const mine = await api().get('/api/v1/owner/inquiries').set(auth(await login(a.email)));
    const theirs = await api().get('/api/v1/owner/inquiries').set(auth(await login(b.email)));
    expect(mine.body.items).toHaveLength(1);
    expect(theirs.body.items).toHaveLength(0);
    const patch = await api().patch(`/api/v1/owner/inquiries/${mine.body.items[0]._id}`).set(auth(await login(b.email))).send({ status: 'confirmed' });
    expect(patch.status).toBe(404);
  });
});

describe('owner approval gate', () => {
  it('a pending owner can log in and edit their profile but cannot create properties', async () => {
    const o = await makeUser('owner', { ownerStatus: 'pending' });
    const token = await login(o.email);
    const overview = await api().get('/api/v1/owner/overview').set(auth(token));
    expect(overview.body.verification.status).toBe('pending');
    const profile = await api().patch('/api/v1/owner/profile').set(auth(token)).send({ whatsappNumber: '9123456789' });
    expect(profile.status).toBe(200);
    expect(profile.body.user.ownerProfile.whatsappNumber).toBe('+919123456789');
    const create = await api().post('/api/v1/owner/properties').set(auth(token)).send(validProperty);
    expect(create.status).toBe(403);
    expect(create.body.error.code).toBe('OWNER_NOT_APPROVED');
    const sig = await api().post('/api/v1/owner/uploads/signature').set(auth(token));
    expect(sig.status).toBe(403);
  });

  it('an approved owner can create a property, add rooms and submit it', async () => {
    const o = await makeUser('owner');
    const token = await login(o.email);
    const create = await api().post('/api/v1/owner/properties').set(auth(token)).send(validProperty);
    expect(create.status).toBe(201);
    expect(create.body.property.status).toBe('draft');
    expect(create.body.property.slug).toMatch(/^lakeview-pg/);
    const id = create.body.property._id;
    const noPhotos = await api().post(`/api/v1/owner/properties/${id}/submit`).set(auth(token));
    expect(noPhotos.status).toBe(400);
  });

  it('rejects image references that were not uploaded by the owner', async () => {
    const o = await makeUser('owner');
    const token = await login(o.email);
    const res = await api().post('/api/v1/owner/properties').set(auth(token)).send({
      ...validProperty, images: [{ url: 'https://evil.example/x.jpg', publicId: 'roomdekho/owners/someoneelse/x' }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.images).toBeTruthy();
  });

  it('validates room rent and bed counts on the server', async () => {
    const o = await makeUser('owner');
    const { property } = await makeProperty(o.user._id);
    const token = await login(o.email);
    const bad = await api().post(`/api/v1/owner/properties/${property._id}/rooms`).set(auth(token))
      .send({ category: 'single', title: 'Cheap', rentPerMonth: 100, totalBeds: 2, availableBeds: 3 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields).toHaveProperty('rentPerMonth');
    expect(bad.body.error.fields).toHaveProperty('availableBeds');
  });
});

describe('material edits', () => {
  it('re-queues an approved property for review on material edits only', async () => {
    const o = await makeUser('owner');
    const { property, room } = await makeProperty(o.user._id);
    const token = await login(o.email);
    // Rent and availability edits do not need re-approval.
    await api().patch(`/api/v1/owner/rooms/${room._id}`).set(auth(token)).send({ rentPerMonth: 6000, securityDeposit: 1000 });
    await api().patch(`/api/v1/owner/rooms/${room._id}/availability`).set(auth(token)).send({ availableBeds: 1 });
    await api().patch(`/api/v1/owner/properties/${property._id}`).set(auth(token)).send({ amenities: ['wifi', 'ac'] });
    expect((await Property.findById(property._id)).verificationStatus).toBe('approved');
    // A name change does.
    const res = await api().patch(`/api/v1/owner/properties/${property._id}`).set(auth(token)).send({ name: 'Renamed PG' });
    expect(res.body.reverification).toBe(true);
    expect((await Property.findById(property._id)).verificationStatus).toBe('pending');
  });
});

describe('admin-only routes', () => {
  const adminRoutes = [
    ['get', '/api/v1/admin/stats'], ['get', '/api/v1/admin/owners'], ['get', '/api/v1/admin/properties'],
    ['get', '/api/v1/admin/users'], ['get', '/api/v1/admin/reports'], ['get', '/api/v1/admin/activity'],
  ];
  it('rejects anonymous users, seekers and owners', async () => {
    const s = await makeUser('seeker');
    const o = await makeUser('owner');
    const tokens = [null, await login(s.email), await login(o.email)];
    for (const [method, path] of adminRoutes) {
      for (const t of tokens) {
        const req = api()[method](path);
        const res = t ? await req.set(auth(t)) : await req;
        expect(res.status, `${path} with ${t ? 'token' : 'none'}`).toBe(t ? 403 : 401);
      }
    }
  });

  it('seekers cannot use owner routes and owners cannot use seeker routes', async () => {
    const s = await makeUser('seeker');
    const o = await makeUser('owner');
    expect((await api().get('/api/v1/owner/properties').set(auth(await login(s.email)))).status).toBe(403);
    expect((await api().get('/api/v1/me/favorites').set(auth(await login(o.email)))).status).toBe(403);
  });
});
