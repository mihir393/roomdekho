import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ROOM_CATEGORIES, GENDER_PREFERENCES, DURATION_OPTIONS } from '@roomdekho/shared';
import { api } from '../../lib/api.js';
import { ROOM_CATEGORY_LABELS, GENDER_LABELS } from '../../lib/format.js';
import { SearchBar } from '../../components/property/SearchBar.jsx';
import { PropertyGrid } from '../../components/property/PropertyCard.jsx';
import { EmptyState, ErrorState, Select, Button } from '../../components/ui/index.jsx';
import { Seo } from '../../lib/useSeo.jsx';

const RENT_RANGES = [
  ['', 'Any'], ['0-5000', 'Under ₹5,000'], ['5000-8000', '₹5,000 – ₹8,000'], ['8000-12000', '₹8,000 – ₹12,000'], ['12000-', '₹12,000+'],
];

function Section({ title, subtitle, type }) {
  const q = useQuery({ queryKey: ['featured', type], queryFn: () => api('/properties/featured', { params: { type, limit: 8 } }) });
  return (
    <section className="container-page mt-14">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">{title}</h2>
          <p className="text-sm text-slate-600">{subtitle}</p>
        </div>
        <Link to={`/search?sort=${type === 'recent' ? 'newest' : 'relevance'}`} className="shrink-0 text-sm font-semibold underline">See all</Link>
      </div>
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !q.isLoading && !q.data.items.length ? <EmptyState title="No listings yet" message="New PGs are added every week. Check back soon." />
          : <PropertyGrid items={q.data?.items || []} loading={q.isLoading} count={4} />}
    </section>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const [f, setF] = useState({ rent: '', roomCategory: '', gender: '', duration: '' });
  const apply = (e) => {
    e.preventDefault();
    const sp = new URLSearchParams();
    const [min, max] = f.rent.split('-');
    if (min) sp.set('minRent', min);
    if (max) sp.set('maxRent', max);
    if (f.roomCategory) sp.set('roomCategory', f.roomCategory);
    if (f.gender) sp.set('gender', f.gender);
    if (f.duration) sp.set('duration', f.duration);
    navigate(`/search?${sp}`);
  };
  return (
    <>
      <Seo description="Find PGs, hostels and shared rooms by location, budget, room type and duration. Compare rent, deposits and amenities, then book directly with the owner on WhatsApp." />
      <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 via-white to-white">
        <div className="container-page pb-10 pt-12 text-center sm:pt-20">
          <p className="mb-3 inline-block rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-700 shadow-card">For students and working professionals</p>
          <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight text-slate-900 sm:text-display">Find Your Perfect PG &amp; Room</h1>
          <p className="mx-auto mt-4 max-w-2xl text-slate-600 sm:text-lg">Compare verified PGs by rent, room type and amenities. See the full cost up front, then book directly with the owner on WhatsApp.</p>
          <div className="mx-auto mt-8 max-w-2xl"><SearchBar /></div>

          <form onSubmit={apply} className="mx-auto mt-6 grid max-w-3xl grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-card sm:grid-cols-5" aria-label="Quick filters">
            <Select label="Rent" value={f.rent} onChange={(e) => setF({ ...f, rent: e.target.value })}>
              {RENT_RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
            <Select label="Room type" value={f.roomCategory} onChange={(e) => setF({ ...f, roomCategory: e.target.value })}>
              <option value="">Any</option>
              {ROOM_CATEGORIES.map((c) => <option key={c} value={c}>{ROOM_CATEGORY_LABELS[c]}</option>)}
            </Select>
            <Select label="For" value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })}>
              <option value="">Anyone</option>
              {GENDER_PREFERENCES.map((g) => <option key={g} value={g}>{GENDER_LABELS[g]}</option>)}
            </Select>
            <Select label="Duration" value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })}>
              <option value="">Any</option>
              {DURATION_OPTIONS.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'month' : 'months'}</option>)}
            </Select>
            <div className="col-span-2 flex items-end sm:col-span-1"><Button type="submit" variant="dark" className="w-full">Show PGs</Button></div>
          </form>
        </div>
      </section>

      <Section type="recent" title="Recently added" subtitle="Fresh listings, verified by our team." />
      <Section type="popular" title="Popular right now" subtitle="Most viewed and enquired about in the last 30 days." />

      <section className="container-page mt-16">
        <div className="grid gap-6 rounded-3xl bg-slate-900 p-8 text-white sm:grid-cols-3 sm:p-10">
          {[
            ['1', 'Search and compare', 'Filter by locality, budget, room type, gender and how long you want to stay.'],
            ['2', 'See the real cost', 'Rent, deposit and extra charges are shown up front, with an instant estimate.'],
            ['3', 'Book on WhatsApp', 'Send the owner a ready-made message. The owner confirms your booking directly.'],
          ].map(([n, t, d]) => (
            <div key={n}>
              <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-500 font-bold">{n}</span>
              <h3 className="mt-3 text-lg font-semibold">{t}</h3>
              <p className="mt-1 text-sm text-slate-300">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-3xl border border-slate-200 p-8 sm:flex-row">
          <div>
            <h2 className="text-xl font-bold">Own a PG or hostel?</h2>
            <p className="text-sm text-slate-600">List it for free and get inquiries straight to your WhatsApp.</p>
          </div>
          <Button to="/owner/register" variant="primary" size="lg">List your PG</Button>
        </div>
      </section>
    </>
  );
}
