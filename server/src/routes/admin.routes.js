import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import {
  User, OwnerProfile, Property, RoomType, Inquiry, Report, ActivityLog,
} from '../models/index.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { loginLimiter } from '../middleware/rateLimits.js';
import { ah, notFound, AppError, badRequest } from '../utils/AppError.js';
import { text, objectId, pageQuery, email, password, phone } from '../utils/schemas.js';
import { escapeRegex } from '../utils/text.js';
import { logActivity } from '../utils/activity.js';
import { signAccessToken, setRefreshCookie } from '../utils/tokens.js';
import { authenticate, publicUser } from './auth.routes.js';
import { ownerStatus } from './owner.routes.js';
import { env } from '../config/env.js';

const router = Router();

/* Separate admin login. Rejects non-admin users. */
router.post('/auth/login', loginLimiter, validate({ body: z.object({ email, password: z.string().min(1).max(128) }) }), ah(async (req, res) => {
  const user = await authenticate(req.body.email, req.body.password);
  if (user.role !== 'admin') throw new AppError(403, 'NOT_ADMIN', 'This login is for platform admins only');
  setRefreshCookie(res, user);
  await logActivity(user._id, 'admin.login', 'User', user._id);
  res.json({ accessToken: signAccessToken(user), user: await publicUser(user) });
}));

// Everything below requires role = admin.
router.use(requireAuth, requireRole('admin'));

const idParam = z.object({ id: objectId });
const decision = z.object({
  decision: z.enum(['approve', 'reject']),
  reason: text(500).optional(),
}).refine((d) => d.decision === 'approve' || (d.reason && d.reason.length >= 3), { path: ['reason'], message: 'A reason is required when rejecting' });

/* ---------- stats ---------- */
router.get('/stats', ah(async (_req, res) => {
  const days = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);
  const [seekers, ownerGroups, propGroups, published, beds, inq7, inq30, openReports, suspended] = await Promise.all([
    User.countDocuments({ role: 'seeker' }),
    OwnerProfile.aggregate([{ $group: { _id: '$verificationStatus', n: { $sum: 1 } } }]),
    Property.aggregate([{ $match: { isRemoved: false } }, { $group: { _id: { $cond: [{ $ifNull: ['$submittedAt', false] }, '$verificationStatus', 'draft'] }, n: { $sum: 1 } } }]),
    Property.aggregate([{ $match: { isRemoved: false } }, { $group: { _id: '$isPublished', n: { $sum: 1 } } }]),
    RoomType.aggregate([{ $match: { isActive: true } }, { $group: { _id: null, total: { $sum: '$totalBeds' }, available: { $sum: '$availableBeds' } } }]),
    Inquiry.countDocuments({ createdAt: { $gte: days(7) } }),
    Inquiry.countDocuments({ createdAt: { $gte: days(30) } }),
    Report.countDocuments({ status: 'open' }),
    User.countDocuments({ status: 'suspended' }),
  ]);
  const toMap = (rows) => Object.fromEntries(rows.map((r) => [String(r._id), r.n]));
  const owners = { pending: 0, approved: 0, rejected: 0, ...toMap(ownerGroups) };
  const properties = { draft: 0, pending: 0, approved: 0, rejected: 0, ...toMap(propGroups), removed: await Property.countDocuments({ isRemoved: true }) };
  const pub = toMap(published);

  // Last 30 days, per day: new listings and inquiries.
  const since = days(29); since.setUTCHours(0, 0, 0, 0);
  const perDay = (Model) => Model.aggregate([
    { $match: { createdAt: { $gte: since } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, n: { $sum: 1 } } },
  ]);
  const [listingDays, inquiryDays] = await Promise.all([perDay(Property), perDay(Inquiry)]);
  const lMap = toMap(listingDays); const iMap = toMap(inquiryDays);
  const series = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(since); d.setUTCDate(d.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    return { date: key, listings: lMap[key] || 0, inquiries: iMap[key] || 0 };
  });

  res.json({
    seekers,
    owners: { ...owners, total: owners.pending + owners.approved + owners.rejected },
    properties: { ...properties, published: pub.true || 0, unpublished: pub.false || 0 },
    beds: { total: beds[0]?.total || 0, available: beds[0]?.available || 0 },
    inquiries: { last7: inq7, last30: inq30 },
    pendingApprovals: owners.pending + properties.pending,
    openReports,
    suspendedUsers: suspended,
    series,
  });
}));

