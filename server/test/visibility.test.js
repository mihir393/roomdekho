import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startDb, stopDb, clearDb, api, makeUser, makeProperty, isoDate } from './helpers.js';
import { User, OwnerProfile, Property, RoomType, Inquiry } from '../src/models/index.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

async function visible(slug) {
  const list = await api().get('/api/v1/properties');
  const detail = await api().get(`/api/v1/properties/${slug}`);
  const recent = await api().get('/api/v1/properties/featured?type=recent');
  const inList = list.body.items.some((p) => p.slug === slug);
  const inRecent = recent.body.items.some((p) => p.slug === slug);
  expect(inList).toBe(detail.status === 200);
  expect(inRecent).toBe(detail.status === 200);
  return detail.status === 200;
}

describe('public visibility rule', () => {
  it('shows an approved, published property of an active, approved owner', async () => {
    const o = await makeUser('owner');
    const { property } = await makeProperty(o.user._id);
    expect(await visible(property.slug)).toBe(true);
  });

  it.each([
    ['unapproved property', { verificationStatus: 'pending' }],
    ['rejected property', { verificationStatus: 'rejected' }],
    ['unpublished property', { isPublished: false }],
    ['removed property', { isRemoved: true }],
  ])('hides an %s (list, featured and direct link)', async (_label, overrides) => {
    const o = await makeUser('owner');
    const { property } = await makeProperty(o.user._id, overrides);
    expect(await visible(property.slug)).toBe(false);
    const res = await api().get(`/api/v1/properties/${property.slug}`);
    expect(res.status).toBe(404);
  });

  it('hides listings of a suspended owner', async () => {
    const o = await makeUser('owner');
    const { property } = await makeProperty(o.user._id);
    await User.updateOne({ _id: o.user._id }, { status: 'suspended' });
    expect(await visible(property.slug)).toBe(false);
  });

  it.each(['pending', 'rejected'])('hides listings of a %s owner', async (ownerStatus) => {
    const o = await makeUser('owner');
    const { property } = await makeProperty(o.user._id);
    await OwnerProfile.updateOne({ userId: o.user._id }, { verificationStatus: ownerStatus });
    expect(await visible(property.slug)).toBe(false);
  });

  it('never exposes the raw WhatsApp number, owner id or moderation fields on the detail page', async () => {
    const o = await makeUser('owner');
    const { property } = await makeProperty(o.user._id);
    const res = await api().get(`/api/v1/properties/${property.slug}`);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('9876543210');
    expect(body).not.toContain(String(o.user._id));
    expect(res.body.property).not.toHaveProperty('rejectionReason');
    expect(res.body.property.owner.verified).toBe(true);
    expect(Buffer.from(res.body.property.contactToken, 'base64').toString()).toBe('919876543210');
  });

  it('inquiries and reports are refused for hidden listings', async () => {
    const o = await makeUser('owner');
    const { property, room } = await makeProperty(o.user._id, { isPublished: false });
    const inq = await api().post('/api/v1/inquiries').send({ propertyId: String(property._id), roomTypeId: String(room._id), moveInDate: isoDate(1), durationMonths: 1 });
    expect(inq.status).toBe(404);
    const rep = await api().post('/api/v1/reports').send({ propertyId: String(property._id), reason: 'fake_listing' });
    expect(rep.status).toBe(404);
  });
});

