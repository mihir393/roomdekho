import { describe, it, expect } from 'vitest';
import {
  buildWhatsAppMessage, buildWhatsAppLink, validateBookingSelection, formatINR, formatDateDMY, normalizeIndianPhone,
} from '../src/index.js';

const base = {
  platformName: 'RoomDekho', propertyName: 'Sunrise Boys PG', locality: 'Sector 32', city: 'Chandigarh',
  roomTitle: 'Double Sharing – AC', category: 'double', rentPerMonth: 5500, moveInDate: '2026-12-15',
  durationMonths: 6, estimatedTotal: 38500, propertyUrl: 'https://roomdekho.in/pg/sunrise-boys-pg',
};

describe('buildWhatsAppMessage', () => {
  it('produces the exact template', () => {
    expect(buildWhatsAppMessage(base)).toBe(
`Hi, I found your PG on RoomDekho and would like to book a room.

PG: Sunrise Boys PG
Location: Sector 32, Chandigarh
Room type: Double Sharing – AC
Rent: ₹5,500/month per person
Move-in date: 15 Dec 2026
Duration: 6 months
Estimated total: ₹38,500

Listing: https://roomdekho.in/pg/sunrise-boys-pg

Please confirm availability. Thank you!`);
  });

  it('omits "per person" for single rooms', () => {
    expect(buildWhatsAppMessage({ ...base, category: 'single' })).toContain('Rent: ₹5,500/month\n');
  });

  it('mentions the waitlist when the room is full', () => {
    expect(buildWhatsAppMessage({ ...base, waitlist: true }).toLowerCase()).toContain('waitlist');
  });
});

describe('buildWhatsAppLink', () => {
  it('uses digits only and encodes the text', () => {
    const link = buildWhatsAppLink('+91 98765-43210', 'Hi\nthere & ₹');
    expect(link).toBe(`https://wa.me/919876543210?text=${encodeURIComponent('Hi\nthere & ₹')}`);
    expect(decodeURIComponent(link.split('text=')[1])).toBe('Hi\nthere & ₹');
  });
});

describe('validateBookingSelection', () => {
  const today = new Date(2026, 11, 2);
  const room = { minDurationMonths: 3 };
  it('passes a valid selection', () => {
    expect(validateBookingSelection({ roomType: room, moveInDate: '2026-12-02', durationMonths: 3, today })).toEqual({});
  });
  it('rejects past, far-future dates and short durations', () => {
    expect(validateBookingSelection({ roomType: room, moveInDate: '2026-12-01', durationMonths: 3, today }).moveInDate).toBeTruthy();
    expect(validateBookingSelection({ roomType: room, moveInDate: '2027-07-01', durationMonths: 3, today }).moveInDate).toBeTruthy();
    expect(validateBookingSelection({ roomType: room, moveInDate: '2026-12-10', durationMonths: 1, today }).durationMonths).toBeTruthy();
    expect(validateBookingSelection({ moveInDate: '2026-12-10', durationMonths: 1, today }).roomType).toBeTruthy();
  });
});

describe('formatting helpers', () => {
  it('formats rupees in Indian grouping', () => {
    expect(formatINR(5500)).toBe('₹5,500');
    expect(formatINR(150000)).toBe('₹1,50,000');
  });
  it('formats dates as DD MMM YYYY', () => {
    expect(formatDateDMY('2026-01-05')).toBe('05 Jan 2026');
  });
  it('normalises Indian phone numbers to E.164', () => {
    expect(normalizeIndianPhone('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91-9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('919876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('12345')).toBeNull();
    expect(normalizeIndianPhone('+14155552671')).toBeNull();
  });
});
