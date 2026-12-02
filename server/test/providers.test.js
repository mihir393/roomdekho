import { describe, it, expect, beforeAll, afterAll, beforeEach, vi, afterEach } from 'vitest';
import { startDb, stopDb, clearDb, api, makeUser, makeProperty, login, auth, sql } from './helpers.js';
import { loadConfig } from '../src/lib/config.js';
import { createUploadTicket, imageBelongsToOwner, sniffImageType } from '../src/services/storage.js';
import { createAccount, authenticate } from '../src/auth/index.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);
afterEach(() => vi.unstubAllGlobals());

const supaCfg = loadConfig({
  NODE_ENV: 'test', DATABASE_URL: process.env.DATABASE_URL, SUPABASE_URL: 'https://abc.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key', BCRYPT_COST: '4',
});

describe('Supabase Storage', () => {
  it('issues a signed upload URL inside the owner folder', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ url: '/object/upload/sign/listing-images/owners/u1/x.jpg?token=t' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const t = await createUploadTicket(supaCfg, 'u1', 'image/jpeg');
    expect(t.provider).toBe('supabase');
    expect(t.method).toBe('PUT');
    expect(t.uploadUrl).toMatch(/^https:\/\/abc\.supabase\.co\/storage\/v1\/object\/upload\/sign\/listing-images\/owners\/u1\//);
    expect(t.image.publicId).toMatch(/^owners\/u1\/[0-9a-f]{24}\.jpg$/);
    expect(t.image.url).toBe(`https://abc.supabase.co/storage/v1/object/public/listing-images/${t.image.publicId}`);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/storage\/v1\/object\/upload\/sign\/listing-images\/owners\/u1\//);
    expect(init.headers.Authorization).toBe('Bearer service-key');
    await expect(createUploadTicket(supaCfg, 'u1', 'application/pdf')).rejects.toThrow(/JPEG/);
  });

  it('accepts only images from the owner\'s own folder with the expected public URL', () => {
    const own = { publicId: 'owners/u1/a.jpg', url: 'https://abc.supabase.co/storage/v1/object/public/listing-images/owners/u1/a.jpg' };
    expect(imageBelongsToOwner(supaCfg, own, 'u1')).toBe(true);
    expect(imageBelongsToOwner(supaCfg, own, 'u2')).toBe(false);
    expect(imageBelongsToOwner(supaCfg, { ...own, url: 'https://evil.example/a.jpg' }, 'u1')).toBe(false);
    expect(imageBelongsToOwner(supaCfg, { publicId: 'owners/u1/../u2/a.jpg', url: own.url }, 'u1')).toBe(false);
  });

  it('recognises image types by their bytes', () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
    expect(sniffImageType(new TextEncoder().encode('<svg onload=alert(1)>'))).toBe(null);
  });
});

describe('Supabase Auth provider', () => {
  it('creates the auth user first and reuses its id; login checks the password with Supabase', async () => {
    const id = '11111111-2222-4333-8444-555555555555';
    const fetchMock = vi.fn(async (url, init) => {
      if (url.endsWith('/auth/v1/admin/users')) {
        const b = JSON.parse(init.body);
        expect(b.email_confirm).toBe(true);
        return new Response(JSON.stringify({ id }), { status: 200 });
      }
      if (url.includes('/auth/v1/token?grant_type=password')) {
        const b = JSON.parse(init.body);
        return b.password === 'Password123'
          ? new Response(JSON.stringify({ user: { id } }), { status: 200 })
          : new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = await createAccount(supaCfg, sql, { name: 'Supa User', email: 'supa@test.dev', password: 'Password123', role: 'seeker' });
    expect(user.id).toBe(id);
    expect((await sql`select count(*)::int as n from local_credentials`)[0].n).toBe(0);
    expect((await authenticate(supaCfg, sql, 'supa@test.dev', 'Password123')).id).toBe(id);
    await expect(authenticate(supaCfg, sql, 'supa@test.dev', 'Wrong1234')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('maps an existing Supabase account to a 409 conflict', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ msg: 'A user with this email address has already been registered' }), { status: 422 })));
    await expect(createAccount(supaCfg, sql, { name: 'X Y', email: 'dupe@test.dev', password: 'Password123', role: 'seeker' }))
      .rejects.toMatchObject({ status: 409 });
  });
});

describe('seeker favourites', () => {
  it('saves, lists and removes favourites; hidden listings drop out of the list', async () => {
    const o = await makeUser('owner');
    const s = await makeUser('seeker');
    const { property } = await makeProperty(o.user.id);
    const t = await login(s.email);
    expect((await api().post(`/api/v1/me/favorites/${property.id}`).set(auth(t))).status).toBe(200);
    expect((await api().post(`/api/v1/me/favorites/${property.id}`).set(auth(t))).status).toBe(200); // idempotent
    let list = await api().get('/api/v1/me/favorites').set(auth(t));
    expect(list.body.items.map((p) => p._id)).toEqual([property.id]);
    await sql`update properties set is_published = false where id = ${property.id}`;
    list = await api().get('/api/v1/me/favorites').set(auth(t));
    expect(list.body.items).toHaveLength(0);
    expect((await api().post(`/api/v1/me/favorites/${property.id}`).set(auth(t))).status).toBe(404);
    expect((await api().delete(`/api/v1/me/favorites/${property.id}`).set(auth(t))).status).toBe(200);
  });

  it('shows a seeker their own inquiry history without the owner id', async () => {
    const o = await makeUser('owner');
    const s = await makeUser('seeker');
    const { property, room } = await makeProperty(o.user.id);
    const t = await login(s.email);
    const d = new Date(); d.setDate(d.getDate() + 2);
    await api().post('/api/v1/inquiries').set(auth(t)).send({ propertyId: property.id, roomTypeId: room.id, moveInDate: d.toISOString().slice(0, 10), durationMonths: 3 });
    const mine = await api().get('/api/v1/me/inquiries').set(auth(t));
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0].propertyId.name).toBe(property.name);
    expect(JSON.stringify(mine.body)).not.toContain(o.user.id);
  });
});