describe('search and filters', () => {
  it('filters by rent (lowest active room), room type, gender, amenities and duration, and sorts by price', async () => {
    const o = await makeUser('owner');
    const { property: cheap } = await makeProperty(o.user._id, { genderPreference: 'boys', amenities: ['wifi', 'food'] }, { rentPerMonth: 4000, category: 'triple', minDurationMonths: 1 });
    const { property: mid } = await makeProperty(o.user._id, { genderPreference: 'girls', amenities: ['wifi'] }, { rentPerMonth: 7000, category: 'double', minDurationMonths: 6 });
    const { property: pricey } = await makeProperty(o.user._id, { genderPreference: 'co-living', amenities: ['ac', 'gym'] }, { rentPerMonth: 15000, category: 'private', minDurationMonths: 3 });
    const q = async (qs) => (await api().get(`/api/v1/properties?${qs}`)).body.items.map((p) => p.slug);

    expect(await q('minRent=5000&maxRent=10000')).toEqual([mid.slug]);
    expect(await q('roomCategory=triple&roomCategory=private&sort=price_asc')).toEqual([cheap.slug, pricey.slug]);
    expect(await q('roomCategory[]=double')).toEqual([mid.slug]);
    expect(await q('gender=girls')).toEqual([mid.slug]);
    expect(await q('amenities=wifi,food')).toEqual([cheap.slug]);
    expect(await q('duration=3&sort=price_desc')).toEqual([pricey.slug, cheap.slug]);
    expect(await q('sort=price_desc')).toEqual([pricey.slug, mid.slug, cheap.slug]);
    expect(await q('locality=sector 32&city=chandigarh')).toHaveLength(3);
    expect(await q('city=Mumbai')).toEqual([]);
  });

  it('supports text search, pagination and distance when a location is given', async () => {
    const o = await makeUser('owner');
    await makeProperty(o.user._id, { name: 'Sunrise Boys PG' });
    await makeProperty(o.user._id, { name: 'Far Away PG', location: { type: 'Point', coordinates: [77.6245, 12.9352] } });
    const text = await api().get('/api/v1/properties?q=sunrise');
    expect(text.body.items.map((p) => p.name)).toEqual(['Sunrise Boys PG']);
    const page = await api().get('/api/v1/properties?limit=1&page=2&sort=newest');
    expect(page.body.items).toHaveLength(1);
    expect(page.body.total).toBe(2);
    expect(page.body.pages).toBe(2);
    const near = await api().get('/api/v1/properties?lat=30.76&lng=76.77&radiusKm=5&sort=distance');
    expect(near.body.hasDistance).toBe(true);
    expect(near.body.items).toHaveLength(1);
    expect(near.body.items[0].distanceKm).toBeLessThan(5);
    const noGeo = await api().get('/api/v1/properties');
    expect(noGeo.body.hasDistance).toBe(false);
    expect(noGeo.body.items[0].distanceKm).toBeUndefined();
    expect((await api().get('/api/v1/properties?limit=500')).status).toBe(400);
  });
});

describe('inquiries', () => {
  it('logs an inquiry with a server-side estimate snapshot and never changes availability', async () => {
    const o = await makeUser('owner');
    const { property, room } = await makeProperty(o.user._id, {
      additionalCharges: [{ label: 'Electricity', amount: 500, frequency: 'monthly' }, { label: 'Kit', amount: 1000, frequency: 'one_time' }],
    });
    const res = await api().post('/api/v1/inquiries').send({
      propertyId: String(property._id), roomTypeId: String(room._id), moveInDate: isoDate(7), durationMonths: 6,
      estimatedTotal: 1, // ignored: the server computes it
    });
    expect(res.status).toBe(201);
    expect(res.body.inquiry.estimatedTotal).toBe(5500 * 6 + 500 * 6 + 1000 + 5500);
    expect((await RoomType.findById(room._id)).availableBeds).toBe(2);
    expect((await Property.findById(property._id)).inquiryCount).toBe(1);
    expect(await Inquiry.countDocuments()).toBe(1);
  });

  it('validates duration against the minimum stay and the move-in window', async () => {
    const o = await makeUser('owner');
    const { property, room } = await makeProperty(o.user._id, {}, { minDurationMonths: 6 });
    const base = { propertyId: String(property._id), roomTypeId: String(room._id) };
    expect((await api().post('/api/v1/inquiries').send({ ...base, moveInDate: isoDate(1), durationMonths: 3 })).status).toBe(400);
    expect((await api().post('/api/v1/inquiries').send({ ...base, moveInDate: isoDate(1), durationMonths: 4 })).status).toBe(400);
    expect((await api().post('/api/v1/inquiries').send({ ...base, moveInDate: isoDate(-5), durationMonths: 6 })).status).toBe(400);
    expect((await api().post('/api/v1/inquiries').send({ ...base, moveInDate: isoDate(250), durationMonths: 6 })).status).toBe(400);
    expect((await api().post('/api/v1/inquiries').send({ ...base, moveInDate: isoDate(0), durationMonths: 12 })).status).toBe(201);
  });

  it('marks inquiries for full rooms as waitlist', async () => {
    const o = await makeUser('owner');
    const { property, room } = await makeProperty(o.user._id, {}, { availableBeds: 0 });
    const res = await api().post('/api/v1/inquiries').send({ propertyId: String(property._id), roomTypeId: String(room._id), moveInDate: isoDate(1), durationMonths: 1 });
    expect(res.body.inquiry.waitlist).toBe(true);
  });

  it('owner availability changes show publicly at once', async () => {
    const o = await makeUser('owner');
    const { property, room } = await makeProperty(o.user._id);
    const { login, auth } = await import('./helpers.js');
    await api().patch(`/api/v1/owner/rooms/${room._id}/availability`).set(auth(await login(o.email))).send({ availableBeds: 0 });
    const detail = await api().get(`/api/v1/properties/${property.slug}`);
    expect(detail.body.rooms[0].availableBeds).toBe(0);
  });
});
