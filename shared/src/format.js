const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** Formats integer rupees in Indian grouping: 150000 -> "₹1,50,000". */
export function formatINR(amount) {
  return `₹${inr.format(Math.round(Number(amount) || 0))}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Formats a date (Date or YYYY-MM-DD) as "DD MMM YYYY". Date-only strings are not shifted by time zone. */
export function formatDateDMY(value) {
  let y; let m; let d;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    [y, m, d] = value.split('-').map(Number);
  } else {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return '';
    y = dt.getFullYear(); m = dt.getMonth() + 1; d = dt.getDate();
  }
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
}

/** Normalises an Indian phone number to E.164 (+91XXXXXXXXXX). Returns null when invalid. */
export function normalizeIndianPhone(input) {
  if (input == null) return null;
  let digits = String(input).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) {
    digits = digits.slice(1);
    if (!digits.startsWith('91')) return null;
    digits = digits.slice(2);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}
