import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import slugify from 'slugify';
import crypto from 'node:crypto';
import {
  AMENITIES, GENDER_PREFERENCES, CHARGE_FREQUENCIES, ROOM_CATEGORIES, INQUIRY_STATUSES, LIMITS, ALLOWED_IMAGE_TYPES,
} from '@roomdekho/shared';
import { Property, RoomType, Inquiry } from '../models/index.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole, loadOwnerProfile, requireApprovedOwner } from '../middleware/auth.js';
import { ah, notFound, badRequest, AppError } from '../utils/AppError.js';
import { text, objectId, phone, pageQuery } from '../utils/schemas.js';
import { logActivity } from '../utils/activity.js';
import { refreshPropertyRoomStats } from '../services/propertyStats.js';
import { createUploadTicket, imageBelongsToOwner, saveLocalImage, deleteImages } from '../services/uploads.js';
import { publicUser } from './auth.routes.js';

const router = Router();
router.use(requireAuth, requireRole('owner'), loadOwnerProfile);

/* ---------- schemas ---------- */
const image = z.object({ url: z.string().url().max(500), publicId: z.string().min(1).max(300) });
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

const roomBody = z.object({
  category: z.enum(ROOM_CATEGORIES),
  title: text(80, 2),
  rentPerMonth: z.number().int().min(LIMITS.rentMin, `Rent must be at least ₹${LIMITS.rentMin}`).max(LIMITS.rentMax, 'Rent cannot exceed ₹2,00,000'),
  securityDeposit: z.number().int().min(LIMITS.depositMin).max(LIMITS.depositMax, 'Deposit cannot exceed ₹5,00,000').default(0),
  minDurationMonths: z.number().int().min(1).max(12).default(1),
  totalBeds: z.number().int().min(1).max(500),
  availableBeds: z.number().int().min(0).max(500),
  amenities: z.array(z.enum(AMENITIES)).default([]),
  images: z.array(image).max(LIMITS.roomImagesMax, `At most ${LIMITS.roomImagesMax} photos`).default([]),
  isActive: z.boolean().default(true),
});
const roomCreate = roomBody.refine((r) => r.availableBeds <= r.totalBeds, { path: ['availableBeds'], message: 'Cannot exceed total beds' });

const idParam = z.object({ id: objectId });
const roomParam = z.object({ roomId: objectId });

/* ---------- helpers ---------- */
function assertImagesOwned(images, ownerId, existing = []) {
  const known = new Set(existing.map((i) => i.publicId));
  const bad = images.filter((img) => !known.has(img.publicId) && !imageBelongsToOwner(img, ownerId));
  if (bad.length) throw badRequest('Some photos were not uploaded from your account', { images: 'Invalid photo reference' });
}

async function uniqueSlug(name, locality, city) {
  const base = slugify(`${name} ${locality} ${city}`, { lower: true, strict: true }).slice(0, 80) || 'pg';
  let slug = base;
  while (await Property.exists({ slug })) slug = `${base}-${crypto.randomBytes(3).toString('hex')}`;
  return slug;
}

/** Every owner query is scoped by ownerId. Another owner's property is a 404, never a 403. */
async function ownProperty(req, id = req.params.id) {
  const p = await Property.findOne({ _id: id, ownerId: req.user._id });
  if (!p) throw notFound('Property not found');
  return p;
}

async function ownRoom(req) {
  const room = await RoomType.findById(req.params.roomId);
  if (!room) throw notFound('Room not found');
  const property = await Property.findOne({ _id: room.propertyId, ownerId: req.user._id });
  if (!property) throw notFound('Room not found');
  return { room, property };
}

const toGeo = ({ lat, lng }) => ({ type: 'Point', coordinates: [lng, lat] });

export function ownerStatus(p) {
  if (p.isRemoved) return 'removed';
  if (!p.submittedAt) return 'draft';
  return p.verificationStatus; // pending | approved | rejected
}

function serializeProperty(p, rooms) {
  const o = p.toObject ? p.toObject() : p;
  return {
    ...o,
    location: o.location ? { lat: o.location.coordinates[1], lng: o.location.coordinates[0] } : null,
    status: ownerStatus(o),
    ...(rooms && { rooms }),
  };
}

