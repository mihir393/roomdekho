import { Hono } from 'hono';
import { z } from 'zod';
import {
  ROOM_CATEGORIES, GENDER_PREFERENCES, AMENITIES, DURATION_OPTIONS, REPORT_REASONS, calculateEstimate,
} from '@roomdekho/shared';
import { body, query, params } from '../lib/validate.js';
import { textArray } from '../lib/db.js';
import { text, uuid, csvArray, intQ, pageQuery, phone, email } from '../lib/schemas.js';
import { notFound, AppError, badRequest } from '../lib/errors.js';
import { escapeLike } from '../lib/text.js';
import { limits } from '../lib/rateLimit.js';
import { toCard, toProperty, toRoom } from '../lib/mappers.js';
import { optionalAuth } from '../middleware/core.js';
import { geocode } from '../services/geocode.js';

/*
 * Every public read goes through the `public_properties` view, which is THE visibility rule:
 * property approved AND published AND not removed AND owner active AND owner profile approved.
 */
const r = new Hono();

const CARD_COLS = (sql) => sql`id, name, slug, address_line1, locality, city, state, pincode, lat, lng, gender_preference,
  amenities, images, min_rent, room_categories, available_beds, total_beds, created_at`;

const and = (sql, parts) => parts.reduce((a, b) => sql`${a} and ${b}`);

/** Prefix full-text query from free text: "kora pg" → 'kora:* & pg:*'. */
function prefixQuery(q) {
  const words = String(q).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return words.slice(0, 8).map((w) => `${w}:*`).join(' & ');
}

const searchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  city: z.string().trim().max(80).optional(),
  locality: z.string().trim().max(100).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(0.5).max(100).default(10),
  minRent: z.coerce.number().int().min(0).max(1000000).optional(),
  maxRent: z.coerce.number().int().min(0).max(1000000).optional(),
  roomCategory: csvArray(z.enum(ROOM_CATEGORIES)),
  gender: z.enum(GENDER_PREFERENCES).optional(),
  amenities: csvArray(z.enum(AMENITIES)),
  duration: z.coerce.number().int().refine((d) => DURATION_OPTIONS.includes(d), 'Invalid duration').optional(),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'newest', 'distance']).default('relevance'),
  ...pageQuery,
});

r.get('/properties', async (c) => {
  const f = query(c, searchSchema);
  const sql = c.get('sql');
  let { lat, lng } = f;
  let geoFrom = lat != null && lng != null ? 'user' : null;

  // A locality search that geocodes successfully becomes a radius search around it.
  if (!geoFrom && f.locality) {
    const [hit] = await geocode(c.get('cfg'), [f.locality, f.city].filter(Boolean).join(', '), { limit: 1 });
    if (hit) { lat = hit.lat; lng = hit.lng; geoFrom = 'locality'; }
  }

  const conds = [sql`true`];
  if (f.city) conds.push(sql`lower(city) = lower(${f.city})`);
  if (f.locality && geoFrom !== 'locality') conds.push(sql`locality ilike ${`%${escapeLike(f.locality)}%`}`);
  if (f.gender) conds.push(sql`gender_preference = ${f.gender}`);
  if (f.amenities?.length) conds.push(sql`amenities @> ${textArray(sql, f.amenities)}::text[]`);
  if (f.roomCategory?.length) conds.push(sql`room_categories && ${textArray(sql, f.roomCategory)}::text[]`);
  if (f.duration) conds.push(sql`min_stay_months <= ${f.duration}`);
  if (f.minRent != null) conds.push(sql`min_rent >= ${f.minRent}`);
  if (f.maxRent != null) conds.push(sql`min_rent <= ${f.maxRent}`);

  const tsq = f.q ? prefixQuery(f.q) : '';
  if (f.q) {
    const like = `%${escapeLike(f.q)}%`;
    conds.push(tsq
      ? sql`(search @@ to_tsquery('simple', ${tsq}) or name ilike ${like} or locality ilike ${like})`
      : sql`(name ilike ${like} or locality ilike ${like} or city ilike ${like})`);
  }
  let distance = sql`null::float8`;
  if (geoFrom) {
    const center = sql`ll_to_earth(${lat}, ${lng})`;
    const meters = f.radiusKm * 1000;
    distance = sql`earth_distance(ll_to_earth(lat, lng), ${center}) / 1000`;
    conds.push(sql`earth_box(${center}, ${meters}) @> ll_to_earth(lat, lng)`);
    conds.push(sql`earth_distance(ll_to_earth(lat, lng), ${center}) <= ${meters}`);
  }
  const where = and(sql, conds);
  const rank = tsq ? sql`ts_rank(search, to_tsquery('simple', ${tsq}))` : sql`0`;

  let order;
  switch (f.sort) {
    case 'price_asc': order = sql`min_rent asc nulls last, id`; break;
    case 'price_desc': order = sql`min_rent desc nulls last, id`; break;
    case 'newest': order = sql`created_at desc, id`; break;
    case 'distance': order = geoFrom ? sql`distance_km asc, id` : sql`created_at desc, id`; break;
    default:
      order = tsq && !geoFrom ? sql`rank desc, inquiry_count desc, id`
        : geoFrom ? sql`distance_km asc, id`
          : sql`inquiry_count desc, view_count desc, created_at desc, id`;
  }

  const [rows, [{ total }]] = await Promise.all([
    sql`select ${CARD_COLS(sql)}, inquiry_count, view_count, ${distance} as distance_km, ${rank} as rank
        from public_properties where ${where}
        order by ${order} limit ${f.limit} offset ${(f.page - 1) * f.limit}`,
    sql`select count(*)::int as total from public_properties where ${where}`,
  ]);
  return c.json({
    items: rows.map(toCard),
    page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit),
    hasDistance: Boolean(geoFrom), center: geoFrom ? { lat, lng, source: geoFrom } : null,
  });
});

