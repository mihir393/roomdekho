export const PLATFORM_NAME = 'RoomDekho';

export const AMENITIES = [
  'wifi', 'ac', 'food', 'washing_machine', 'parking',
  'attached_bathroom', 'power_backup', 'housekeeping', 'cctv', 'gym',
];

export const AMENITY_LABELS = {
  wifi: 'Wi-Fi', ac: 'AC', food: 'Food', washing_machine: 'Washing machine',
  parking: 'Parking', attached_bathroom: 'Attached bathroom', power_backup: 'Power backup',
  housekeeping: 'Housekeeping', cctv: 'CCTV', gym: 'Gym',
};

export const ROOM_CATEGORIES = ['single', 'double', 'triple', 'private'];
export const ROOM_CATEGORY_LABELS = {
  single: 'Single', double: 'Double sharing', triple: 'Triple sharing', private: 'Private room',
};
/** Shared rooms are priced per person; single and private rooms per room. */
export const SHARED_CATEGORIES = ['double', 'triple'];
export const isSharedCategory = (category) => SHARED_CATEGORIES.includes(category);

export const GENDER_PREFERENCES = ['boys', 'girls', 'co-living'];
export const GENDER_LABELS = { boys: 'Boys', girls: 'Girls', 'co-living': 'Co-living' };

export const DURATION_OPTIONS = [1, 3, 5, 6, 12];
export const CHARGE_FREQUENCIES = ['one_time', 'monthly'];

export const REPORT_REASONS = ['fake_listing', 'misleading_info', 'wrong_price', 'inappropriate_content', 'other'];
export const REPORT_REASON_LABELS = {
  fake_listing: 'Fake listing', misleading_info: 'Misleading information', wrong_price: 'Wrong price',
  inappropriate_content: 'Inappropriate content', other: 'Other',
};
export const REPORT_STATUSES = ['open', 'reviewed', 'action_taken', 'dismissed'];
export const INQUIRY_STATUSES = ['new', 'contacted', 'confirmed', 'closed'];
export const VERIFICATION_STATUSES = ['pending', 'approved', 'rejected'];

export const LIMITS = {
  rentMin: 500, rentMax: 200000, depositMin: 0, depositMax: 500000,
  propertyImagesMin: 1, propertyImagesMax: 15, roomImagesMax: 10,
  maxMoveInDays: 183, imageMaxBytes: 5 * 1024 * 1024,
};
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Durations offered for a room, filtered by its minimum stay. */
export function durationsFor(minDurationMonths = 1) {
  return DURATION_OPTIONS.filter((d) => d >= minDurationMonths);
}
