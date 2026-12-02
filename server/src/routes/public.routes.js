import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  ROOM_CATEGORIES, GENDER_PREFERENCES, AMENITIES, DURATION_OPTIONS, REPORT_REASONS, calculateEstimate,
} from '@roomdekho/shared';
import { Property, RoomType, Inquiry, Report, User, PropertyView } from '../models/index.js';
import { validate } from '../middleware/validate.js';
import { optionalAuth } from '../middleware/auth.js';
import { inquiryLimiter, reportLimiter, geocodeLimiter } from '../middleware/rateLimits.js';
import { ah, notFound, AppError, badRequest } from '../utils/AppError.js';
import { text, objectId, csvArray, intQ, pageQuery, phone, email } from '../utils/schemas.js';
import { escapeRegex } from '../utils/text.js';
import { publicPropertyMatch } from '../services/visibility.js';
import { geocode } from '../services/geocode.js';

const router = Router();

const CARD_FIELDS = {
  name: 1, slug: 1, address: 1, location: 1, genderPreference: 1, amenities: 1, cover: { $arrayElemAt: ['$images', 0] },
  minRent: 1, roomCategories: 1, availableBeds: 1, totalBeds: 1, createdAt: 1, distanceKm: 1,
};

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
}).transform((v) => {
  // Express turns roomCategory[]=x into roomCategory; both spellings are accepted.
  return v;
});

function normaliseArrayKeys(req, _res, next) {
  for (const key of ['roomCategory', 'amenities']) {
    if (req.query[`${key}[]`] !== undefined && req.query[key] === undefined) req.query[key] = req.query[`${key}[]`];
  }
  next();
}

router.get('/properties', normaliseArrayKeys, validate({ query: searchSchema }), ah(async (req, res) => {
  const f = req.query;
  let { lat, lng } = f;
  let geoFrom = lat != null && lng != null ? 'user' : null;

  // A locality search that geocodes successfully becomes a radius search around it.
  if (!geoFrom && f.locality) {
    const [hit] = await geocode([f.locality, f.city].filter(Boolean).join(', '), { limit: 1 });
    if (hit) { lat = hit.lat; lng = hit.lng; geoFrom = 'locality'; }
  }

  const extra = {};
  if (f.city) extra['address.city'] = new RegExp(`^${escapeRegex(f.city)}$`, 'i');
  if (f.locality && geoFrom !== 'locality') extra['address.locality'] = new RegExp(escapeRegex(f.locality), 'i');
  if (f.gender) extra.genderPreference = f.gender;
  if (f.amenities?.length) extra.amenities = { $all: f.amenities };
  if (f.roomCategory?.length) extra.roomCategories = { $in: f.roomCategory };
  if (f.duration) extra.minStayMonths = { $lte: f.duration };
  if (f.minRent != null || f.maxRent != null) {
    extra.minRent = { $ne: null };
    if (f.minRent != null) extra.minRent.$gte = f.minRent;
    if (f.maxRent != null) extra.minRent.$lte = f.maxRent;
  }

  const useText = Boolean(f.q) && !geoFrom;
  if (f.q && geoFrom) {
    const rx = new RegExp(escapeRegex(f.q), 'i');
    extra.$or = [{ name: rx }, { 'address.locality': rx }, { 'address.city': rx }];
  }
  if (useText) extra.$text = { $search: f.q };

  const match = await publicPropertyMatch(extra);
  const pipeline = [];
  if (geoFrom) {
    pipeline.push({
      $geoNear: {
        near: { type: 'Point', coordinates: [lng, lat] }, distanceField: 'distanceM', spherical: true,
        maxDistance: f.radiusKm * 1000, query: match,
      },
    });
    pipeline.push({ $addFields: { distanceKm: { $round: [{ $divide: ['$distanceM', 1000] }, 1] } } });
  } else {
    pipeline.push({ $match: match });
  }
  if (useText) pipeline.push({ $addFields: { score: { $meta: 'textScore' } } });

  let sort;
  switch (f.sort) {
    case 'price_asc': sort = { minRent: 1, _id: 1 }; break;
    case 'price_desc': sort = { minRent: -1, _id: 1 }; break;
    case 'newest': sort = { createdAt: -1, _id: 1 }; break;
    case 'distance': sort = geoFrom ? { distanceM: 1, _id: 1 } : { createdAt: -1, _id: 1 }; break;
    default: sort = useText ? { score: -1, _id: 1 } : geoFrom ? { distanceM: 1, _id: 1 } : { inquiryCount: -1, viewCount: -1, createdAt: -1, _id: 1 };
  }
  pipeline.push({ $sort: sort });
  pipeline.push({
    $facet: {
      items: [{ $skip: (f.page - 1) * f.limit }, { $limit: f.limit }, { $project: CARD_FIELDS }],
      total: [{ $count: 'n' }],
    },
  });
  const [out] = await Property.aggregate(pipeline);
  const total = out.total[0]?.n || 0;
  res.json({
    items: out.items.map((p) => (geoFrom ? p : { ...p, distanceKm: undefined })),
    page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit),
    hasDistance: Boolean(geoFrom), center: geoFrom ? { lat, lng, source: geoFrom } : null,
  });
}));