r.get('/properties/featured', async (c) => {
  const { type, limit } = query(c, z.object({ type: z.enum(['recent', 'popular']).default('recent'), limit: intQ(1, 24).default(8) }));
  const sql = c.get('sql');
  if (type === 'recent') {
    const rows = await sql`select ${CARD_COLS(sql)} from public_properties order by created_at desc limit ${limit}`;
    return c.json({ items: rows.map(toCard) });
  }
  // Popular: inquiries (weighted ×3) + views over the last 30 days, then most viewed overall to fill.
  const rows = await sql`
    select ${CARD_COLS(sql)},
      coalesce((select count(*) from inquiries i where i.property_id = p.id and i.created_at >= now() - interval '30 days'), 0) * 3
      + coalesce((select sum(v.count) from property_views v where v.property_id = p.id and v.day >= current_date - 30), 0) as score
    from public_properties p
    order by score desc, inquiry_count desc, view_count desc, created_at desc
    limit ${limit}`;
  return c.json({ items: rows.map(toCard) });
});

/** Search-bar suggestions drawn from public listings (cities, localities and names). */
r.get('/properties/suggestions', async (c) => {
  const { q } = query(c, z.object({ q: z.string().trim().min(1).max(60) }));
  const sql = c.get('sql');
  const start = `${escapeLike(q)}%`;
  const word = `% ${escapeLike(q)}%`;
  const docs = await sql`
    select name, slug, locality, city from public_properties
    where city ilike ${start} or city ilike ${word} or locality ilike ${start} or locality ilike ${word}
       or name ilike ${start} or name ilike ${word}
    limit 50`;
  const rx = new RegExp(`^${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|\\s${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  const seen = new Set();
  const out = [];
  for (const d of docs) {
    for (const s of [
      rx.test(d.city) && { type: 'city', label: d.city, city: d.city },
      rx.test(d.locality) && { type: 'locality', label: `${d.locality}, ${d.city}`, locality: d.locality, city: d.city },
      rx.test(d.name) && { type: 'property', label: d.name, slug: d.slug, sub: `${d.locality}, ${d.city}` },
    ]) {
      const key = s && `${s.type}:${s.label}`.toLowerCase();
      if (s && !seen.has(key)) { seen.add(key); out.push(s); }
    }
  }
  return c.json({ items: out.slice(0, 8) });
});

r.get('/properties/:slug', async (c) => {
  const { slug } = params(c, z.object({ slug: z.string().max(200) }));
  const sql = c.get('sql');
  const [p] = await sql`
    select pp.*, u.name as owner_name, op.whatsapp_number
    from public_properties pp
    join users u on u.id = pp.owner_id
    join owner_profiles op on op.user_id = pp.owner_id
    where pp.slug = ${slug}`;
  if (!p) throw notFound('This listing is not available');
  const rooms = await sql`select * from room_types where property_id = ${p.id} and is_active order by rent_per_month`;
  // Count the view.
  await sql`
    with a as (update properties set view_count = view_count + 1 where id = ${p.id})
    insert into property_views (property_id, day, count) values (${p.id}, current_date, 1)
    on conflict (property_id, day) do update set count = property_views.count + 1`;
  return c.json({
    property: {
      ...toProperty(p),
      owner: { name: p.owner_name, verified: true },
      // The number is only used to build the wa.me link; it is lightly encoded so it is not scraped as plain text.
      contactToken: btoa(String(p.whatsapp_number || '').replace(/\D/g, '')),
    },
    rooms: rooms.map(toRoom),
  });
});

const inquirySchema = z.object({
  propertyId: uuid,
  roomTypeId: uuid,
  moveInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  durationMonths: z.coerce.number().int().refine((d) => DURATION_OPTIONS.includes(d), 'Invalid duration'),
  seekerName: text(80).optional(),
  seekerPhone: phone.optional(),
});

r.post('/inquiries', optionalAuth, async (c) => {
  await limits.inquiry(c);
  const b = await body(c, inquirySchema);
  const sql = c.get('sql');
  const user = c.get('user');
  const [property] = await sql`select id, owner_id, additional_charges from public_properties where id = ${b.propertyId}`;
  if (!property) throw notFound('This listing is not available');
  const [room] = await sql`select * from room_types where id = ${b.roomTypeId} and property_id = ${property.id} and is_active`;
  if (!room) throw notFound('Room type not found');
  if (b.durationMonths < room.min_duration_months) throw badRequest(`Minimum stay is ${room.min_duration_months} months`, { durationMonths: 'Below minimum stay' });

  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const moveIn = new Date(`${b.moveInDate}T00:00:00.000Z`);
  const max = new Date(today); max.setUTCDate(max.getUTCDate() + 184);
  const yesterday = new Date(today); yesterday.setUTCDate(yesterday.getUTCDate() - 1); // tolerate time-zone differences
  if (Number.isNaN(moveIn.getTime()) || moveIn < yesterday || moveIn > max) {
    throw badRequest('Move-in date must be between today and 6 months from now', { moveInDate: 'Out of range' });
  }

  const est = calculateEstimate({
    rentPerMonth: room.rent_per_month, durationMonths: b.durationMonths, securityDeposit: room.security_deposit,
    additionalCharges: property.additional_charges, category: room.category,
  });
  const isSeeker = user?.role === 'seeker';
  const [inquiry] = await sql`
    insert into inquiries (property_id, room_type_id, owner_id, seeker_id, seeker_name, seeker_phone, move_in_date,
      duration_months, rent_per_month, estimated_total, waitlist)
    values (${property.id}, ${room.id}, ${property.owner_id}, ${isSeeker ? user.id : null},
      ${b.seekerName || (isSeeker ? user.name : null)}, ${b.seekerPhone || (isSeeker ? user.phone : null)},
      ${b.moveInDate}, ${b.durationMonths}, ${room.rent_per_month}, ${est.estimatedTotal}, ${room.available_beds === 0})
    returning id, estimated_total, waitlist`;
  // Availability is never changed here. Only the owner updates beds.
  await sql`update properties set inquiry_count = inquiry_count + 1 where id = ${property.id}`;
  return c.json({ inquiry: { _id: inquiry.id, estimatedTotal: inquiry.estimated_total, waitlist: inquiry.waitlist } }, 201);
});

const reportSchema = z.object({
  propertyId: uuid,
  reason: z.enum(REPORT_REASONS),
  details: text(1000).default(''),
  reporterEmail: email.optional().or(z.literal('').transform(() => undefined)),
});

r.post('/reports', optionalAuth, async (c) => {
  await limits.report(c);
  const b = await body(c, reportSchema);
  const sql = c.get('sql');
  const user = c.get('user');
  if (user?.role === 'admin') throw new AppError(403, 'FORBIDDEN', 'Admins manage listings directly instead of reporting them');
  const [property] = await sql`select id from public_properties where id = ${b.propertyId}`;
  if (!property) throw notFound('This listing is not available');
  const [report] = await sql`
    insert into reports (property_id, reporter_id, reporter_email, reason, details)
    values (${property.id}, ${user?.id ?? null}, ${b.reporterEmail || user?.email || null}, ${b.reason}, ${b.details})
    returning id, status`;
  return c.json({ report: { _id: report.id, status: report.status } }, 201);
});

/** Address lookup (Nominatim) used by the owner map pin and the seeker locality search. */
r.get('/geocode', async (c) => {
  await limits.geocode(c);
  const { q } = query(c, z.object({ q: z.string().trim().min(3).max(200) }));
  return c.json({ items: await geocode(c.get('cfg'), q) });
});

export default r;