const MATERIAL_FIELDS = ['name', 'description', 'address', 'location', 'images'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- profile ---------- */
router.get('/profile', ah(async (req, res) => {
  res.json({ user: await publicUser(req.user) });
}));

router.patch('/profile', validate({ body: z.object({ name: text(80, 2).optional(), phone: phone.optional(), whatsappNumber: phone.optional() }) }), ah(async (req, res) => {
  const { name, phone: ph, whatsappNumber } = req.body;
  if (name) req.user.name = name;
  if (ph) req.user.phone = ph;
  await req.user.save();
  if (whatsappNumber) { req.ownerProfile.whatsappNumber = whatsappNumber; await req.ownerProfile.save(); }
  res.json({ user: await publicUser(req.user) });
}));

/* ---------- overview ---------- */
router.get('/overview', ah(async (req, res) => {
  const props = await Property.find({ ownerId: req.user._id }).select('submittedAt verificationStatus isRemoved isPublished totalBeds availableBeds').lean();
  const byStatus = { draft: 0, pending: 0, approved: 0, rejected: 0, removed: 0 };
  let published = 0; let totalBeds = 0; let availableBeds = 0;
  for (const p of props) {
    byStatus[ownerStatus(p)] += 1;
    if (p.isPublished && !p.isRemoved) published += 1;
    totalBeds += p.totalBeds || 0; availableBeds += p.availableBeds || 0;
  }
  const newInquiries = await Inquiry.countDocuments({ ownerId: req.user._id, status: 'new' });
  res.json({
    properties: { total: props.length, published, byStatus },
    beds: { total: totalBeds, available: availableBeds },
    newInquiries,
    verification: {
      status: req.ownerProfile.verificationStatus,
      rejectionReason: req.ownerProfile.rejectionReason,
    },
  });
}));

/* ---------- uploads ---------- */
router.post('/uploads/signature', requireApprovedOwner, (req, res) => {
  res.json(createUploadTicket(String(req.user._id)));
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.imageMaxBytes, files: 1 },
  fileFilter: (_req, file, cb) => cb(ALLOWED_IMAGE_TYPES.includes(file.mimetype) ? null : new AppError(400, 'UPLOAD_ERROR', 'Only JPEG, PNG and WebP images are allowed'), true),
});

router.post('/uploads/local', requireApprovedOwner, upload.single('file'), ah(async (req, res) => {
  if (!req.file) throw badRequest('No file uploaded');
  const saved = await saveLocalImage(String(req.user._id), req.file.buffer);
  if (!saved) throw new AppError(400, 'UPLOAD_ERROR', 'Only JPEG, PNG and WebP images are allowed');
  res.status(201).json(saved);
}));

/* ---------- properties ---------- */
router.get('/properties', validate({ query: z.object({ ...pageQuery, limit: pageQuery.limit.default(50) }) }), ah(async (req, res) => {
  const props = await Property.find({ ownerId: req.user._id }).sort({ updatedAt: -1 }).lean();
  res.json({ items: props.map((p) => serializeProperty(p)) });
}));

router.post('/properties', requireApprovedOwner, validate({ body: propertyBody }), ah(async (req, res) => {
  const b = req.body;
  assertImagesOwned(b.images, String(req.user._id));
  const property = await Property.create({
    ...b, location: toGeo(b.location), ownerId: req.user._id,
    slug: await uniqueSlug(b.name, b.address.locality, b.address.city),
    verificationStatus: 'pending', isPublished: false,
  });
  await logActivity(req.user._id, 'property.created', 'Property', property._id, { name: property.name });
  res.status(201).json({ property: serializeProperty(property, []) });
}));

router.get('/properties/:id', validate({ params: idParam }), ah(async (req, res) => {
  const property = await ownProperty(req);
  const rooms = await RoomType.find({ propertyId: property._id }).sort({ rentPerMonth: 1 }).lean();
  res.json({ property: serializeProperty(property, rooms) });
}));

router.patch('/properties/:id', requireApprovedOwner, validate({ params: idParam, body: propertyBody.partial() }), ah(async (req, res) => {
  const property = await ownProperty(req);
  if (property.isRemoved) throw new AppError(409, 'REMOVED', 'This listing was removed by an admin and cannot be edited');
  const b = { ...req.body };
  if (b.images) assertImagesOwned(b.images, String(req.user._id), property.images);
  if (b.location) b.location = toGeo(b.location);

  const before = property.toObject();
  const removedImages = b.images ? before.images.filter((old) => !b.images.some((n) => n.publicId === old.publicId)) : [];
  for (const [k, v] of Object.entries(b)) {
    if (k === 'address') property.address = { ...before.address, ...v };
    else property[k] = v;
  }
  const material = MATERIAL_FIELDS.some((k) => b[k] !== undefined && !same(before[k], property.toObject()[k]));
  if (material && property.verificationStatus === 'approved') {
    property.verificationStatus = 'pending';
    property.submittedAt = new Date();
    property.rejectionReason = undefined;
  }
  await property.save();
  await deleteImages(removedImages);
  await logActivity(req.user._id, material && before.verificationStatus === 'approved' ? 'property.resubmitted' : 'property.updated', 'Property', property._id, { material });
  res.json({ property: serializeProperty(property), reverification: material && before.verificationStatus === 'approved' });
}));

router.post('/properties/:id/submit', requireApprovedOwner, validate({ params: idParam }), ah(async (req, res) => {
  const property = await ownProperty(req);
  if (property.isRemoved) throw new AppError(409, 'REMOVED', 'This listing was removed by an admin');
  if (property.images.length < LIMITS.propertyImagesMin) throw badRequest('Add at least one photo before submitting', { images: 'Required' });
  const activeRooms = await RoomType.countDocuments({ propertyId: property._id, isActive: true });
  if (!activeRooms) throw badRequest('Add at least one room type before submitting', { rooms: 'Required' });
  if (property.verificationStatus === 'approved') return res.json({ property: serializeProperty(property) });
  property.verificationStatus = 'pending';
  property.submittedAt = new Date();
  property.rejectionReason = undefined;
  await property.save();
  await logActivity(req.user._id, 'property.submitted', 'Property', property._id, { name: property.name });
  res.json({ property: serializeProperty(property) });
}));

