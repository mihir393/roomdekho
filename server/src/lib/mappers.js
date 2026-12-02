/**
 * Row → API shape. The API keeps the same camelCase JSON as before
 * (`_id`, `address.locality`, `location.coordinates`), so the React app is unchanged.
 */
const iso = (d) => (d instanceof Date ? d.toISOString() : d);

export function ownerStatus(p) {
  const removed = p.is_removed ?? p.isRemoved;
  const submitted = p.submitted_at ?? p.submittedAt;
  if (removed) return 'removed';
  if (!submitted) return 'draft';
  return p.verification_status ?? p.verificationStatus;
}

export function toUser(u) {
  if (!u) return null;
  return {
    _id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, status: u.status,
    lastLoginAt: iso(u.last_login_at), createdAt: iso(u.created_at), updatedAt: iso(u.updated_at),
  };
}

export function toCard(p) {
  return {
    _id: p.id, name: p.name, slug: p.slug,
    address: { line1: p.address_line1, locality: p.locality, city: p.city, state: p.state, pincode: p.pincode },
    location: { type: 'Point', coordinates: [p.lng, p.lat] },
    genderPreference: p.gender_preference, amenities: p.amenities,
    cover: p.images?.[0], minRent: p.min_rent, roomCategories: p.room_categories,
    availableBeds: p.available_beds, totalBeds: p.total_beds, createdAt: iso(p.created_at),
    ...(p.distance_km != null && { distanceKm: Math.round(p.distance_km * 10) / 10 }),
  };
}

export function toProperty(p, { moderation = false } = {}) {
  const out = {
    _id: p.id, name: p.name, slug: p.slug, description: p.description,
    address: { line1: p.address_line1, locality: p.locality, city: p.city, state: p.state, pincode: p.pincode },
    location: { type: 'Point', coordinates: [p.lng, p.lat] },
    genderPreference: p.gender_preference, amenities: p.amenities, houseRules: p.house_rules,
    additionalCharges: p.additional_charges, images: p.images, isPublished: p.is_published,
    viewCount: p.view_count, inquiryCount: p.inquiry_count,
    minRent: p.min_rent, roomCategories: p.room_categories, totalBeds: p.total_beds, availableBeds: p.available_beds,
    minStayMonths: p.min_stay_months, createdAt: iso(p.created_at), updatedAt: iso(p.updated_at),
  };
  if (moderation) {
    Object.assign(out, {
      ownerId: p.owner_id, verificationStatus: p.verification_status, rejectionReason: p.rejection_reason,
      submittedAt: iso(p.submitted_at), isRemoved: p.is_removed, removedReason: p.removed_reason, status: ownerStatus(p),
    });
  }
  return out;
}

/** Owner view: location as { lat, lng } for the form's map pin. */
export const toOwnerProperty = (p, rooms) => ({
  ...toProperty(p, { moderation: true }),
  location: { lat: p.lat, lng: p.lng },
  ...(rooms && { rooms: rooms.map(toRoom) }),
});

export function toRoom(r) {
  return {
    _id: r.id, propertyId: r.property_id, category: r.category, title: r.title,
    rentPerMonth: r.rent_per_month, securityDeposit: r.security_deposit, minDurationMonths: r.min_duration_months,
    totalBeds: r.total_beds, availableBeds: r.available_beds, amenities: r.amenities, images: r.images,
    isActive: r.is_active, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
  };
}

export function toInquiry(i) {
  return {
    _id: i.id, status: i.status, waitlist: i.waitlist, channel: i.channel,
    moveInDate: i.move_in_date instanceof Date ? i.move_in_date.toISOString().slice(0, 10) : i.move_in_date,
    durationMonths: i.duration_months, rentPerMonth: i.rent_per_month, estimatedTotal: i.estimated_total,
    seekerName: i.seeker_name, createdAt: iso(i.created_at),
    propertyId: i.property_name !== undefined ? (i.property_id && {
      _id: i.property_id, name: i.property_name, slug: i.property_slug,
      address: { locality: i.property_locality, city: i.property_city },
    }) : i.property_id,
    roomTypeId: i.room_title !== undefined ? (i.room_type_id && { _id: i.room_type_id, title: i.room_title, category: i.room_category }) : i.room_type_id,
  };
}

export const asDate = iso;
