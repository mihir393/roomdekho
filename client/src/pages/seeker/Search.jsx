import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ROOM_CATEGORIES, GENDER_PREFERENCES, AMENITIES, DURATION_OPTIONS } from '@roomdekho/shared';
import { api } from '../../lib/api.js';
import { ROOM_CATEGORY_LABELS, GENDER_LABELS, AMENITY_LABELS } from '../../lib/format.js';
import { SearchBar } from '../../components/property/SearchBar.jsx';
import { PropertyGrid } from '../../components/property/PropertyCard.jsx';
import { MapView } from '../../components/map/index.jsx';
import { Button, EmptyState, ErrorState, Modal, Pagination, Input, Select, Alert, cx } from '../../components/ui/index.jsx';
import { Seo } from '../../lib/useSeo.jsx';

const ARRAY_KEYS = ['roomCategory', 'amenities'];
const FILTER_KEYS = ['q', 'city', 'locality', 'lat', 'lng', 'radiusKm', 'minRent', 'maxRent', 'roomCategory', 'gender', 'amenities', 'duration'];

function readParams(sp) {
  const o = {};
  for (const k of [...FILTER_KEYS, 'sort', 'page']) {
    if (ARRAY_KEYS.includes(k)) { const v = sp.getAll(k); if (v.length) o[k] = v; } else if (sp.get(k)) o[k] = sp.get(k);
  }
  return o;
}

function Toggle({ active, onClick, children }) {
  return <button type="button" onClick={onClick} aria-pressed={active} className={cx('chip', active && 'chip-active')}>{children}</button>;
}

