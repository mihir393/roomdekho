/** Removes HTML tags and control characters from user-supplied text. */
export function stripHtml(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

/** Escapes LIKE/ILIKE wildcards. */
export const escapeLike = (s) => String(s).replace(/[\\%_]/g, (m) => `\\${m}`);

export function slugify(s) {
  return String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'pg';
}

export function randomHex(bytes = 6) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
