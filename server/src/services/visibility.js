import { User, OwnerProfile } from '../models/index.js';

/**
 * Owners whose listings may be public: user active AND owner profile approved.
 */
export async function eligibleOwnerIds() {
  const approved = await OwnerProfile.find({ verificationStatus: 'approved' }).select('userId').lean();
  const ids = approved.map((p) => p.userId);
  const active = await User.find({ _id: { $in: ids }, role: 'owner', status: 'active' }).select('_id').lean();
  return active.map((u) => u._id);
}

/**
 * THE public visibility rule (spec section 6). Every public read goes through this helper.
 *   property.verificationStatus === "approved"
 *   AND property.isPublished === true
 *   AND property.isRemoved === false
 *   AND owner.status === "active"
 *   AND ownerProfile.verificationStatus === "approved"
 */
export async function publicPropertyMatch(extra = {}) {
  return {
    ...extra,
    verificationStatus: 'approved',
    isPublished: true,
    isRemoved: false,
    ownerId: { $in: await eligibleOwnerIds() },
  };
}

/** Returns true when a single property document passes the public rule. */
export async function isPubliclyVisible(property) {
  if (!property || property.verificationStatus !== 'approved' || !property.isPublished || property.isRemoved) return false;
  const [user, profile] = await Promise.all([
    User.findById(property.ownerId).select('status role').lean(),
    OwnerProfile.findOne({ userId: property.ownerId }).select('verificationStatus').lean(),
  ]);
  return Boolean(user && user.status === 'active' && profile && profile.verificationStatus === 'approved');
}
