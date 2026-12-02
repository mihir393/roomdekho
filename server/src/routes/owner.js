import { Hono } from 'hono';
import { z } from 'zod';
import {
  AMENITIES, GENDER_PREFERENCES, CHARGE_FREQUENCIES, ROOM_CATEGORIES, INQUIRY_STATUSES, LIMITS,
} from '@roomdekho/shared';
import { body, query, params } from '../lib/validate.js';
import { textArray } from '../lib/db.js';
import { text, uuid, phone, pageQuery } from '../lib/schemas.js';
import { notFound, badRequest, AppError } from '../lib/errors.js';
import { slugify, randomHex } from '../lib/text.js';
import { logActivity } from '../lib/activity.js';
import { ownerStatus, toOwnerProperty, toRoom, toInquiry } from '../lib/mappers.js';
import { requireAuth, requireRole, loadOwnerProfile, requireApprovedOwner } from '../middleware/core.js';
import { refreshPropertyRoomStats } from '../services/propertyStats.js';
import { createUploadTicket, imageBelongsToOwner, deleteImages, sniffImageType, MAX_BYTES, EXT } from '../services/storage.js';
import { publicUser } from '../services/session.js';

const r = new Hono();
r.use('*', requireAuth, requireRole('owner'), loadOwnerProfile);

