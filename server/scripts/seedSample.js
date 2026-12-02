/**
 * Seeds demo data: approved owners with published properties (including the
 * spec's "Sunrise Boys PG"), a pending owner, a pending property and a seeker.
 * Usage: npm run seed:sample   (add --reset to wipe sample data first)
 * Demo password for all sample accounts: SEED_DEMO_PASSWORD (default "Password123").
 */
import { createAccount, getProvider } from '../src/auth/index.js';
import { textArray } from '../src/lib/db.js';
import { refreshPropertyRoomStats } from '../src/services/propertyStats.js';
import { seedAdmin } from './seedAdmin.js';
import { scriptContext, isMain } from './_env.js';

const img = (n, kind) => ({ url: `/seed/pg${n}-${kind}.svg`, publicId: `seed/pg${n}-${kind}` });
const gallery = (n) => [img(n, 'exterior'), img(n, 'common'), img(n, 'double'), img(n, 'single')];

const OWNERS = [
  { name: 'Rakesh Sharma', email: 'owner.rakesh@roomdekho.test', phone: '+919876543210', whatsapp: '+919876543210', status: 'approved' },
  { name: 'Priya Nair', email: 'owner.priya@roomdekho.test', phone: '+919845012345', whatsapp: '+919845012345', status: 'approved' },
  { name: 'Amit Verma', email: 'owner.amit@roomdekho.test', phone: '+919811122233', whatsapp: '+919811122233', status: 'pending' },
];