router.get('/properties/featured', validate({ query: z.object({ type: z.enum(['recent', 'popular']).default('recent'), limit: intQ(1, 24).default(8) }) }), ah(async (req, res) => {
  const { type, limit } = req.query;
  const match = await publicPropertyMatch();
  if (type === 'recent') {
    const items = await Property.aggregate([{ $match: match }, { $sort: { createdAt: -1 } }, { $limit: limit }, { $project: CARD_FIELDS }]);
    return res.json({ items });
  }
  // Popular: inquiries (weighted ×3) + views over the last 30 days.
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const sinceDay = since.toISOString().slice(0, 10);
  const ids = await Property.find(match).select('_id').lean();
  const idList = ids.map((p) => p._id);
  const [inq, views] = await Promise.all([
    Inquiry.aggregate([{ $match: { propertyId: { $in: idList }, createdAt: { $gte: since } } }, { $group: { _id: '$propertyId', n: { $sum: 1 } } }]),
    PropertyView.aggregate([{ $match: { propertyId: { $in: idList }, day: { $gte: sinceDay } } }, { $group: { _id: '$propertyId', n: { $sum: '$count' } } }]),
  ]);
  const score = new Map();
  for (const r of inq) score.set(String(r._id), (score.get(String(r._id)) || 0) + r.n * 3);
  for (const r of views) score.set(String(r._id), (score.get(String(r._id)) || 0) + r.n);
  const top = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => new mongoose.Types.ObjectId(id));
  const docs = await Property.aggregate([{ $match: { _id: { $in: top } } }, { $project: CARD_FIELDS }]);
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  let items = top.map((id) => byId.get(String(id))).filter(Boolean);
  if (items.length < limit) {
    // Fill with the most-viewed overall so the section is never empty.
    const fill = await Property.aggregate([{ $match: { ...match, _id: { $nin: top } } }, { $sort: { inquiryCount: -1, viewCount: -1, createdAt: -1 } }, { $limit: limit - items.length }, { $project: CARD_FIELDS }]);
    items = items.concat(fill);
  }
  res.json({ items });
}));

/** Search-bar suggestions drawn from public listings (cities and localities). */
router.get('/properties/suggestions', validate({ query: z.object({ q: z.string().trim().min(1).max(60) }) }), ah(async (req, res) => {
  const rx = new RegExp(`^${escapeRegex(req.query.q)}|\\s${escapeRegex(req.query.q)}`, 'i');
  const match = await publicPropertyMatch({ $or: [{ 'address.city': rx }, { 'address.locality': rx }, { name: rx }] });
  const docs = await Property.find(match).select('name slug address.locality address.city').limit(50).lean();
  const seen = new Set();
  const out = [];
  for (const d of docs) {
    for (const s of [
      rx.test(d.address.city) && { type: 'city', label: d.address.city, city: d.address.city },
      rx.test(d.address.locality) && { type: 'locality', label: `${d.address.locality}, ${d.address.city}`, locality: d.address.locality, city: d.address.city },
      rx.test(d.name) && { type: 'property', label: d.name, slug: d.slug, sub: `${d.address.locality}, ${d.address.city}` },
    ]) {
      if (s && !seen.has(`${s.type}:${s.label}`.toLowerCase())) { seen.add(`${s.type}:${s.label}`.toLowerCase()); out.push(s); }
    }
  }
  res.json({ items: out.slice(0, 8) });
}));

async function loadPublicProperty(slug) {
  const property = await Property.findOne(await publicPropertyMatch({ slug })).lean();
  if (!property) throw notFound('This listing is not available');
  return property;
}

