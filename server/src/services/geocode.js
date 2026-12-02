import { env } from '../config/env.js';

const cache = new Map();
const TTL = 24 * 60 * 60 * 1000;

/**
 * Address → coordinates via Nominatim (OpenStreetMap), restricted to India.
 * Results are cached in memory. Returns [] when the service is unreachable.
 */
export async function geocode(query, { limit = 5 } = {}) {
  const q = String(query || '').trim();
  if (!q || env.isTest) return [];
  const key = `${q.toLowerCase()}|${limit}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  try {
    const url = new URL('/search', env.nominatimUrl);
    url.search = new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'in', addressdetails: '1', limit: String(limit) }).toString();
    const res = await fetch(url, { headers: { 'User-Agent': env.nominatimUserAgent, Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const data = await res.json();
    const value = data.map((r) => ({
      label: r.display_name,
      lat: Number(r.lat),
      lng: Number(r.lon),
      locality: r.address?.suburb || r.address?.neighbourhood || r.address?.city_district || r.address?.village || '',
      city: r.address?.city || r.address?.town || r.address?.county || '',
      state: r.address?.state || '',
      pincode: r.address?.postcode || '',
    }));
    cache.set(key, { value, expires: Date.now() + TTL });
    return value;
  } catch {
    return [];
  }
}
