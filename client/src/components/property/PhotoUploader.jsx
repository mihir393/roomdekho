import { useRef, useState } from 'react';
import { ALLOWED_IMAGE_TYPES, LIMITS } from '@roomdekho/shared';
import { uploadImage } from '../../lib/api.js';
import { imgSrc } from '../../lib/format.js';
import { Button } from '../ui/index.jsx';

/**
 * Multi-upload with progress, drag-to-reorder, cover selection (first photo) and removal.
 * value: [{ url, publicId }]
 */
export function PhotoUploader({ value = [], onChange, max = 15, label = 'Photos', error }) {
  const [uploads, setUploads] = useState([]); // { id, name, progress, error }
  const [dragIndex, setDragIndex] = useState(null);
  const inputRef = useRef(null);
  const latest = useRef(value);
  latest.current = value;

  const addFiles = async (files) => {
    const room = max - latest.current.length - uploads.filter((u) => !u.error).length;
    const list = [...files].slice(0, Math.max(0, room));
    for (const file of list) {
      const id = Math.random().toString(36).slice(2);
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) { setUploads((u) => [...u, { id, name: file.name, error: 'Only JPEG, PNG or WebP' }]); continue; }
      if (file.size > LIMITS.imageMaxBytes) { setUploads((u) => [...u, { id, name: file.name, error: 'Larger than 5 MB' }]); continue; }
      setUploads((u) => [...u, { id, name: file.name, progress: 0 }]);
      try {
        const img = await uploadImage(file, (p) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, progress: p } : x))));
        onChange([...latest.current, img]);
        setUploads((u) => u.filter((x) => x.id !== id));
      } catch (e) {
        setUploads((u) => u.map((x) => (x.id === id ? { ...x, error: e.message } : x)));
      }
    }
  };

  const move = (from, to) => {
    if (to < 0 || to >= value.length || from === to) return;
    const next = [...value];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="label mb-0">{label} <span className="font-normal text-slate-500">({value.length}/{max})</span></p>
        <Button type="button" size="sm" variant="outline" onClick={() => inputRef.current?.click()} disabled={value.length >= max}>Add photos</Button>
      </div>
      <input ref={inputRef} type="file" accept={ALLOWED_IMAGE_TYPES.join(',')} multiple className="sr-only" tabIndex={-1}
        onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} aria-label={`Upload ${label.toLowerCase()}`} />
      <div
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
        onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } }}
        className={`rounded-2xl border-2 border-dashed p-3 ${error ? 'border-red-400' : 'border-slate-300'}`}
      >
        {value.length === 0 && !uploads.length && (
          <button type="button" onClick={() => inputRef.current?.click()} className="w-full py-10 text-center text-sm text-slate-500">
            Drag photos here or <span className="font-semibold text-slate-900 underline">browse</span>. JPEG, PNG or WebP, up to 5 MB each.
          </button>
        )}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {value.map((img, i) => (
            <li key={img.publicId} draggable
              onDragStart={() => setDragIndex(i)} onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); if (dragIndex !== null) move(dragIndex, i); setDragIndex(null); }}
              className={`group relative aspect-[4/3] overflow-hidden rounded-xl border bg-slate-100 ${i === 0 ? 'border-slate-900 ring-2 ring-slate-900' : 'border-slate-200'} ${dragIndex === i ? 'opacity-50' : ''}`}>
              <img src={imgSrc(img.url)} alt={`Photo ${i + 1}`} className="h-full w-full cursor-move object-cover" />
              {i === 0 && <span className="absolute left-2 top-2 rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-white">Cover</span>}
              <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-gradient-to-t from-black/70 to-transparent p-1.5">
                <div className="flex gap-1">
                  <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} className="rounded bg-white/90 px-1.5 text-xs font-bold disabled:opacity-40" aria-label={`Move photo ${i + 1} left`}>←</button>
                  <button type="button" onClick={() => move(i, i + 1)} disabled={i === value.length - 1} className="rounded bg-white/90 px-1.5 text-xs font-bold disabled:opacity-40" aria-label={`Move photo ${i + 1} right`}>→</button>
                  {i !== 0 && <button type="button" onClick={() => move(i, 0)} className="rounded bg-white/90 px-1.5 text-[11px] font-semibold">Set cover</button>}
                </div>
                <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="rounded bg-red-600 px-1.5 text-xs font-semibold text-white" aria-label={`Remove photo ${i + 1}`}>✕</button>
              </div>
            </li>
          ))}
          {uploads.map((u) => (
            <li key={u.id} className="flex aspect-[4/3] flex-col justify-center rounded-xl border border-slate-200 bg-white p-3 text-xs">
              <p className="truncate font-medium">{u.name}</p>
              {u.error ? (
                <div className="mt-1 flex items-center justify-between gap-2 text-red-600"><span>{u.error}</span><button type="button" onClick={() => setUploads((x) => x.filter((y) => y.id !== u.id))} className="underline">Dismiss</button></div>
              ) : (
                <div className="mt-2 h-1.5 overflow-hidden rounded bg-slate-200" role="progressbar" aria-valuenow={u.progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-owner-500 transition-all" style={{ width: `${u.progress}%` }} /></div>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-1 text-xs text-slate-500">Drag to reorder. The first photo is the cover.</p>
      {error && <p className="mt-1 text-xs font-medium text-red-600" role="alert">{error}</p>}
    </div>
  );
}
