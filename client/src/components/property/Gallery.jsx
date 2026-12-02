import { useCallback, useEffect, useState } from 'react';
import { imgSrc } from '../../lib/format.js';

export function Lightbox({ images, index, onClose, onIndex, title }) {
  const prev = useCallback(() => onIndex((index - 1 + images.length) % images.length), [index, images.length, onIndex]);
  const next = useCallback(() => onIndex((index + 1) % images.length), [index, images.length, onIndex]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose, prev, next]);
  return (
    <div className="fixed inset-0 z-[1500] flex flex-col bg-black/95 text-white" role="dialog" aria-modal="true" aria-label={`${title} photos`}>
      <div className="flex items-center justify-between p-4">
        <span className="text-sm">{index + 1} / {images.length}</span>
        <button type="button" onClick={onClose} className="rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-white/10" autoFocus>Close ✕</button>
      </div>
      <div className="relative flex flex-1 items-center justify-center px-4 pb-6">
        <img src={imgSrc(images[index]?.url)} alt={`${title} photo ${index + 1}`} className="max-h-full max-w-full rounded-lg object-contain" />
        {images.length > 1 && (
          <>
            <button type="button" onClick={prev} aria-label="Previous photo" className="absolute left-3 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl hover:bg-white/25">‹</button>
            <button type="button" onClick={next} aria-label="Next photo" className="absolute right-3 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl hover:bg-white/25">›</button>
          </>
        )}
      </div>
    </div>
  );
}

export function Gallery({ images = [], title }) {
  const [open, setOpen] = useState(null);
  if (!images.length) return null;
  const [first, ...rest] = images;
  return (
    <>
      <div className="relative grid h-64 grid-cols-4 grid-rows-2 gap-2 overflow-hidden rounded-2xl sm:h-[420px]">
        <button type="button" onClick={() => setOpen(0)} className="col-span-4 row-span-2 sm:col-span-2" aria-label="Open photo 1">
          <img src={imgSrc(first.url)} alt={`${title} cover photo`} className="h-full w-full object-cover hover:opacity-95" />
        </button>
        {rest.slice(0, 4).map((img, i) => (
          <button type="button" key={img.publicId || i} onClick={() => setOpen(i + 1)} className="hidden sm:block" aria-label={`Open photo ${i + 2}`}>
            <img src={imgSrc(img.url)} alt={`${title} photo ${i + 2}`} className="h-full w-full object-cover hover:opacity-90" loading="lazy" />
          </button>
        ))}
        <button type="button" onClick={() => setOpen(0)} className="absolute bottom-3 right-3 rounded-lg border border-slate-900 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 shadow-card">
          Show all {images.length} photos
        </button>
      </div>
      {open !== null && <Lightbox images={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} title={title} />}
    </>
  );
}
