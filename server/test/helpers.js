import postgres from 'postgres';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/lib/config.js';
import { getSql, closeShared, textArray } from '../src/lib/db.js';
import { refreshPropertyRoomStats } from '../src/services/propertyStats.js';
import { createAccount } from '../src/auth/index.js';
import { seedAdmin as seedAdminScript } from '../scripts/seedAdmin.js';
import { migrate } from '../scripts/migrate.js';

export const cfg = loadConfig(process.env);
export const sql = getSql(cfg).sql;
const dbName = new URL(process.env.DATABASE_URL).pathname.slice(1);

export async function startDb() {
  const admin = postgres(process.env.TEST_ADMIN_DATABASE_URL, { onnotice: () => {} });
  const [exists] = await admin`select 1 from pg_database where datname = ${dbName}`;
  if (!exists) await admin.unsafe(`create database "${dbName}"`);
  await admin.end();
  await migrate(sql, { log: () => {} });
}

export async function stopDb() {
  await closeShared();
  const admin = postgres(process.env.TEST_ADMIN_DATABASE_URL, { onnotice: () => {} });
  await admin.unsafe(`drop database if exists "${dbName}" with (force)`);
  await admin.end();
}

export async function clearDb() {
  await sql`truncate users, properties, inquiries, reports, activity_logs, rate_limits cascade`;
}

export const app = createApp();

/** A small supertest-style client over app.request(). An agent keeps cookies between calls. */
function client(jar) {
  const call = (method, path) => {
    const headers = {};
    let payload;
    const req = {
      method: method.toUpperCase(), path,
      set(h) { Object.assign(headers, h); return req; },
      send(b) { payload = b; return req; },
      async exec() {
        const h = { ...headers };
        if (payload !== undefined) h['content-type'] = 'application/json';
        if (jar && jar.size) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
        const res = await app.request(path, { method: req.method, headers: h, body: payload !== undefined ? JSON.stringify(payload) : undefined });
        const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
        if (jar) {
          for (const c of setCookies) {
            const [kv] = c.split(';');
            const [k, ...v] = kv.split('=');
            const val = v.join('=');
            if (!val || /max-age=0/i.test(c)) jar.delete(k); else jar.set(k, val);
          }
        }
        const text = await res.text();
        let body = {};
        try { body = text ? JSON.parse(text) : {}; } catch { body = text; }
        return { status: res.status, body, headers: { 'set-cookie': setCookies }, req: { method: req.method, path } };
      },
      then(resolve, reject) { return req.exec().then(resolve, reject); },
    };
    return req;
  };
  return {
    get: (p) => call('get', p), post: (p) => call('post', p), patch: (p) => call('patch', p),
    put: (p) => call('put', p), delete: (p) => call('delete', p),
  };
}
export const api = () => client(null);
export const agent = () => client(new Map());

let n = 0;
export async function makeUser(role = 'seeker', { status = 'active', ownerStatus = 'approved', password = 'Password123' } = {}) {
  n += 1;
  const email = `${role}${n}@test.dev`;
  const user = await createAccount(cfg, sql, {
    name: `${role} ${n}`, email, phone: '+919876543210', password, role,
    whatsappNumber: role === 'owner' ? '+919876543210' : undefined,
  });
  if (status !== 'active') await sql`update users set status = ${status} where id = ${user.id}`;
  if (role === 'owner') await sql`update owner_profiles set verification_status = ${ownerStatus} where user_id = ${user.id}`;
  return { user, email, password };
}

export const seedAdmin = (opts) => seedAdminScript(cfg, sql, opts);

export async function login(email, password = 'Password123', path = '/api/v1/auth/login') {
  const res = await api().post(path).send({ email, password });
  return res.body.accessToken;
}

export const auth = (token) => ({ Authorization: `Bearer ${token}` });

/** Creates a property (approved + published by default) with one room. Overrides use DB column names. */
export async function makeProperty(ownerId, overrides = {}, roomOverrides = {}) {
  n += 1;
  const p = {
    name: `Test PG ${n}`, slug: `test-pg-${n}`, description: 'desc', address_line1: '1 Road', locality: 'Sector 32',
    city: 'Chandigarh', state: 'Chandigarh', pincode: '160030', lat: 30.7614, lng: 76.7735, gender_preference: 'boys',
    amenities: ['wifi'], images: [{ url: 'http://localhost:4000/uploads/x.jpg', publicId: 'seed/x' }],
    additional_charges: [], is_published: true, verification_status: 'approved', submitted_at: new Date(), is_removed: false,
    ...overrides,
  };
  const [property] = await sql`
    insert into properties (owner_id, name, slug, description, address_line1, locality, city, state, pincode, lat, lng,
      gender_preference, amenities, images, additional_charges, is_published, verification_status, submitted_at, is_removed)
    values (${ownerId}, ${p.name}, ${p.slug}, ${p.description}, ${p.address_line1}, ${p.locality}, ${p.city}, ${p.state},
      ${p.pincode}, ${p.lat}, ${p.lng}, ${p.gender_preference}, ${textArray(sql, p.amenities)}, ${sql.json(p.images)},
      ${sql.json(p.additional_charges)}, ${p.is_published}, ${p.verification_status}, ${p.submitted_at}, ${p.is_removed})
    returning *`;
  const r = {
    category: 'double', title: 'Double', rent_per_month: 5500, security_deposit: 5500, min_duration_months: 1,
    total_beds: 4, available_beds: 2, ...roomOverrides,
  };
  const [room] = await sql`
    insert into room_types (property_id, category, title, rent_per_month, security_deposit, min_duration_months, total_beds, available_beds)
    values (${property.id}, ${r.category}, ${r.title}, ${r.rent_per_month}, ${r.security_deposit}, ${r.min_duration_months}, ${r.total_beds}, ${r.available_beds})
    returning *`;
  await refreshPropertyRoomStats(sql, property.id);
  return { property, room };
}

export const isoDate = (offsetDays = 0) => {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
