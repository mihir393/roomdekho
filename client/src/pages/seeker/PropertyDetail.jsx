import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { ListingView } from '../../components/property/ListingView.jsx';
import { ErrorState, Skeleton } from '../../components/ui/index.jsx';
import { Seo } from '../../lib/useSeo.jsx';
import { formatINR } from '../../lib/format.js';
import NotFound from './NotFound.jsx';

export default function PropertyDetail() {
  const { slug } = useParams();
  const q = useQuery({ queryKey: ['property', slug], queryFn: () => api(`/properties/${slug}`), retry: (n, e) => e.status !== 404 && n < 2 });
  if (q.isError && q.error.status === 404) return <NotFound message="This listing is not available. It may have been removed or is not yet live." />;
  return (
    <div className="container-page py-6">
      <nav className="mb-4 text-sm text-slate-500" aria-label="Breadcrumb"><Link to="/" className="hover:underline">Home</Link> / <Link to="/search" className="hover:underline">Search</Link>{q.data && <> / <Link to={`/search?city=${encodeURIComponent(q.data.property.address.city)}`} className="hover:underline">{q.data.property.address.city}</Link></>}</nav>
      {q.isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-8 w-1/2" /><Skeleton className="h-4 w-1/3" /><Skeleton className="h-64 w-full sm:h-[420px]" />
          <div className="grid gap-6 lg:grid-cols-[1fr_380px]"><Skeleton className="h-64" /><Skeleton className="h-80" /></div>
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.data && (
        <>
          <Seo
            title={`${q.data.property.name}, ${q.data.property.address.locality}`}
            description={`${q.data.property.name} in ${q.data.property.address.locality}, ${q.data.property.address.city}. Rooms from ${formatINR(Math.min(...q.data.rooms.map((r) => r.rentPerMonth), q.data.property.minRent || Infinity))}/month. ${q.data.property.description?.slice(0, 120) || ''}`}
            image={q.data.property.images?.[0]?.url}
          />
          <ListingView property={q.data.property} rooms={q.data.rooms} />
        </>
      )}
    </div>
  );
}
