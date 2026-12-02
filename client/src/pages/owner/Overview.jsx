import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { StatCard, Skeleton, ErrorState, Button } from '../../components/ui/index.jsx';
import { OwnerPageHeader, useOwnerApproved } from '../../components/layout/OwnerLayout.jsx';
import { useAuth } from '../../lib/auth.jsx';

export default function Overview() {
  const { user } = useAuth();
  const approved = useOwnerApproved();
  const q = useQuery({ queryKey: ['owner-overview'], queryFn: () => api('/owner/overview') });
  const d = q.data;
  return (
    <div>
      <OwnerPageHeader title={`Hello, ${user?.name?.split(' ')[0]}`} description="Here's how your listings are doing."
        action={approved && <Button to="/owner/properties/new" variant="owner">+ Add property</Button>} />
      {q.isLoading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Properties" value={d.properties.total} sub={`${d.properties.published} published`} />
              <StatCard label="Total beds" value={d.beds.total} sub={`${d.beds.available} available now`} />
              <StatCard label="Available beds" value={d.beds.available} sub={d.beds.total ? `${Math.round((1 - d.beds.available / d.beds.total) * 100)}% occupied` : '—'} />
              <StatCard label="New inquiries" value={d.newInquiries} sub="Not yet contacted" />
            </div>
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <div className="card p-5">
                <h2 className="font-semibold">Listings by status</h2>
                <dl className="mt-3 grid grid-cols-5 gap-2 text-center">
                  {[['draft', 'Draft'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['removed', 'Removed']].map(([k, l]) => (
                    <div key={k} className="rounded-xl bg-owner-50 p-3"><dd className="text-xl font-bold text-owner-900">{d.properties.byStatus[k]}</dd><dt className="text-xs text-owner-800">{l}</dt></div>
                  ))}
                </dl>
              </div>
              <div className="card p-5">
                <h2 className="font-semibold">Quick actions</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button to="/owner/availability" variant="outline" size="sm">Update availability</Button>
                  <Button to="/owner/inquiries" variant="outline" size="sm">View inquiries</Button>
                  <Button to="/owner/profile" variant="outline" size="sm">Edit WhatsApp number</Button>
                </div>
                <p className="mt-3 text-xs text-slate-500">Seekers contact you on WhatsApp. When you confirm a booking, reduce the available beds so your listing stays accurate.</p>
              </div>
            </div>
          </>
        )}
    </div>
  );
}
