import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { PropertyGrid } from '../../components/property/PropertyCard.jsx';
import { EmptyState, ErrorState, Skeleton, Badge, Button } from '../../components/ui/index.jsx';
import { formatINR, formatDateDMY, timeAgo } from '../../lib/format.js';
import { Seo } from '../../lib/useSeo.jsx';

export function Favourites() {
  const q = useQuery({ queryKey: ['favourites'], queryFn: () => api('/me/favorites') });
  return (
    <div className="container-page py-8">
      <Seo title="Saved PGs" noindex />
      <h1 className="mb-6 text-2xl font-bold">Saved PGs</h1>
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !q.isLoading && !q.data.items.length ? <EmptyState icon="❤️" title="No saved PGs yet" message="Tap the heart on any listing to save it here." action={<Button to="/search" variant="dark">Browse PGs</Button>} />
          : <PropertyGrid items={q.data?.items || []} loading={q.isLoading} count={4} />}
    </div>
  );
}

const STATUS = { new: ['Sent', 'blue'], contacted: ['Owner contacted', 'amber'], confirmed: ['Confirmed', 'green'], closed: ['Closed', 'gray'] };

export function MyInquiries() {
  const q = useQuery({ queryKey: ['my-inquiries'], queryFn: () => api('/me/inquiries') });
  return (
    <div className="container-page py-8">
      <Seo title="My inquiries" noindex />
      <h1 className="text-2xl font-bold">My inquiries</h1>
      <p className="mb-6 mt-1 text-sm text-slate-600">Every time you tap “Book via WhatsApp” while logged in, we keep a record here. Bookings are confirmed by the owner on WhatsApp.</p>
      {q.isLoading ? <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
          : !q.data.items.length ? <EmptyState icon="💬" title="No inquiries yet" message="When you contact an owner through RoomDekho, it will show up here." action={<Button to="/search" variant="dark">Find a PG</Button>} />
            : (
              <ul className="space-y-3">
                {q.data.items.map((i) => (
                  <li key={i._id} className="card flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold">{i.propertyId ? <Link to={`/pg/${i.propertyId.slug}`} className="hover:underline">{i.propertyId.name}</Link> : 'Listing removed'}</p>
                      <p className="text-sm text-slate-600">{i.roomTypeId?.title} · Move-in {formatDateDMY(i.moveInDate)} · {i.durationMonths} months · Est. {formatINR(i.estimatedTotal)}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      {i.waitlist && <Badge color="violet">Waitlist</Badge>}
                      <Badge color={STATUS[i.status][1]}>{STATUS[i.status][0]}</Badge>
                      <span className="text-xs text-slate-500">{timeAgo(i.createdAt)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
    </div>
  );
}
