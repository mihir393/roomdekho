import { Router } from 'express';
import { z } from 'zod';
import { Property, Inquiry } from '../models/index.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ah, notFound } from '../utils/AppError.js';
import { objectId } from '../utils/schemas.js';
import { publicPropertyMatch } from '../services/visibility.js';

/** Seeker account features: saved favourites and own inquiry history. */
const router = Router();
router.use(requireAuth, requireRole('seeker'));

const CARD = 'name slug address genderPreference amenities images minRent roomCategories availableBeds totalBeds createdAt';

router.get('/favorites', ah(async (req, res) => {
  // Only favourites that are still publicly visible are returned.
  const items = await Property.find(await publicPropertyMatch({ _id: { $in: req.user.favorites || [] } })).select(CARD).lean();
  res.json({ items: items.map(({ images, ...p }) => ({ ...p, cover: images?.[0] })), ids: (req.user.favorites || []).map(String) });
}));

router.post('/favorites/:propertyId', validate({ params: z.object({ propertyId: objectId }) }), ah(async (req, res) => {
  const exists = await Property.exists(await publicPropertyMatch({ _id: req.params.propertyId }));
  if (!exists) throw notFound('Listing not found');
  await req.user.updateOne({ $addToSet: { favorites: req.params.propertyId } });
  res.json({ ok: true });
}));

router.delete('/favorites/:propertyId', validate({ params: z.object({ propertyId: objectId }) }), ah(async (req, res) => {
  await req.user.updateOne({ $pull: { favorites: req.params.propertyId } });
  res.json({ ok: true });
}));

router.get('/inquiries', ah(async (req, res) => {
  const items = await Inquiry.find({ seekerId: req.user._id }).sort({ createdAt: -1 }).limit(100)
    .populate('propertyId', 'name slug address.locality address.city').populate('roomTypeId', 'title category').lean();
  res.json({ items: items.map(({ ownerId, seekerPhone, ...i }) => i) });
}));

export default router;
