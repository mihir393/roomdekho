import { useState } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { INQUIRY_STATUSES } from '@roomdekho/shared';
import { api } from '../../lib/api.js';
import { formatINR, formatDateDMY, timeAgo } from '../../lib/format.js';
import { Skeleton, ErrorState, EmptyState, Pagination, Alert, Badge } from '../../components/ui/index.jsx';
import { OwnerPageHeader } from '../../components/layout/OwnerLayout.jsx';
import { useToast } from '../../components/ui/Toast.jsx';

const LABEL = { new: 'New', contacted: 'Contacted', confirmed: 'Confirmed', closed: 'Closed' };

export default function Inquiries() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['owner-inquiries', status, page], queryFn: () => api('/owner/inquiries', { params: { status, page } }), placeholderData: keepPreviousData });
  const m = useMutation({
    mutationFn: ({ id, status: s }) => api(`/owner/inquiries/${id}`, { method: 'PATCH', body: { status: s } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['owner-inquiries'] }); qc.invalidateQueries({ queryKey: ['owner-overview'] }); toast('Status updated'); },
    onError: (e) => toast(e.message, 'error'),
  });
  return (
    <div>
      <OwnerPageHeader title="Inquiries" description="A record of seekers who tapped “Book via WhatsApp” on your listings."
        action={(
          <select className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by status">
            <option value="">All statuses</option>
            {INQUIRY_STATUSES.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
          </select>
        )} />
      <Alert tone="info" className="mb-4">An inquiry is logged each time a seeker opens WhatsApp from your listing. It is a record of interest, not a confirmed booking. Their message arrives in your WhatsApp. After you confirm, mark it here and update your available beds.</Alert>
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !q.data.items.length ? <EmptyState icon="💬" title="No inquiries yet" message="When seekers contact you through RoomDekho, they'll appear here." />
          : (
            <>
              <div className="card overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-4 py-3">Property</th><th className="px-4 py-3">Room</th><th className="px-4 py-3">Move-in</th><th className="px-4 py-3">Duration</th><th className="px-4 py-3">Estimate</th><th className="px-4 py-3">Received</th><th className="px-4 py-3">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {q.data.items.map((i) => (
                      <tr key={i._id}>
                        <td className="px-4 py-3 font-medium">{i.propertyId?.name || '—'}{i.seekerName && <span className="block text-xs font-normal text-slate-500">{i.seekerName}</span>}</td>
                        <td className="px-4 py-3">{i.roomTypeId?.title || '—'} {i.waitlist && <Badge color="violet">Waitlist</Badge>}</td>
                        <td className="px-4 py-3">{formatDateDMY(i.moveInDate)}</td>
                        <td className="px-4 py-3">{i.durationMonths} mo</td>
                        <td className="px-4 py-3 tabular-nums">{formatINR(i.estimatedTotal)}</td>
                        <td className="px-4 py-3 text-slate-500" title={new Date(i.createdAt).toLocaleString('en-IN')}>{timeAgo(i.createdAt)}</td>
                        <td className="px-4 py-3">
                          <select className="input w-36 py-1.5" value={i.status} onChange={(e) => m.mutate({ id: i._id, status: e.target.value })} aria-label={`Status for inquiry on ${formatDateDMY(i.createdAt)}`}>
                            {INQUIRY_STATUSES.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pages={q.data.pages} onChange={setPage} />
            </>
          )}
    </div>
  );
}