/* ---------- schemas ---------- */
// Sample listings use bundled images at /seed/...; everything else is an absolute URL checked by assertImagesOwned.
const image = z.object({
  url: z.string().max(500).refine((u) => /^\/seed\/[\w.-]+$/.test(u) || /^https?:\/\//.test(u), 'Invalid image URL'),
  publicId: z.string().min(1).max(300),
});
const address = z.object({
  line1: text(200, 3), locality: text(100, 2), city: text(80, 2), state: text(80, 2),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit pincode'),
});
const location = z.object({ lat: z.number().min(6).max(37.5), lng: z.number().min(68).max(97.5) }); // India bounding box
const charge = z.object({ label: text(60, 1), amount: z.number().int().min(0).max(100000), frequency: z.enum(CHARGE_FREQUENCIES) });

const propertyBody = z.object({
  name: text(120, 3),
  description: text(5000).default(''),
  address,
  location,
  genderPreference: z.enum(GENDER_PREFERENCES),
  amenities: z.array(z.enum(AMENITIES)).max(AMENITIES.length).default([]),
  houseRules: z.array(text(200, 1)).max(30).default([]),
  additionalCharges: z.array(charge).max(20).default([]),
  images: z.array(image).max(LIMITS.propertyImagesMax, `At most ${LIMITS.propertyImagesMax} photos`).default([]),
});
// For PATCH: every field optional and no defaults (so absent fields are left unchanged).
const propertyPatch = z.object({
  name: text(120, 3),
  description: text(5000),
  address: address.partial(),
  location,
  genderPreference: z.enum(GENDER_PREFERENCES),
  amenities: z.array(z.enum(AMENITIES)).max(AMENITIES.length),
  houseRules: z.array(text(200, 1)).max(30),
  additionalCharges: z.array(charge).max(20),
  images: z.array(image).max(LIMITS.propertyImagesMax, `At most ${LIMITS.propertyImagesMax} photos`),
}).partial();

const roomFields = {
  category: z.enum(ROOM_CATEGORIES),
  title: text(80, 2),
  rentPerMonth: z.number().int().min(LIMITS.rentMin, `Rent must be at least ₹${LIMITS.rentMin}`).max(LIMITS.rentMax, 'Rent cannot exceed ₹2,00,000'),
  securityDeposit: z.number().int().min(LIMITS.depositMin).max(LIMITS.depositMax, 'Deposit cannot exceed ₹5,00,000'),
  minDurationMonths: z.number().int().min(1).max(12),
  totalBeds: z.number().int().min(1).max(500),
  availableBeds: z.number().int().min(0).max(500),
  amenities: z.array(z.enum(AMENITIES)),
  images: z.array(image).max(LIMITS.roomImagesMax, `At most ${LIMITS.roomImagesMax} photos`),
  isActive: z.boolean(),
};
const roomCreate = z.object({
  ...roomFields,
  securityDeposit: roomFields.securityDeposit.default(0),
  minDurationMonths: roomFields.minDurationMonths.default(1),
  amenities: roomFields.amenities.default([]),
  images: roomFields.images.default([]),
  isActive: roomFields.isActive.default(true),
}).refine((x) => x.availableBeds <= x.totalBeds, { path: ['availableBeds'], message: 'Cannot exceed total beds' });
const roomPatch = z.object(roomFields).partial();

const idParam = z.object({ id: uuid });
const roomParam = z.object({ roomId: uuid });

/* ---------- helpers ---------- */
function assertImagesOwned(c, images, existing = []) {
  const cfg = c.get('cfg');
  const ownerId = c.get('user').id;
  const known = new Set(existing.map((i) => i.publicId));
  const bad = images.filter((img) => !known.has(img.publicId) && !imageBelongsToOwner(cfg, img, ownerId));
  if (bad.length) throw badRequest('Some photos were not uploaded from your account', { images: 'Invalid photo reference' });
}

async function uniqueSlug(sql, name, locality, city) {
  const base = slugify(`${name} ${locality} ${city}`);
  let slug = base;
  // eslint-disable-next-line no-await-in-loop
  while ((await sql`select 1 from properties where slug = ${slug}`).length) slug = `${base}-${randomHex(3)}`;
  return slug;
}

/** Every owner query is scoped by owner_id. Another owner's property is a 404, never a 403. */
async function ownProperty(c, id) {
  const [p] = await c.get('sql')`select * from properties where id = ${id} and owner_id = ${c.get('user').id}`;
  if (!p) throw notFound('Property not found');
  return p;
}

async function ownRoom(c, roomId) {
  const [room] = await c.get('sql')`
    select rt.* from room_types rt join properties p on p.id = rt.property_id
    where rt.id = ${roomId} and p.owner_id = ${c.get('user').id}`;
  if (!room) throw notFound('Room not found');
  return room;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- profile ---------- */
r.get('/profile', async (c) => c.json({ user: await publicUser(c.get('sql'), c.get('user')) }));

r.patch('/profile', async (c) => {
  const b = await body(c, z.object({ name: text(80, 2).optional(), phone: phone.optional(), whatsappNumber: phone.optional() }));
  const sql = c.get('sql');
  const me = c.get('user');
  const [user] = await sql`update users set name = ${b.name ?? me.name}, phone = ${b.phone ?? me.phone} where id = ${me.id} returning *`;
  if (b.whatsappNumber) await sql`update owner_profiles set whatsapp_number = ${b.whatsappNumber} where user_id = ${me.id}`;
  return c.json({ user: await publicUser(sql, user) });
});

/* ---------- overview ---------- */
r.get('/overview', async (c) => {
  const sql = c.get('sql');
  const me = c.get('user');
  const profile = c.get('ownerProfile');
  const props = await sql`select submitted_at, verification_status, is_removed, is_published, total_beds, available_beds from properties where owner_id = ${me.id}`;
  const byStatus = { draft: 0, pending: 0, approved: 0, rejected: 0, removed: 0 };
  let published = 0; let totalBeds = 0; let availableBeds = 0;
  for (const p of props) {
    byStatus[ownerStatus(p)] += 1;
    if (p.is_published && !p.is_removed) published += 1;
    totalBeds += p.total_beds || 0; availableBeds += p.available_beds || 0;
  }
  const [{ n }] = await sql`select count(*)::int as n from inquiries where owner_id = ${me.id} and status = 'new'`;
  return c.json({
    properties: { total: props.length, published, byStatus },
    beds: { total: totalBeds, available: availableBeds },
    newInquiries: n,
    verification: { status: profile.verification_status, rejectionReason: profile.rejection_reason },
  });
});

/* ---------- uploads ---------- */
r.post('/uploads/signature', requireApprovedOwner, async (c) => {
  const b = await body(c, z.object({ contentType: z.string().max(50).optional() }));
  return c.json(await createUploadTicket(c.get('cfg'), c.get('user').id, b.contentType));
});

/** Development fallback: the Node server stores files on disk. Not available on Cloudflare. */
r.post('/uploads/local', requireApprovedOwner, async (c) => {
  const store = c.get('localStore');
  if (!store || c.get('cfg').storageProvider !== 'local') throw notFound('Local uploads are disabled');
  const form = await c.req.parseBody();
  const file = form.file;
  if (!file || typeof file === 'string') throw badRequest('No file uploaded');
  if (file.size > MAX_BYTES) throw new AppError(400, 'UPLOAD_ERROR', 'Each image must be 5 MB or smaller');
  const buf = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(buf);
  if (!type) throw new AppError(400, 'UPLOAD_ERROR', 'Only JPEG, PNG and WebP images are allowed');
  const rel = `owners/${c.get('user').id}/${randomHex(12)}.${EXT[type]}`;
  await store.save(rel, buf);
  return c.json({ url: `${c.get('cfg').localUploadBaseUrl}/uploads/${rel}`, publicId: `local/${rel}` }, 201);
});

/* ---------- properties ---------- */
r.get('/properties', async (c) => {
  const rows = await c.get('sql')`select * from properties where owner_id = ${c.get('user').id} order by updated_at desc`;
  return c.json({ items: rows.map((p) => toOwnerProperty(p)) });
});

r.post('/properties', requireApprovedOwner, async (c) => {
  const b = await body(c, propertyBody);
  const sql = c.get('sql');
  const me = c.get('user');
  assertImagesOwned(c, b.images);
  const slug = await uniqueSlug(sql, b.name, b.address.locality, b.address.city);
  const [p] = await sql`
    insert into properties (owner_id, name, slug, description, address_line1, locality, city, state, pincode, lat, lng,
      gender_preference, amenities, house_rules, additional_charges, images)
    values (${me.id}, ${b.name}, ${slug}, ${b.description}, ${b.address.line1}, ${b.address.locality}, ${b.address.city},
      ${b.address.state}, ${b.address.pincode}, ${b.location.lat}, ${b.location.lng}, ${b.genderPreference},
      ${textArray(sql, b.amenities)}, ${textArray(sql, b.houseRules)}, ${sql.json(b.additionalCharges)}, ${sql.json(b.images)})
    returning *`;
  await logActivity(sql, me.id, 'property.created', 'Property', p.id, { name: p.name });
  return c.json({ property: toOwnerProperty(p, []) }, 201);
});

r.get('/properties/:id', async (c) => {
  const { id } = params(c, idParam);
  const p = await ownProperty(c, id);
  const rooms = await c.get('sql')`select * from room_types where property_id = ${p.id} order by rent_per_month`;
  return c.json({ property: toOwnerProperty(p, rooms) });
});

r.patch('/properties/:id', requireApprovedOwner, async (c) => {
  const { id } = params(c, idParam);
  const b = await body(c, propertyPatch);
  const sql = c.get('sql');
  const me = c.get('user');
  const p = await ownProperty(c, id);
  if (p.is_removed) throw new AppError(409, 'REMOVED', 'This listing was removed by an admin and cannot be edited');
  if (b.images) assertImagesOwned(c, b.images, p.images);

  const beforeMat = {
    name: p.name, description: p.description,
    address: { line1: p.address_line1, locality: p.locality, city: p.city, state: p.state, pincode: p.pincode },
    location: { lat: p.lat, lng: p.lng }, images: p.images,
  };
  const after = {
    name: b.name ?? p.name,
    description: b.description ?? p.description,
    address: { ...beforeMat.address, ...(b.address || {}) },
    location: b.location ?? beforeMat.location,
    images: b.images ?? p.images,
  };
  const material = Object.keys(beforeMat).some((k) => !same(beforeMat[k], after[k]));
  const reverify = material && p.verification_status === 'approved';
  const removedImages = b.images ? p.images.filter((old) => !b.images.some((n) => n.publicId === old.publicId)) : [];

  const [updated] = await sql`
    update properties set
      name = ${after.name}, description = ${after.description},
      address_line1 = ${after.address.line1}, locality = ${after.address.locality}, city = ${after.address.city},
      state = ${after.address.state}, pincode = ${after.address.pincode},
      lat = ${after.location.lat}, lng = ${after.location.lng},
      images = ${sql.json(after.images)},
      gender_preference = ${b.genderPreference ?? p.gender_preference},
      amenities = ${textArray(sql, b.amenities ?? p.amenities)},
      house_rules = ${textArray(sql, b.houseRules ?? p.house_rules)},
      additional_charges = ${sql.json(b.additionalCharges ?? p.additional_charges)},
      verification_status = ${reverify ? 'pending' : p.verification_status},
      submitted_at = ${reverify ? new Date() : p.submitted_at},
      rejection_reason = ${reverify ? null : p.rejection_reason}
    where id = ${p.id}
    returning *`;
  await deleteImages(c, removedImages);
  await logActivity(sql, me.id, reverify ? 'property.resubmitted' : 'property.updated', 'Property', p.id, { material });
  return c.json({ property: toOwnerProperty(updated), reverification: reverify });
});

r.post('/properties/:id/submit', requireApprovedOwner, async (c) => {
  const { id } = params(c, idParam);
  const sql = c.get('sql');
  const p = await ownProperty(c, id);
  if (p.is_removed) throw new AppError(409, 'REMOVED', 'This listing was removed by an admin');
  if (p.images.length < LIMITS.propertyImagesMin) throw badRequest('Add at least one photo before submitting', { images: 'Required' });
  const [{ n }] = await sql`select count(*)::int as n from room_types where property_id = ${p.id} and is_active`;
  if (!n) throw badRequest('Add at least one room type before submitting', { rooms: 'Required' });
  if (p.verification_status === 'approved') return c.json({ property: toOwnerProperty(p) });
  const [updated] = await sql`
    update properties set verification_status = 'pending', submitted_at = now(), rejection_reason = null
    where id = ${p.id} returning *`;
  await logActivity(sql, c.get('user').id, 'property.submitted', 'Property', p.id, { name: p.name });
  return c.json({ property: toOwnerProperty(updated) });
});

r.patch('/properties/:id/publish', requireApprovedOwner, async (c) => {
  const { id } = params(c, idParam);
  const b = await body(c, z.object({ isPublished: z.boolean() }));
  const sql = c.get('sql');
  const p = await ownProperty(c, id);
  if (b.isPublished && p.images.length < 1) throw badRequest('Add at least one photo before publishing');
  const [updated] = await sql`update properties set is_published = ${b.isPublished} where id = ${p.id} returning *`;
  await logActivity(sql, c.get('user').id, b.isPublished ? 'property.published' : 'property.unpublished', 'Property', p.id, { name: p.name });
  return c.json({ property: toOwnerProperty(updated) });
});

r.delete('/properties/:id', requireApprovedOwner, async (c) => {
  const { id } = params(c, idParam);
  const sql = c.get('sql');
  const p = await ownProperty(c, id);
  const rooms = await sql`select images from room_types where property_id = ${p.id}`;
  await sql`delete from properties where id = ${p.id}`; // rooms cascade
  await deleteImages(c, [...p.images, ...rooms.flatMap((x) => x.images)]);
  await logActivity(sql, c.get('user').id, 'property.deleted', 'Property', p.id, { name: p.name });
  return c.json({ ok: true });
});

/* ---------- rooms ---------- */
r.post('/properties/:id/rooms', requireApprovedOwner, async (c) => {
  const { id } = params(c, idParam);
  const b = await body(c, roomCreate);
  const sql = c.get('sql');
  const p = await ownProperty(c, id);
  assertImagesOwned(c, b.images);
  const [room] = await sql`
    insert into room_types (property_id, category, title, rent_per_month, security_deposit, min_duration_months,
      total_beds, available_beds, amenities, images, is_active)
    values (${p.id}, ${b.category}, ${b.title}, ${b.rentPerMonth}, ${b.securityDeposit}, ${b.minDurationMonths},
      ${b.totalBeds}, ${b.availableBeds}, ${textArray(sql, b.amenities)}, ${sql.json(b.images)}, ${b.isActive})
    returning *`;
  await refreshPropertyRoomStats(sql, p.id);
  await logActivity(sql, c.get('user').id, 'room.created', 'RoomType', room.id, { propertyId: p.id, title: room.title });
  return c.json({ room: toRoom(room) }, 201);
});

r.patch('/rooms/:roomId', requireApprovedOwner, async (c) => {
  const { roomId } = params(c, roomParam);
  const b = await body(c, roomPatch);
  const sql = c.get('sql');
  const room = await ownRoom(c, roomId);
  if (b.images) assertImagesOwned(c, b.images, room.images);
  const removed = b.images ? room.images.filter((o) => !b.images.some((n) => n.publicId === o.publicId)) : [];
  const total = b.totalBeds ?? room.total_beds;
  const avail = b.availableBeds ?? room.available_beds;
  if (avail > total) throw badRequest('Available beds cannot exceed total beds', { availableBeds: 'Too many' });
  const [updated] = await sql`
    update room_types set
      category = ${b.category ?? room.category}, title = ${b.title ?? room.title},
      rent_per_month = ${b.rentPerMonth ?? room.rent_per_month}, security_deposit = ${b.securityDeposit ?? room.security_deposit},
      min_duration_months = ${b.minDurationMonths ?? room.min_duration_months},
      total_beds = ${total}, available_beds = ${avail},
      amenities = ${textArray(sql, b.amenities ?? room.amenities)}, images = ${sql.json(b.images ?? room.images)},
      is_active = ${b.isActive ?? room.is_active}
    where id = ${room.id} returning *`;
  await deleteImages(c, removed);
  await refreshPropertyRoomStats(sql, room.property_id);
  await logActivity(sql, c.get('user').id, 'room.updated', 'RoomType', room.id, { propertyId: room.property_id });
  return c.json({ room: toRoom(updated) });
});

r.delete('/rooms/:roomId', requireApprovedOwner, async (c) => {
  const { roomId } = params(c, roomParam);
  const sql = c.get('sql');
  const room = await ownRoom(c, roomId);
  await sql`delete from room_types where id = ${room.id}`;
  await deleteImages(c, room.images);
  await refreshPropertyRoomStats(sql, room.property_id);
  await logActivity(sql, c.get('user').id, 'room.deleted', 'RoomType', room.id, { propertyId: room.property_id, title: room.title });
  return c.json({ ok: true });
});

/** Availability is changed only here, by the owner, after confirming a booking. */
r.patch('/rooms/:roomId/availability', async (c) => {
  const { roomId } = params(c, roomParam);
  const b = await body(c, z.object({ availableBeds: z.number().int().min(0).max(500) }));
  const sql = c.get('sql');
  const room = await ownRoom(c, roomId);
  if (b.availableBeds > room.total_beds) throw badRequest(`Cannot exceed ${room.total_beds} total beds`, { availableBeds: 'Too many' });
  const [updated] = await sql`update room_types set available_beds = ${b.availableBeds} where id = ${room.id} returning *`;
  await refreshPropertyRoomStats(sql, room.property_id);
  await logActivity(sql, c.get('user').id, 'availability.updated', 'RoomType', room.id, { propertyId: room.property_id, from: room.available_beds, to: b.availableBeds });
  return c.json({ room: toRoom(updated) });
});

/* ---------- inquiries ---------- */
r.get('/inquiries', async (c) => {
  const { status, propertyId, page, limit } = query(c, z.object({
    status: z.enum(INQUIRY_STATUSES).optional(), propertyId: uuid.optional(), ...pageQuery, limit: pageQuery.limit.default(25),
  }));
  const sql = c.get('sql');
  const me = c.get('user');
  const where = sql`i.owner_id = ${me.id}
    ${status ? sql`and i.status = ${status}` : sql``}
    ${propertyId ? sql`and i.property_id = ${propertyId}` : sql``}`;
  const [items, [{ total }]] = await Promise.all([
    sql`select i.*, p.name as property_name, p.slug as property_slug, p.locality as property_locality, p.city as property_city,
          rt.title as room_title, rt.category as room_category
        from inquiries i
        left join properties p on p.id = i.property_id
        left join room_types rt on rt.id = i.room_type_id
        where ${where} order by i.created_at desc limit ${limit} offset ${(page - 1) * limit}`,
    sql`select count(*)::int as total from inquiries i where ${where}`,
  ]);
  return c.json({
    items: items.map((i) => ({ ...toInquiry(i), seekerPhone: i.seeker_phone })),
    total, page, pages: Math.ceil(total / limit),
  });
});

r.patch('/inquiries/:id', async (c) => {
  const { id } = params(c, idParam);
  const b = await body(c, z.object({ status: z.enum(INQUIRY_STATUSES) }));
  const [inquiry] = await c.get('sql')`update inquiries set status = ${b.status} where id = ${id} and owner_id = ${c.get('user').id} returning *`;
  if (!inquiry) throw notFound('Inquiry not found');
  return c.json({ inquiry: { ...toInquiry(inquiry), seekerPhone: inquiry.seeker_phone } });
});

export default r;