const PROPERTIES = [
  {
    owner: 0, n: 1, name: 'Sunrise Boys PG', gender: 'boys',
    address: { line1: 'House 1234, Near Gurudwara', locality: 'Sector 32', city: 'Chandigarh', state: 'Chandigarh', pincode: '160030' },
    lat: 30.7614, lng: 76.7735,
    description: 'A clean, well-run boys PG in Sector 32, a short walk from GMCH and the Sector 32 market. Home-cooked meals three times a day, high-speed Wi-Fi and daily housekeeping.',
    amenities: ['wifi', 'food', 'washing_machine', 'power_backup', 'housekeeping', 'cctv'],
    rules: ['Gate closes at 10:30 PM', 'No smoking or alcohol on premises', 'Visitors allowed in the common area until 8 PM'],
    charges: [{ label: 'Electricity', amount: 500, frequency: 'monthly' }, { label: 'Registration fee', amount: 1000, frequency: 'one_time' }],
    rooms: [
      { category: 'single', title: 'Single Sharing', rent: 8000, deposit: 8000, min: 1, total: 6, avail: 2, amenities: ['ac', 'attached_bathroom'], img: 'single' },
      { category: 'double', title: 'Double Sharing', rent: 5500, deposit: 5500, min: 1, total: 12, avail: 5, amenities: ['attached_bathroom'], img: 'double' },
      { category: 'triple', title: 'Triple Sharing', rent: 4000, deposit: 4000, min: 3, total: 9, avail: 0, amenities: [], img: 'triple' },
    ],
  },
  {
    owner: 0, n: 2, name: 'Shanti Girls Hostel', gender: 'girls',
    address: { line1: 'SCO 45, Inner Market Road', locality: 'Sector 15', city: 'Chandigarh', state: 'Chandigarh', pincode: '160015' },
    lat: 30.7487, lng: 76.7700,
    description: 'Safe and friendly girls hostel close to Panjab University. Biometric entry, warden on site and nutritious vegetarian food.',
    amenities: ['wifi', 'food', 'cctv', 'power_backup', 'housekeeping', 'washing_machine'],
    rules: ['Entry closes at 9:30 PM', 'Only vegetarian food', 'Guests must sign in at the front desk'],
    charges: [{ label: 'Maintenance', amount: 300, frequency: 'monthly' }],
    rooms: [
      { category: 'double', title: 'Double Sharing – AC', rent: 7500, deposit: 7500, min: 3, total: 10, avail: 4, amenities: ['ac'], img: 'double' },
      { category: 'triple', title: 'Triple Sharing', rent: 5000, deposit: 5000, min: 3, total: 12, avail: 6, amenities: [], img: 'triple' },
    ],
  },
  {
    owner: 1, n: 3, name: 'Green Nest Girls PG', gender: 'girls',
    address: { line1: '12, 6th Cross Road', locality: 'Koramangala', city: 'Bengaluru', state: 'Karnataka', pincode: '560095' },
    lat: 12.9352, lng: 77.6245,
    description: 'Premium girls PG in the heart of Koramangala, walking distance to Forum Mall and many startups. Fully furnished rooms and a rooftop lounge.',
    amenities: ['wifi', 'ac', 'food', 'washing_machine', 'housekeeping', 'cctv', 'power_backup', 'attached_bathroom'],
    rules: ['No overnight guests', 'Quiet hours after 11 PM'],
    charges: [{ label: 'Electricity (approx.)', amount: 800, frequency: 'monthly' }],
    rooms: [
      { category: 'single', title: 'Private Single – AC', rent: 18000, deposit: 36000, min: 3, total: 4, avail: 1, amenities: ['ac', 'attached_bathroom'], img: 'single' },
      { category: 'double', title: 'Double Sharing – AC', rent: 12000, deposit: 24000, min: 3, total: 10, avail: 3, amenities: ['ac', 'attached_bathroom'], img: 'double' },
    ],
  },
  {
    owner: 1, n: 4, name: 'Urban Hive Co-living', gender: 'co-living',
    address: { line1: '27th Main, Sector 1', locality: 'HSR Layout', city: 'Bengaluru', state: 'Karnataka', pincode: '560102' },
    lat: 12.9116, lng: 77.6474,
    description: 'Modern co-living for working professionals with a gym, a co-working corner and weekly community events.',
    amenities: ['wifi', 'ac', 'gym', 'washing_machine', 'parking', 'housekeeping', 'power_backup', 'cctv'],
    rules: ['Respect shared spaces', 'No pets'],
    charges: [{ label: 'Maintenance', amount: 1000, frequency: 'monthly' }, { label: 'Move-in kit', amount: 1500, frequency: 'one_time' }],
    rooms: [
      { category: 'private', title: 'Private Studio', rent: 22000, deposit: 44000, min: 6, total: 5, avail: 2, amenities: ['ac', 'attached_bathroom'], img: 'single' },
      { category: 'double', title: 'Twin Sharing', rent: 13500, deposit: 27000, min: 3, total: 8, avail: 0, amenities: ['ac'], img: 'double' },
    ],
  },
  {
    owner: 1, n: 5, name: 'Scholars Den Boys PG', gender: 'boys',
    address: { line1: 'Lane 5, Off Airport Road', locality: 'Viman Nagar', city: 'Pune', state: 'Maharashtra', pincode: '411014' },
    lat: 18.5679, lng: 73.9143,
    description: 'Budget-friendly boys PG near Symbiosis and the IT parks, with home-style Maharashtrian meals.',
    amenities: ['wifi', 'food', 'washing_machine', 'power_backup'],
    rules: ['Gate closes at 11 PM'],
    charges: [],
    rooms: [
      { category: 'triple', title: 'Triple Sharing', rent: 6000, deposit: 6000, min: 1, total: 15, avail: 7, amenities: [], img: 'triple' },
      { category: 'double', title: 'Double Sharing', rent: 7500, deposit: 7500, min: 1, total: 10, avail: 2, amenities: ['attached_bathroom'], img: 'double' },
    ],
  },
];

const PENDING_PROPERTY = {
  owner: 0, n: 6, name: 'Metro Stay PG', gender: 'co-living',
  address: { line1: 'Plot 88, Vikas Marg', locality: 'Laxmi Nagar', city: 'Delhi', state: 'Delhi', pincode: '110092' },
  lat: 28.6304, lng: 77.2773,
  description: 'New listing awaiting review, close to Laxmi Nagar metro station.',
  amenities: ['wifi', 'ac', 'power_backup'], rules: [], charges: [],
  rooms: [{ category: 'double', title: 'Double Sharing – AC', rent: 9000, deposit: 9000, min: 1, total: 8, avail: 8, amenities: ['ac'], img: 'double' }],
};