/* ---------- owners ---------- */
router.get('/owners', validate({ query: z.object({ status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending'), q: z.string().trim().max(100).optional(), ...pageQuery, limit: pageQuery.limit.default(25) }) }), ah(async (req, res) => {
  const { status, q, page, limit } = req.query;
  const userFilter = { role: 'owner' };
  if (q) { const rx = new RegExp(escapeRegex(q), 'i'); userFilter.$or = [{ name: rx }, { email: rx }, { phone: rx }]; }
  const users = await User.find(userFilter).select('_id').lean();
  const filter = { userId: { $in: users.map((u) => u._id) }, ...(status !== 'all' && { verificationStatus: status }) };
  const [profiles, total] = await Promise.all([
    OwnerProfile.find(filter).sort({ createdAt: status === 'pending' ? 1 : -1 }).skip((page - 1) * limit).limit(limit)
      .populate('userId', 'name email phone status createdAt lastLoginAt').lean(),
    OwnerProfile.countDocuments(filter),
  ]);
  const counts = await Property.aggregate([{ $match: { ownerId: { $in: profiles.map((p) => p.userId?._id) } } }, { $group: { _id: '$ownerId', n: { $sum: 1 } } }]);
  const cMap = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({
    items: profiles.map((p) => ({ ...p, user: p.userId, userId: p.userId?._id, propertyCount: cMap.get(String(p.userId?._id)) || 0 })),
    total, page, pages: Math.ceil(total / limit),
  });
}));

router.patch('/owners/:id/verify', validate({ params: idParam, body: decision }), ah(async (req, res) => {
  // :id is the owner's user id
  const profile = await OwnerProfile.findOne({ userId: req.params.id });
  if (!profile) throw notFound('Owner not found');
  const approve = req.body.decision === 'approve';
  profile.verificationStatus = approve ? 'approved' : 'rejected';
  profile.rejectionReason = approve ? undefined : req.body.reason;
  profile.reviewedBy = req.user._id;
  profile.reviewedAt = new Date();
  await profile.save();
  await logActivity(req.user._id, approve ? 'owner.approved' : 'owner.rejected', 'User', profile.userId, { reason: req.body.reason });
  res.json({ ownerProfile: profile });
}));

/* ---------- properties ---------- */
router.get('/properties', validate({ query: z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'draft', 'removed', 'all']).default('all'),
  q: z.string().trim().max(100).optional(),
  city: z.string().trim().max(80).optional(),
  ownerId: objectId.optional(),
  owner: z.string().trim().max(100).optional(),
  ...pageQuery, limit: pageQuery.limit.default(25),
}) }), ah(async (req, res) => {
  const { status, q, city, ownerId, owner, page, limit } = req.query;
  const filter = {};
  if (status === 'removed') filter.isRemoved = true;
  else if (status === 'draft') Object.assign(filter, { isRemoved: false, submittedAt: null });
  else if (status !== 'all') Object.assign(filter, { isRemoved: false, verificationStatus: status, submittedAt: { $ne: null } });
  if (q) { const rx = new RegExp(escapeRegex(q), 'i'); filter.$or = [{ name: rx }, { 'address.locality': rx }, { slug: rx }]; }
  if (city) filter['address.city'] = new RegExp(`^${escapeRegex(city)}$`, 'i');
  if (ownerId) filter.ownerId = ownerId;
  if (owner) {
    const rx = new RegExp(escapeRegex(owner), 'i');
    const owners = await User.find({ role: 'owner', $or: [{ name: rx }, { email: rx }] }).select('_id').lean();
    filter.ownerId = { $in: owners.map((o) => o._id) };
  }
  const [items, total] = await Promise.all([
    Property.find(filter).sort({ submittedAt: status === 'pending' ? 1 : -1, updatedAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('ownerId', 'name email status').lean(),
    Property.countDocuments(filter),
  ]);
  res.json({ items: items.map((p) => ({ ...p, owner: p.ownerId, status: ownerStatus(p) })), total, page, pages: Math.ceil(total / limit) });
}));

/** Full preview of a listing as the public would see it, plus moderation fields. */
router.get('/properties/:id', validate({ params: idParam }), ah(async (req, res) => {
  const property = await Property.findById(req.params.id).populate('ownerId', 'name email phone status').lean();
  if (!property) throw notFound('Property not found');
  const [rooms, profile, reports] = await Promise.all([
    RoomType.find({ propertyId: property._id }).sort({ rentPerMonth: 1 }).lean(),
    OwnerProfile.findOne({ userId: property.ownerId?._id }).lean(),
    Report.countDocuments({ propertyId: property._id, status: 'open' }),
  ]);
  res.json({ property: { ...property, owner: { ...property.ownerId, verificationStatus: profile?.verificationStatus, whatsappNumber: profile?.whatsappNumber }, status: ownerStatus(property) }, rooms, openReports: reports });
}));

router.patch('/properties/:id/verify', validate({ params: idParam, body: decision }), ah(async (req, res) => {
  const property = await Property.findById(req.params.id);
  if (!property) throw notFound('Property not found');
  const approve = req.body.decision === 'approve';
  property.verificationStatus = approve ? 'approved' : 'rejected';
  property.rejectionReason = approve ? undefined : req.body.reason;
  if (!property.submittedAt) property.submittedAt = new Date();
  await property.save();
  await logActivity(req.user._id, approve ? 'property.approved' : 'property.rejected', 'Property', property._id, { name: property.name, reason: req.body.reason });
  res.json({ property });
}));

router.patch('/properties/:id/remove', validate({ params: idParam, body: z.object({ remove: z.boolean().default(true), reason: text(500).optional() })
  .refine((b) => !b.remove || (b.reason && b.reason.length >= 3), { path: ['reason'], message: 'A reason is required' }) }), ah(async (req, res) => {
  const property = await Property.findById(req.params.id);
  if (!property) throw notFound('Property not found');
  property.isRemoved = req.body.remove;
  property.removedReason = req.body.remove ? req.body.reason : undefined;
  await property.save();
  await logActivity(req.user._id, req.body.remove ? 'property.removed' : 'property.restored', 'Property', property._id, { name: property.name, reason: req.body.reason });
  res.json({ property });
}));

/* ---------- users ---------- */
router.get('/users', validate({ query: z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(['seeker', 'owner', 'admin']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  ...pageQuery, limit: pageQuery.limit.default(25),
}) }), ah(async (req, res) => {
  const { q, role, status, page, limit } = req.query;
  const filter = { ...(role && { role }), ...(status && { status }) };
  if (q) { const rx = new RegExp(escapeRegex(q), 'i'); filter.$or = [{ name: rx }, { email: rx }, { phone: rx }]; }
  const [items, total] = await Promise.all([
    User.find(filter).select('-favorites').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  const ownerIds = items.filter((u) => u.role === 'owner').map((u) => u._id);
  const profiles = await OwnerProfile.find({ userId: { $in: ownerIds } }).select('userId verificationStatus').lean();
  const pMap = new Map(profiles.map((p) => [String(p.userId), p.verificationStatus]));
  res.json({
    items: items.map(({ passwordHash, tokenVersion, ...u }) => ({ ...u, ...(u.role === 'owner' && { ownerVerification: pMap.get(String(u._id)) }) })),
    total, page, pages: Math.ceil(total / limit),
  });
}));

router.patch('/users/:id/status', validate({ params: idParam, body: z.object({ status: z.enum(['active', 'suspended']), reason: text(500).optional() }) }), ah(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) throw badRequest('You cannot change your own status');
  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) throw notFound('User not found');
  user.status = req.body.status;
  if (req.body.status === 'suspended') user.tokenVersion = (user.tokenVersion || 0) + 1; // revoke refresh tokens
  await user.save();
  await logActivity(req.user._id, req.body.status === 'suspended' ? 'user.suspended' : 'user.reactivated', 'User', user._id, { email: user.email, reason: req.body.reason });
  res.json({ user: user.toJSON() });
}));