function FiltersModal({ open, onClose, value, onApply }) {
  const [d, setD] = useState(value);
  const toggle = (k, v) => setD((x) => ({ ...x, [k]: (x[k] || []).includes(v) ? x[k].filter((y) => y !== v) : [...(x[k] || []), v] }));
  return (
    <Modal open={open} onClose={onClose} title="Filters" size="lg"
      footer={<><Button variant="ghost" onClick={() => setD({})}>Clear all</Button><Button variant="dark" onClick={() => { onApply(d); onClose(); }}>Show results</Button></>}>
      <div className="space-y-7">
        <fieldset>
          <legend className="mb-3 font-semibold">Monthly rent (lowest room)</legend>
          <div className="grid grid-cols-2 gap-3">
            <Input type="number" inputMode="numeric" label="Min ₹" min={0} value={d.minRent || ''} onChange={(e) => setD({ ...d, minRent: e.target.value })} />
            <Input type="number" inputMode="numeric" label="Max ₹" min={0} value={d.maxRent || ''} onChange={(e) => setD({ ...d, maxRent: e.target.value })} />
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-3 font-semibold">Room type</legend>
          <div className="flex flex-wrap gap-2">{ROOM_CATEGORIES.map((c) => <Toggle key={c} active={(d.roomCategory || []).includes(c)} onClick={() => toggle('roomCategory', c)}>{ROOM_CATEGORY_LABELS[c]}</Toggle>)}</div>
        </fieldset>
        <fieldset>
          <legend className="mb-3 font-semibold">Gender preference</legend>
          <div className="flex flex-wrap gap-2">
            <Toggle active={!d.gender} onClick={() => setD({ ...d, gender: undefined })}>Any</Toggle>
            {GENDER_PREFERENCES.map((g) => <Toggle key={g} active={d.gender === g} onClick={() => setD({ ...d, gender: g })}>{GENDER_LABELS[g]}</Toggle>)}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-3 font-semibold">How long will you stay?</legend>
          <div className="flex flex-wrap gap-2">
            <Toggle active={!d.duration} onClick={() => setD({ ...d, duration: undefined })}>Any</Toggle>
            {DURATION_OPTIONS.map((m) => <Toggle key={m} active={String(d.duration) === String(m)} onClick={() => setD({ ...d, duration: String(m) })}>{m} {m === 1 ? 'month' : 'months'}</Toggle>)}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-3 font-semibold">Amenities</legend>
          <div className="flex flex-wrap gap-2">{AMENITIES.map((a) => <Toggle key={a} active={(d.amenities || []).includes(a)} onClick={() => toggle('amenities', a)}>{AMENITY_LABELS[a]}</Toggle>)}</div>
        </fieldset>
        {(d.lat || d.locality) && (
          <fieldset>
            <legend className="mb-3 font-semibold">Search radius</legend>
            <Select value={d.radiusKm || '10'} onChange={(e) => setD({ ...d, radiusKm: e.target.value })} aria-label="Search radius">
              {[2, 5, 10, 20, 50].map((r) => <option key={r} value={r}>Within {r} km</option>)}
            </Select>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}

export default function Search() {
  const [sp, setSp] = useSearchParams();
  const params = useMemo(() => readParams(sp), [sp]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileView, setMobileView] = useState('list');
  const [hover, setHover] = useState(null);
  const [geoError, setGeoError] = useState(null);
  const [locating, setLocating] = useState(false);
  const page = Number(params.page || 1);

  const q = useQuery({
    queryKey: ['search', params],
    queryFn: ({ signal }) => api('/properties', { params: { ...params, limit: 12 }, signal }),
    placeholderData: keepPreviousData,
  });

  const update = (patch, { resetPage = true } = {}) => {
    const next = { ...params, ...patch };
    if (resetPage) delete next.page;
    const out = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) {
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
      if (Array.isArray(v)) v.forEach((x) => out.append(k, x)); else out.set(k, v);
    }
    setSp(out);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const clearAll = () => setSp(new URLSearchParams());
  const activeCount = FILTER_KEYS.filter((k) => !['q', 'city', 'locality', 'lat', 'lng'].includes(k) && params[k]).length;

  const nearMe = () => {
    setGeoError(null);
    if (!navigator.geolocation) { setGeoError('Your browser does not support location.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); update({ lat: pos.coords.latitude.toFixed(5), lng: pos.coords.longitude.toFixed(5), q: undefined, city: undefined, locality: undefined, sort: 'distance', radiusKm: params.radiusKm || '10' }); },
      (err) => { setLocating(false); setGeoError(err.code === 1 ? 'Location permission was denied. You can search by area instead.' : 'We could not get your location.'); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  };

  const data = q.data;
  const items = data?.items || [];
  const markers = items.map((p) => ({ id: p._id, lat: p.location.coordinates[1], lng: p.location.coordinates[0], label: p.name, sub: `${p.address.locality}, ${p.address.city}`, price: p.minRent, href: `/pg/${p.slug}` }));
  const where = params.locality || params.city || params.q;
  const heading = params.lat ? 'PGs near you' : where ? `PGs in ${[params.locality, params.city].filter(Boolean).join(', ') || `"${params.q}"`}` : 'All PGs';

  return (
    <div className="container-page py-6">
      <Seo title={heading} description={`Browse ${heading.toLowerCase()} on RoomDekho. Compare rent, deposits, amenities and availability.`} />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="lg:w-[520px]"><SearchBar size="sm" initial={params.locality || params.city || params.q || ''} onSubmit={(p) => update({ ...p, lat: undefined, lng: undefined, sort: params.sort === 'distance' ? undefined : params.sort })} /></div>
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
          <button type="button" onClick={() => setFiltersOpen(true)} className={cx('chip shrink-0', activeCount && 'chip-active')}>
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M6 12h12M10 18h4" /></svg>
            Filters{activeCount ? ` (${activeCount})` : ''}
          </button>
          <button type="button" onClick={nearMe} className={cx('chip shrink-0', params.lat && 'chip-active')} disabled={locating}>📍 {locating ? 'Locating…' : 'Near me'}</button>
          {GENDER_PREFERENCES.map((g) => <Toggle key={g} active={params.gender === g} onClick={() => update({ gender: params.gender === g ? undefined : g })}>{GENDER_LABELS[g]}</Toggle>)}
          {ROOM_CATEGORIES.map((c) => {
            const on = (params.roomCategory || []).includes(c);
            return <Toggle key={c} active={on} onClick={() => update({ roomCategory: on ? params.roomCategory.filter((x) => x !== c) : [...(params.roomCategory || []), c] })}>{ROOM_CATEGORY_LABELS[c]}</Toggle>;
          })}
        </div>
      </div>
      {geoError && <Alert tone="warn" className="mt-3">{geoError}</Alert>}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{heading}</h1>
          <p className="text-sm text-slate-600" aria-live="polite">{q.isLoading ? 'Searching…' : `${data?.total ?? 0} ${data?.total === 1 ? 'place' : 'places'} found`}{data?.hasDistance && data.center?.source === 'locality' ? ` within ${params.radiusKm || 10} km` : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="sort" className="text-sm text-slate-600">Sort</label>
          <select id="sort" className="input w-auto py-2" value={params.sort || 'relevance'} onChange={(e) => update({ sort: e.target.value })}>
            <option value="relevance">Relevance</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
            <option value="newest">Newest</option>
            {data?.hasDistance && <option value="distance">Distance</option>}
          </select>
          <div className="flex rounded-full border border-slate-300 p-0.5 lg:hidden" role="group" aria-label="View">
            {['list', 'map'].map((v) => <button key={v} type="button" aria-pressed={mobileView === v} onClick={() => setMobileView(v)} className={cx('rounded-full px-3 py-1 text-sm font-medium capitalize', mobileView === v && 'bg-slate-900 text-white')}>{v}</button>)}
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,42%)]">
        <div className={cx(mobileView === 'map' && 'hidden lg:block')}>
          {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
            : !q.isLoading && !items.length ? (
              <EmptyState icon="🔎" title="No PGs match these filters" message="Try a wider budget, another area or fewer amenities." action={<Button variant="dark" onClick={clearAll}>Clear filters</Button>} />
            ) : (
              <div className={cx(q.isFetching && !q.isLoading && 'opacity-60 transition')}>
                <PropertyGrid items={items} loading={q.isLoading} count={6} cols="sm:grid-cols-2 xl:grid-cols-3" activeId={hover} onHover={setHover} />
                <Pagination page={page} pages={data?.pages} onChange={(p) => update({ page: String(p) }, { resetPage: false })} />
              </div>
            )}
        </div>
        <div className={cx('lg:block', mobileView === 'list' && 'hidden')}>
          <div className="lg:sticky lg:top-24">
            <MapView markers={markers} activeId={hover} onHover={setHover} center={data?.center ? { lat: data.center.lat, lng: data.center.lng } : undefined} radiusKm={data?.center ? Number(params.radiusKm || 10) : undefined} className="h-[70vh] lg:h-[calc(100vh-8rem)]" />
          </div>
        </div>
      </div>
      <FiltersModal key={filtersOpen ? 'open' : 'closed'} open={filtersOpen} onClose={() => setFiltersOpen(false)} value={params} onApply={(d) => update({ ...d })} />
    </div>
  );
}
