import { PLATFORM_NAME, isSharedCategory } from './constants.js';
import { formatDateDMY, formatINR } from './format.js';

/** Builds the exact pre-filled WhatsApp message from section 8 of the spec. */
export function buildWhatsAppMessage({
  platformName = PLATFORM_NAME, propertyName, locality, city, roomTitle, category,
  rentPerMonth, moveInDate, durationMonths, estimatedTotal, propertyUrl, waitlist = false,
}) {
  const perPerson = isSharedCategory(category) ? ' per person' : '';
  const intro = waitlist
    ? `Hi, I found your PG on ${platformName}. This room is full, so I would like to join the waitlist.`
    : `Hi, I found your PG on ${platformName} and would like to book a room.`;
  const outro = waitlist
    ? 'Please add me to the waitlist and let me know when a bed is free. Thank you!'
    : 'Please confirm availability. Thank you!';
  return [
    intro,
    '',
    `PG: ${propertyName}`,
    `Location: ${locality}, ${city}`,
    `Room type: ${roomTitle}`,
    `Rent: ${formatINR(rentPerMonth)}/month${perPerson}`,
    `Move-in date: ${formatDateDMY(moveInDate)}`,
    `Duration: ${durationMonths} months`,
    `Estimated total: ${formatINR(estimatedTotal)}`,
    '',
    `Listing: ${propertyUrl}`,
    '',
    outro,
  ].join('\n');
}

/** https://wa.me/<digits>?text=<encoded> */
export function buildWhatsAppLink(whatsappNumber, message) {
  const digits = String(whatsappNumber || '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** Validates the booking selection before opening WhatsApp. Returns an object of field errors (empty when valid). */
export function validateBookingSelection({ roomType, moveInDate, durationMonths, today = new Date() }, maxDays = 183) {
  const errors = {};
  if (!roomType) errors.roomType = 'Select a room type';
  if (!moveInDate) {
    errors.moveInDate = 'Select a move-in date';
  } else {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const [y, m, d] = String(moveInDate).slice(0, 10).split('-').map(Number);
    const chosen = new Date(y, m - 1, d);
    const max = new Date(start); max.setDate(max.getDate() + maxDays);
    if (Number.isNaN(chosen.getTime())) errors.moveInDate = 'Invalid date';
    else if (chosen < start) errors.moveInDate = 'Move-in date cannot be in the past';
    else if (chosen > max) errors.moveInDate = 'Move-in date must be within 6 months';
  }
  if (!durationMonths) errors.durationMonths = 'Select a duration';
  else if (roomType && durationMonths < roomType.minDurationMonths) {
    errors.durationMonths = `Minimum stay is ${roomType.minDurationMonths} months`;
  }
  return errors;
}