const SEEKER = { name: 'Demo Seeker', email: 'seeker.demo@roomdekho.test', phone: '+919900011122' };
const slugFor = (p) => `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${p.address.locality.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

export async function seedSample(cfg, sql, { reset = false } = {}) {
  const password = process.env.SEED_DEMO_PASSWORD || 'Password123';
  const emails = [...OWNERS.map((o) => o.email), SEEKER.email];
  if (reset) {
    const users = await sql`select id from users where email in ${sql(emails)}`;
    for (const u of users) await getProvider(cfg).deleteCredential(cfg, { userId: u.id });
    await sql`delete from users where email in ${sql(emails)}`; // properties, rooms, inquiries cascade
  }

  const admin = process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD ? (await seedAdmin(cfg, sql)).user : null;

  const ownerUsers = [];
  for (const o of OWNERS) {
    let [user] = await sql`select * from users where email = ${o.email}`;
    if (!user) {
      user = await createAccount(cfg, sql, { name: o.name, email: o.email, phone: o.phone, password, role: 'owner', whatsappNumber: o.whatsapp });
      if (o.status === 'approved') {
        await sql`update owner_profiles set verification_status = 'approved', reviewed_at = now(), reviewed_by = ${admin?.id ?? null} where user_id = ${user.id}`;
      }
    }
    ownerUsers.push(user);
  }
  const [seeker] = await sql`select 1 from users where email = ${SEEKER.email}`;
  if (!seeker) await createAccount(cfg, sql, { ...SEEKER, password, role: 'seeker' });

  const created = [];
  const all = [...PROPERTIES.map((p) => ({ ...p, approved: true })), { ...PENDING_PROPERTY, approved: false }];
  for (const [i, p] of all.entries()) {
    const slug = slugFor(p);
    if ((await sql`select 1 from properties where slug = ${slug}`).length) continue;
    const createdAt = new Date(Date.now() - (all.length - i) * 2 * 24 * 60 * 60 * 1000);
    const [property] = await sql`
      insert into properties (owner_id, name, slug, description, address_line1, locality, city, state, pincode, lat, lng,
        gender_preference, amenities, house_rules, additional_charges, images, is_published, verification_status,
        submitted_at, view_count, created_at)
      values (${ownerUsers[p.owner].id}, ${p.name}, ${slug}, ${p.description}, ${p.address.line1}, ${p.address.locality},
        ${p.address.city}, ${p.address.state}, ${p.address.pincode}, ${p.lat}, ${p.lng}, ${p.gender},
        ${textArray(sql, p.amenities)}, ${textArray(sql, p.rules)}, ${sql.json(p.charges)}, ${sql.json(gallery(p.n))},
        ${p.approved}, ${p.approved ? 'approved' : 'pending'}, now(), ${p.approved ? 40 - i * 6 : 0}, ${createdAt})
      returning id`;
    for (const r of p.rooms) {
      await sql`
        insert into room_types (property_id, category, title, rent_per_month, security_deposit, min_duration_months,
          total_beds, available_beds, amenities, images)
        values (${property.id}, ${r.category}, ${r.title}, ${r.rent}, ${r.deposit}, ${r.min}, ${r.total}, ${r.avail},
          ${textArray(sql, r.amenities)}, ${sql.json([img(p.n, r.img)])})`;
    }
    await refreshPropertyRoomStats(sql, property.id);
    created.push(p.name);
  }
  return { created };
}

if (isMain(import.meta.url)) {
  const { cfg, sql } = scriptContext();
  try {
    const { created } = await seedSample(cfg, sql, { reset: process.argv.includes('--reset') });
    console.log(created.length ? `Seeded: ${created.join(', ')}` : 'Sample data already present');
    console.log('Demo logins (password from SEED_DEMO_PASSWORD, default Password123):');
    console.log('  owner.rakesh@roomdekho.test (approved owner), owner.amit@roomdekho.test (pending owner), seeker.demo@roomdekho.test');
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