router.get('/properties/:slug', validate({ params: z.object({ slug: z.string().max(200) }) }), ah(async (req, res) => {
  const property = await loadPublicProperty(req.params.slug);
  const [rooms, owner, profile] = await Promise.all([
    RoomType.find({ propertyId: property._id, isActive: true }).sort({ rentPerMonth: 1 }).lean(),
    User.findById(property.ownerId).select('name').lean(),
    mongoose.model('OwnerProfile').findOne({ userId: property.ownerId }).select('whatsappNumber verificationStatus').lean(),
  ]);
  // Count the view (fire-and-forget).
  const day = new Date().toISOString().slice(0, 10);
  Property.updateOne({ _id: property._id }, { $inc: { viewCount: 1 } }).catch(() => {});
  PropertyView.updateOne({ propertyId: property._id, day }, { $inc: { count: 1 } }, { upsert: true }).catch(() => {});

  const {
    ownerId, isRemoved, removedReason, rejectionReason, verificationStatus, submittedAt, __v, ...pub
  } = property;
  res.json({
    property: {
      ...pub,
      owner: { name: owner?.name, verified: profile?.verificationStatus === 'approved' },
      // The number is only used to build the wa.me link; it is lightly encoded so it is not scraped as plain text.
      contactToken: Buffer.from(String(profile?.whatsappNumber || '').replace(/\D/g, '')).toString('base64'),
    },
    rooms: rooms.map(({ __v: _v, ...r }) => r),
  });
}));

const inquirySchema = z.object({
  propertyId: objectId,
  roomTypeId: objectId,
  moveInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  durationMonths: z.coerce.number().int().refine((d) => DURATION_OPTIONS.includes(d), 'Invalid duration'),
  seekerName: text(80).optional(),
  seekerPhone: phone.optional(),
});

router.post('/inquiries', inquiryLimiter, optionalAuth, validate({ body: inquirySchema }), ah(async (req, res) => {
  const b = req.body;
  const property = await Property.findOne(await publicPropertyMatch({ _id: b.propertyId })).lean();
  if (!property) throw notFound('This listing is not available');
  const room = await RoomType.findOne({ _id: b.roomTypeId, propertyId: property._id, isActive: true }).lean();
  if (!room) throw notFound('Room type not found');
  if (b.durationMonths < room.minDurationMonths) throw badRequest(`Minimum stay is ${room.minDurationMonths} months`, { durationMonths: 'Below minimum stay' });

  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const moveIn = new Date(`${b.moveInDate}T00:00:00.000Z`);
  const max = new Date(today); max.setUTCDate(max.getUTCDate() + 184);
  const yesterday = new Date(today); yesterday.setUTCDate(yesterday.getUTCDate() - 1); // tolerate time-zone differences
  if (Number.isNaN(moveIn.getTime()) || moveIn < yesterday || moveIn > max) {
    throw badRequest('Move-in date must be between today and 6 months from now', { moveInDate: 'Out of range' });
  }

  const est = calculateEstimate({
    rentPerMonth: room.rentPerMonth, durationMonths: b.durationMonths, securityDeposit: room.securityDeposit,
    additionalCharges: property.additionalCharges, category: room.category,
  });
  const inquiry = await Inquiry.create({
    propertyId: property._id, roomTypeId: room._id, ownerId: property.ownerId,
    seekerId: req.user?.role === 'seeker' ? req.user._id : undefined,
    seekerName: b.seekerName || (req.user?.role === 'seeker' ? req.user.name : undefined),
    seekerPhone: b.seekerPhone || (req.user?.role === 'seeker' ? req.user.phone : undefined),
    moveInDate: moveIn, durationMonths: b.durationMonths,
    rentPerMonth: room.rentPerMonth, estimatedTotal: est.estimatedTotal,
    waitlist: room.availableBeds === 0,
  });
  // Note: availability is never changed here. Only the owner updates beds.
  await Property.updateOne({ _id: property._id }, { $inc: { inquiryCount: 1 } });
  res.status(201).json({ inquiry: { _id: inquiry._id, estimatedTotal: inquiry.estimatedTotal, waitlist: inquiry.waitlist } });
}));

const reportSchema = z.object({
  propertyId: objectId,
  reason: z.enum(REPORT_REASONS),
  details: text(1000).default(''),
  reporterEmail: email.optional().or(z.literal('').transform(() => undefined)),
});

router.post('/reports', reportLimiter, optionalAuth, validate({ body: reportSchema }), ah(async (req, res) => {
  if (req.user?.role === 'admin') throw new AppError(403, 'FORBIDDEN', 'Admins manage listings directly instead of reporting them');
  const property = await Property.findOne(await publicPropertyMatch({ _id: req.body.propertyId })).select('_id').lean();
  if (!property) throw notFound('This listing is not available');
  const report = await Report.create({
    propertyId: property._id, reporterId: req.user?._id, reporterEmail: req.body.reporterEmail || req.user?.email,
    reason: req.body.reason, details: req.body.details,
  });
  res.status(201).json({ report: { _id: report._id, status: report.status } });
}));

/** Address lookup (Nominatim) used by the owner map pin and the seeker locality search. */
router.get('/geocode', geocodeLimiter, validate({ query: z.object({ q: z.string().trim().min(3).max(200) }) }), ah(async (req, res) => {
  res.json({ items: await geocode(req.query.q) });
}));

export default router;