router.patch('/properties/:id/publish', requireApprovedOwner, validate({ params: idParam, body: z.object({ isPublished: z.boolean() }) }), ah(async (req, res) => {
  const property = await ownProperty(req);
  if (req.body.isPublished && property.images.length < 1) throw badRequest('Add at least one photo before publishing');
  property.isPublished = req.body.isPublished;
  await property.save();
  await logActivity(req.user._id, req.body.isPublished ? 'property.published' : 'property.unpublished', 'Property', property._id, { name: property.name });
  res.json({ property: serializeProperty(property) });
}));

router.delete('/properties/:id', requireApprovedOwner, validate({ params: idParam }), ah(async (req, res) => {
  const property = await ownProperty(req);
  const rooms = await RoomType.find({ propertyId: property._id }).lean();
  await RoomType.deleteMany({ propertyId: property._id });
  await property.deleteOne();
  await deleteImages([...property.images, ...rooms.flatMap((r) => r.images)]);
  await logActivity(req.user._id, 'property.deleted', 'Property', property._id, { name: property.name });
  res.json({ ok: true });
}));

/* ---------- rooms ---------- */
router.post('/properties/:id/rooms', requireApprovedOwner, validate({ params: idParam, body: roomCreate }), ah(async (req, res) => {
  const property = await ownProperty(req);
  assertImagesOwned(req.body.images, String(req.user._id));
  const room = await RoomType.create({ ...req.body, propertyId: property._id });
  await refreshPropertyRoomStats(property._id);
  await logActivity(req.user._id, 'room.created', 'RoomType', room._id, { propertyId: property._id, title: room.title });
  res.status(201).json({ room });
}));

router.patch('/rooms/:roomId', requireApprovedOwner, validate({ params: roomParam, body: roomBody.partial() }), ah(async (req, res) => {
  const { room, property } = await ownRoom(req);
  if (req.body.images) assertImagesOwned(req.body.images, String(req.user._id), room.images);
  const removed = req.body.images ? room.images.filter((o) => !req.body.images.some((n) => n.publicId === o.publicId)) : [];
  Object.assign(room, req.body);
  if (room.availableBeds > room.totalBeds) throw badRequest('Available beds cannot exceed total beds', { availableBeds: 'Too many' });
  await room.save();
  await deleteImages(removed);
  await refreshPropertyRoomStats(property._id);
  await logActivity(req.user._id, 'room.updated', 'RoomType', room._id, { propertyId: property._id });
  res.json({ room });
}));

router.delete('/rooms/:roomId', requireApprovedOwner, validate({ params: roomParam }), ah(async (req, res) => {
  const { room, property } = await ownRoom(req);
  await room.deleteOne();
  await deleteImages(room.images);
  await refreshPropertyRoomStats(property._id);
  await logActivity(req.user._id, 'room.deleted', 'RoomType', room._id, { propertyId: property._id, title: room.title });
  res.json({ ok: true });
}));

/** Availability is changed only here, by the owner, after confirming a booking. */
router.patch('/rooms/:roomId/availability', validate({ params: roomParam, body: z.object({ availableBeds: z.number().int().min(0).max(500) }) }), ah(async (req, res) => {
  const { room, property } = await ownRoom(req);
  if (req.body.availableBeds > room.totalBeds) throw badRequest(`Cannot exceed ${room.totalBeds} total beds`, { availableBeds: 'Too many' });
  const from = room.availableBeds;
  room.availableBeds = req.body.availableBeds;
  await room.save();
  await refreshPropertyRoomStats(property._id);
  await logActivity(req.user._id, 'availability.updated', 'RoomType', room._id, { propertyId: property._id, from, to: room.availableBeds });
  res.json({ room });
}));

/* ---------- inquiries ---------- */
router.get('/inquiries', validate({ query: z.object({ status: z.enum(INQUIRY_STATUSES).optional(), propertyId: objectId.optional(), ...pageQuery, limit: pageQuery.limit.default(25) }) }), ah(async (req, res) => {
  const { status, propertyId, page, limit } = req.query;
  const filter = { ownerId: req.user._id, ...(status && { status }), ...(propertyId && { propertyId }) };
  const [items, total] = await Promise.all([
    Inquiry.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('propertyId', 'name slug address.locality address.city').populate('roomTypeId', 'title category').lean(),
    Inquiry.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / limit) });
}));

router.patch('/inquiries/:id', validate({ params: idParam, body: z.object({ status: z.enum(INQUIRY_STATUSES) }) }), ah(async (req, res) => {
  const inquiry = await Inquiry.findOneAndUpdate({ _id: req.params.id, ownerId: req.user._id }, { status: req.body.status }, { new: true });
  if (!inquiry) throw notFound('Inquiry not found');
  res.json({ inquiry });
}));

export default router;
