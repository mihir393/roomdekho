import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';
import { env, cloudinaryEnabled } from '../config/env.js';

export const UPLOAD_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../uploads');

if (cloudinaryEnabled()) {
  cloudinary.config({ cloud_name: env.cloudinary.cloudName, api_key: env.cloudinary.apiKey, api_secret: env.cloudinary.apiSecret, secure: true });
}

export const ownerFolder = (ownerId) => `${env.cloudinary.folder}/owners/${ownerId}`;
const localPrefix = (ownerId) => `local/owners/${ownerId}/`;

/** Returns what the client needs to upload an image directly. */
export function createUploadTicket(ownerId) {
  if (!cloudinaryEnabled()) {
    return { provider: 'local', uploadUrl: '/api/v1/owner/uploads/local' };
  }
  const timestamp = Math.round(Date.now() / 1000);
  const params = { timestamp, folder: ownerFolder(ownerId), allowed_formats: 'jpg,jpeg,png,webp' };
  const signature = cloudinary.utils.api_sign_request(params, env.cloudinary.apiSecret);
  return {
    provider: 'cloudinary',
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.cloudinary.cloudName}/image/upload`,
    apiKey: env.cloudinary.apiKey,
    ...params,
    signature,
    maxBytes: 5 * 1024 * 1024,
  };
}

/** Confirms an image reference was uploaded by this owner (folder-scoped public ID and expected URL host). */
export function imageBelongsToOwner(image, ownerId) {
  if (!image?.publicId || !image?.url) return false;
  if (image.publicId.startsWith(localPrefix(ownerId))) {
    return image.url === `${env.publicServerUrl}/uploads/${image.publicId.slice('local/'.length)}`;
  }
  if (cloudinaryEnabled() && image.publicId.startsWith(`${ownerFolder(ownerId)}/`)) {
    try {
      const u = new URL(image.url);
      return u.hostname === 'res.cloudinary.com' && u.pathname.startsWith(`/${env.cloudinary.cloudName}/`) && u.pathname.includes(image.publicId);
    } catch { return false; }
  }
  return false;
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Checks magic bytes so a renamed file cannot pass as an image. */
export function sniffImageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

/** Dev fallback when Cloudinary is not configured: stores the file under server/uploads. */
export async function saveLocalImage(ownerId, buffer) {
  const type = sniffImageType(buffer);
  if (!type) return null;
  const rel = `owners/${ownerId}/${crypto.randomBytes(12).toString('hex')}.${EXT[type]}`;
  const full = path.join(UPLOAD_DIR, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buffer);
  return { url: `${env.publicServerUrl}/uploads/${rel}`, publicId: `local/${rel}` };
}

/** Deletes images from storage. Failures are logged, not thrown. */
export async function deleteImages(images = []) {
  await Promise.all(images.map(async (img) => {
    try {
      if (!img?.publicId) return;
      if (img.publicId.startsWith('local/')) {
        const full = path.join(UPLOAD_DIR, img.publicId.slice('local/'.length));
        if (full.startsWith(UPLOAD_DIR)) await fs.rm(full, { force: true });
      } else if (img.publicId.startsWith('seed/')) {
        // sample images are not stored anywhere we manage
      } else if (cloudinaryEnabled()) {
        await cloudinary.uploader.destroy(img.publicId);
      }
    } catch (err) {
      console.error('image delete failed', img.publicId, err.message);
    }
  }));
}
