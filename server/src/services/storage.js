import { AppError } from '../lib/errors.js';
import { randomHex } from '../lib/text.js';

/**
 * Image storage. Production: Supabase Storage (public bucket, signed upload URLs, so the file goes
 * straight from the browser to Supabase). Development: files on disk served by the Node server.
 * An image is stored on a listing as { url, publicId } where publicId is the object path.
 */
export const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_BYTES = 5 * 1024 * 1024;

const ownerPrefix = (ownerId) => `owners/${ownerId}/`;
export const publicUrl = (cfg, path) => `${cfg.supabaseUrl}/storage/v1/object/public/${cfg.storageBucket}/${path}`;
export const localUrl = (cfg, rel) => `${cfg.localUploadBaseUrl}/uploads/${rel}`;

const storageFetch = (cfg, path, init = {}) => fetch(`${cfg.supabaseUrl}/storage/v1${path}`, {
  ...init,
  headers: { apikey: cfg.supabaseServiceKey, Authorization: `Bearer ${cfg.supabaseServiceKey}`, 'Content-Type': 'application/json', ...init.headers },
  signal: AbortSignal.timeout(10000),
});

/** What the browser needs to upload one image. */
export async function createUploadTicket(cfg, ownerId, contentType) {
  if (cfg.storageProvider !== 'supabase') {
    return { provider: 'local', uploadUrl: '/api/v1/owner/uploads/local', maxBytes: MAX_BYTES };
  }
  const ext = EXT[contentType];
  if (!ext) throw new AppError(400, 'UPLOAD_ERROR', 'Only JPEG, PNG and WebP images are allowed');
  const path = `${ownerPrefix(ownerId)}${randomHex(12)}.${ext}`;
  const res = await storageFetch(cfg, `/object/upload/sign/${cfg.storageBucket}/${path}`, { method: 'POST', body: '{}' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    console.error('storage sign failed', res.status, data);
    throw new AppError(502, 'UPLOAD_ERROR', 'Could not prepare the upload. Please try again.');
  }
  return {
    provider: 'supabase',
    method: 'PUT',
    uploadUrl: `${cfg.supabaseUrl}/storage/v1${data.url}`,
    contentType,
    maxBytes: MAX_BYTES,
    image: { url: publicUrl(cfg, path), publicId: path },
  };
}

/** Confirms an image reference was uploaded by this owner (owner-scoped path and the expected URL). */
export function imageBelongsToOwner(cfg, image, ownerId) {
  if (!image?.publicId || !image?.url) return false;
  const id = String(image.publicId);
  if (id.includes('..')) return false;
  if (id.startsWith(`local/${ownerPrefix(ownerId)}`)) return image.url === localUrl(cfg, id.slice('local/'.length));
  if (cfg.storageProvider === 'supabase' && id.startsWith(ownerPrefix(ownerId))) return image.url === publicUrl(cfg, id);
  return false;
}

/** Checks magic bytes so a renamed file cannot pass as an image. */
export function sniffImageType(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const ascii = (s, e) => String.fromCharCode(...b.subarray(s, e));
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return 'image/png';
  if (b.length > 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Deletes images from storage. Failures are logged, not thrown. */
export async function deleteImages(c, images = []) {
  const cfg = c.get('cfg');
  const local = images.filter((i) => i?.publicId?.startsWith('local/'));
  const remote = images.filter((i) => i?.publicId?.startsWith('owners/')).map((i) => i.publicId);
  const localStore = c.get('localStore');
  if (localStore) await Promise.all(local.map((i) => localStore.remove(i.publicId.slice('local/'.length)).catch(() => {})));
  if (remote.length && cfg.storageProvider === 'supabase') {
    try {
      await storageFetch(cfg, `/object/${cfg.storageBucket}`, { method: 'DELETE', body: JSON.stringify({ prefixes: remote }) });
    } catch (err) { console.error('image delete failed', err.message); }
  }
}
