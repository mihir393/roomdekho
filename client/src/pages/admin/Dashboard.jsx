import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { StatCard, Skeleton, ErrorState } from '../../components/ui/index.jsx';
import { AdminPageHeader } from '../../components/layout/AdminLayout.jsx';
import { DailyBars } from './BarChart.jsx';

export default function Dashboard() {
  const q = useQuery({ queryKey: ['admin-stats'], queryFn: () => api('/admin/stats'), refetchInterval: 60000 });
  const d = q.data;
  return (
    <div>
      <AdminPageHeader title="Dashboard" description="Platform health at a glance." />
      {q.isLoading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>
        : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Seekers" value={d.seekers} />
              <StatCard label="Owners" value={d.owners.total} sub={`${d.owners.approved} approved · ${d.owners.pending} pending · ${d.owners.rejected} rejected`} />
              <StatCard label="Properties" value={d.properties.approved + d.properties.pending + d.properties.rejected + d.properties.draft} sub={`${d.properties.approved} approved · ${d.properties.pending} pending · ${d.properties.draft} draft · ${d.properties.removed} removed`} />
              <StatCard label="Available beds" value={d.beds.available} sub={`of ${d.beds.total} total beds`} />
              <StatCard label="Published vs unpublished" value={`${d.properties.published} / ${d.properties.unpublished}`} />
              <Link to="/admin/owners" className="block rounded-2xl focus-visible:ring-2"><StatCard label="Pending approvals" value={d.pendingApprovals} sub={`${d.owners.pending} owners · ${d.properties.pending} properties →`} /></Link>
              <Link to="/admin/reports" className="block rounded-2xl"><StatCard label="Open reports" value={d.openReports} sub="Review now →" /></Link>
              <StatCard label="Inquiries" value={d.inquiries.last7} sub={`last 7 days · ${d.inquiries.last30} in 30 days`} />
            </div>
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <DailyBars title="New listings" data={d.series} field="listings" color="#4f46e5" />
              <DailyBars title="Inquiries" data={d.series} field="inquiries" color="#178b77" />
            </div>
          </>
        )}
    </div>
  );
}
