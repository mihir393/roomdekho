import { Link } from 'react-router-dom';
import { formatINR, GENDER_LABELS, AMENITY_LABELS, ROOM_CATEGORY_LABELS, imgSrc } from '../../lib/format.js';
import { Skeleton } from '../ui/index.jsx';
import { FavouriteButton } from './FavouriteButton.jsx';

const GENDER_COLORS = { boys: 'bg-sky-600', girls: 'bg-pink-600', 'co-living': 'bg-violet-600' };

export function PropertyCard({ p, active, onHover }) {
  return (
    <article className={`group relative rounded-2xl transition ${active ? 'ring-2 ring-slate-900 ring-offset-4' : ''}`}
      onMouseEnter={() => onHover?.(p._id)} onMouseLeave={() => onHover?.(null)}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-100">
        <img src={imgSrc(p.cover?.url)} alt={`${p.name} in ${p.address.locality}`} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
        <span className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-bold text-white ${GENDER_COLORS[p.genderPreference]}`}>{GENDER_LABELS[p.genderPreference]}</span>
        <div className="absolute right-2 top-2 z-10"><FavouriteButton propertyId={p._id} /></div>
        {p.availableBeds === 0 && <span className="absolute bottom-3 left-3 rounded-full bg-slate-900/85 px-2.5 py-1 text-xs font-semibold text-white">Currently full</span>}
      </div>
      <div className="mt-3 space-y-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold leading-snug text-slate-900">
            <Link to={`/pg/${p.slug}`} className="after:absolute after:inset-0 focus:outline-none">{p.name}</Link>
          </h3>
          {p.distanceKm != null && <span className="shrink-0 text-xs font-medium text-slate-500">{p.distanceKm} km</span>}
        </div>
        <p className="text-sm text-slate-600">{p.address.locality}, {p.address.city}</p>
        <p className="text-sm text-slate-500">{(p.roomCategories || []).map((c) => ROOM_CATEGORY_LABELS[c]).join(' · ') || 'Rooms coming soon'}</p>
        {p.amenities?.length > 0 && (
          <p className="truncate text-xs text-slate-500">{p.amenities.slice(0, 4).map((a) => AMENITY_LABELS[a]).join(' · ')}</p>
        )}
        <p className="pt-1 text-slate-900">
          {p.minRent ? <><span className="text-sm text-slate-600">From </span><span className="font-bold">{formatINR(p.minRent)}</span><span className="text-sm text-slate-600">/month</span></> : <span className="text-sm text-slate-500">Price on request</span>}
        </p>
      </div>
    </article>
  );
}

export function PropertyCardSkeleton() {
  return (
    <div>
      <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
      <Skeleton className="mt-3 h-4 w-3/4" />
      <Skeleton className="mt-2 h-3 w-1/2" />
      <Skeleton className="mt-2 h-3 w-1/3" />
    </div>
  );
}

export function PropertyGrid({ items, loading, count = 8, cols = 'sm:grid-cols-2 lg:grid-cols-4', activeId, onHover }) {
  return (
    <div className={`grid grid-cols-1 gap-x-6 gap-y-8 ${cols}`}>
      {loading ? Array.from({ length: count }, (_, i) => <PropertyCardSkeleton key={i} />)
        : items.map((p) => <PropertyCard key={p._id} p={p} active={activeId === p._id} onHover={onHover} />)}
    </div>
  );
}
