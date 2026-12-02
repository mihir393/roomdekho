const BASE = (import.meta.env.VITE_API_URL || '') + '/api/v1';

let accessToken = null;
let refreshing = null;
const listeners = new Set();

export const setAccessToken = (t) => { accessToken = t; };
export const getAccessToken = () => accessToken;
/** Called when the session can no longer be refreshed. */
export const onSessionExpired = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `Request failed (${status})`);
    this.status = status;
    this.code = body?.error?.code;
    this.fields = body?.error?.fields;
  }
}

export async function refreshSession() {
  if (!refreshing) {
    refreshing = fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new ApiError(r.status, body);
        accessToken = body.accessToken;
        return body;
      })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

function toQuery(params) {
  if (!params) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => sp.append(k, x));
    else sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export async function api(path, { method = 'GET', body, params, form, retry = true, signal } = {}) {
  const headers = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${path}${toQuery(params)}`, {
    method, headers, credentials: 'include', signal,
    body: form || (body !== undefined ? JSON.stringify(body) : undefined),
  });
  if (res.status === 401 && retry && !path.startsWith('/auth/') && !path.startsWith('/admin/auth/')) {
    try {
      await refreshSession();
      return api(path, { method, body, params, form, retry: false, signal });
    } catch {
      accessToken = null;
      listeners.forEach((fn) => fn());
    }
  }
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

/**
 * Uploads one image with progress. Production: a signed upload URL from the API, then a direct PUT to
 * Supabase Storage. Development: a multipart POST to the local API.
 */
export async function uploadImage(file, onProgress) {
  const ticket = await api('/owner/uploads/signature', { method: 'POST', body: { contentType: file.type } });
  const supabase = ticket.provider === 'supabase';
  if (ticket.maxBytes && file.size > ticket.maxBytes) {
    throw new ApiError(400, { error: { message: 'Each image must be 5 MB or smaller' } });
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let payload;
    if (supabase) {
      xhr.open('PUT', ticket.uploadUrl);
      xhr.setRequestHeader('Content-Type', ticket.contentType || file.type);
      xhr.setRequestHeader('x-upsert', 'false');
      payload = file;
    } else {
      xhr.open('POST', `${BASE.replace(/\/api\/v1$/, '')}${ticket.uploadUrl}`);
      xhr.withCredentials = true;
      xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
      payload = new FormData();
      payload.append('file', file);
    }
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(supabase ? ticket.image : data);
      else {
        const message = data.error?.message || (typeof data.error === 'string' ? data.error : null) || data.message || 'Upload failed';
        reject(new ApiError(xhr.status, { error: { message } }));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, { error: { message: 'Network error during upload' } }));
    xhr.send(payload);
  });
}
