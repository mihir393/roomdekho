import { useState } from 'react';
import { formatINR, AMENITY_LABELS, ROOM_CATEGORY_LABELS, isSharedCategory, imgSrc } from '../../lib/format.js';
import { Badge, Button } from '../ui/index.jsx';
import { Lightbox } from './Gallery.jsx';

export function RoomCard({ room, selected, onSelect, title }) {
  const [photo, setPhoto] = useState(null);
  const full = room.availableBeds === 0;
  return (
    <div className={`flex flex-col gap-4 rounded-2xl border p-4 sm:flex-row ${selected ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'}`}>
      {room.images?.length > 0 && (
        <button type="button" onClick={() => setPhoto(0)} className="relative h-40 shrink-0 overflow-hidden rounded-xl sm:h-32 sm:w-44" aria-label={`View ${room.title} photos`}>
          <img src={imgSrc(room.images[0].url)} alt={`${room.title} room`} className="h-full w-full object-cover" loading="lazy" />
          {room.images.length > 1 && <span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">{room.images.length} photos</span>}
        </button>
      )}
      <div className="flex flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold">{room.title}</h3>
            <p className="text-xs text-slate-500">{ROOM_CATEGORY_LABELS[room.category]}</p>
          </div>
          {full ? <Badge color="red">Full</Badge> : <Badge color="green">{room.availableBeds} of {room.totalBeds} beds available</Badge>}
        </div>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div><dt className="text-xs text-slate-500">Rent</dt><dd className="font-semibold">{formatINR(room.rentPerMonth)}<span className="text-xs font-normal text-slate-500">/mo{isSharedCategory(room.category) ? ' per person' : ''}</span></dd></div>
          <div><dt className="text-xs text-slate-500">Deposit</dt><dd className="font-semibold">{formatINR(room.securityDeposit)}</dd></div>
          <div><dt className="text-xs text-slate-500">Min. stay</dt><dd className="font-semibold">{room.minDurationMonths} {room.minDurationMonths === 1 ? 'month' : 'months'}</dd></div>
        </dl>
        {room.amenities?.length > 0 && <p className="text-xs text-slate-600">{room.amenities.map((a) => AMENITY_LABELS[a]).join(' · ')}</p>}
        {onSelect && (
          <div><Button size="sm" variant={selected ? 'dark' : 'outline'} onClick={() => onSelect(room._id)} aria-pressed={selected}>{selected ? 'Selected' : full ? 'Select (waitlist)' : 'Select room'}</Button></div>
        )}
      </div>
      {photo !== null && <Lightbox images={room.images} index={photo} onIndex={setPhoto} onClose={() => setPhoto(null)} title={`${title} – ${room.title}`} />}
    </div>
  );
}