/** Further admins are created by an existing admin (no public admin signup). */
router.post('/admins', validate({ body: z.object({ name: text(80, 2), email, password, phone: phone.optional() }) }), ah(async (req, res) => {
  if (await User.exists({ email: req.body.email })) throw new AppError(409, 'CONFLICT', 'An account with this email already exists', { email: 'Already registered' });
  const admin = await User.create({
    name: req.body.name, email: req.body.email, phone: req.body.phone, role: 'admin',
    passwordHash: await bcrypt.hash(req.body.password, env.bcryptCost),
  });
  await logActivity(req.user._id, 'admin.created', 'User', admin._id, { email: admin.email });
  res.status(201).json({ user: admin.toJSON() });
}));

/* ---------- reports ---------- */
router.get('/reports', validate({ query: z.object({ status: z.enum(['open', 'reviewed', 'action_taken', 'dismissed', 'all']).default('open'), ...pageQuery, limit: pageQuery.limit.default(25) }) }), ah(async (req, res) => {
  const { status, page, limit } = req.query;
  const filter = status === 'all' ? {} : { status };
  const [items, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate('propertyId', 'name slug address.locality address.city isRemoved').populate('reporterId', 'name email').populate('resolvedBy', 'name').lean(),
    Report.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / limit) });
}));

router.patch('/reports/:id', validate({ params: idParam, body: z.object({ status: z.enum(['open', 'reviewed', 'action_taken', 'dismissed']), adminNote: text(1000).optional() }) }), ah(async (req, res) => {
  const report = await Report.findById(req.params.id);
  if (!report) throw notFound('Report not found');
  report.status = req.body.status;
  if (req.body.adminNote !== undefined) report.adminNote = req.body.adminNote;
  report.resolvedBy = req.user._id;
  await report.save();
  await logActivity(req.user._id, `report.${req.body.status}`, 'Report', report._id, { propertyId: report.propertyId, note: req.body.adminNote });
  res.json({ report });
}));

/* ---------- activity ---------- */
router.get('/activity', validate({ query: z.object({
  action: z.string().trim().max(60).optional(),
  targetType: z.enum(['User', 'Property', 'RoomType', 'Report']).optional(),
  actorRole: z.enum(['admin', 'owner']).optional(),
  ...pageQuery, limit: pageQuery.limit.default(50),
}) }), ah(async (req, res) => {
  const { action, targetType, actorRole, page, limit } = req.query;
  const filter = {};
  if (action) filter.action = new RegExp(`^${escapeRegex(action)}`, 'i');
  if (targetType) filter.targetType = targetType;
  if (actorRole) {
    const actors = await User.find({ role: actorRole }).select('_id').lean();
    filter.actorId = { $in: actors.map((a) => a._id) };
  }
  const [items, total] = await Promise.all([
    ActivityLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('actorId', 'name email role').lean(),
    ActivityLog.countDocuments(filter),
  ]);
  res.json({ items: items.map((a) => ({ ...a, actor: a.actorId })), total, page, pages: Math.ceil(total / limit) });
}));

export default router;
