import { useState } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { timeAgo, imgSrc, formatINR } from '../../lib/format.js';
import { Button, Skeleton, ErrorState, EmptyState, Pagination, Modal, Alert, Badge } from '../../components/ui/index.jsx';
import { AdminPageHeader } from '../../components/layout/AdminLayout.jsx';
import { ListingView } from '../../components/property/ListingView.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ReasonModal } from './common.jsx';

/** Full public preview of a listing, with moderation actions. Shared by the queue and All listings. */
export function PreviewModal({ id, onClose, actions }) {
  const q = useQuery({ queryKey: ['admin-property', id], queryFn: () => api(`/admin/properties/${id}`), enabled: Boolean(id) });
  const d = q.data;
  return (
    <Modal open={Boolean(id)} onClose={onClose} title="Listing preview (as the public will see it)" size="xl" footer={d && actions?.(d)}>
      {q.isLoading ? <Skeleton className="h-96" /> : q.isError ? <ErrorState error={q.error} /> : d && (
        <div>
          <div className="mb-5 grid gap-3 rounded-xl bg-slate-100 p-4 text-sm sm:grid-cols-3">
            <div><p className="text-xs text-slate-500">Owner</p><p className="font-semibold">{d.property.owner?.name}</p><p className="text-xs">{d.property.owner?.email} · {d.property.owner?.whatsappNumber}</p></div>
            <div><p className="text-xs text-slate-500">Owner status</p><p><Badge color={d.property.owner?.verificationStatus === 'approved' ? 'green' : 'amber'}>{d.property.owner?.verificationStatus}</Badge> <Badge color={d.property.owner?.status === 'active' ? 'gray' : 'red'}>{d.property.owner?.status}</Badge></p></div>
            <div><p className="text-xs text-slate-500">Listing</p><p>{d.property.status} · {d.property.isPublished ? 'published' : 'unpublished'}{d.openReports ? ` · ${d.openReports} open reports` : ''}</p></div>
          </div>
          {d.property.rejectionReason && <Alert tone="error" className="mb-4">Previously rejected: {d.property.rejectionReason}</Alert>}
          {d.property.removedReason && <Alert tone="error" className="mb-4">Removed: {d.property.removedReason}</Alert>}
          <ListingView preview property={{ ...d.property, owner: { name: d.property.owner?.name, verified: d.property.owner?.verificationStatus === 'approved' } }} rooms={d.rooms.filter((r) => r.isActive)} />
          {d.rooms.some((r) => !r.isActive) && <p className="mt-4 text-xs text-slate-500">{d.rooms.filter((r) => !r.isActive).length} hidden room type(s) not shown.</p>}
        </div>
      )}
    </Modal>
  );
}

export default function Verification() {
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['admin-properties', 'pending', page], queryFn: () => api('/admin/properties', { params: { status: 'pending', page } }), placeholderData: keepPreviousData });
  const verify = useMutation({
    mutationFn: ({ id, decision, reason }) => api(`/admin/properties/${id}/verify`, { method: 'PATCH', body: { decision, reason } }),
    onSuccess: (_d, v) => {
      setRejecting(null); setPreview(null);
      qc.invalidateQueries({ queryKey: ['admin-properties'] }); qc.invalidateQueries({ queryKey: ['admin-stats'] });
      toast(v.decision === 'approve' ? 'Property approved' : 'Property rejected');
    },
    onError: (e) => toast(e.message, 'error'),
  });
  return (
    <div>
      <AdminPageHeader title="Property verification" description="New listings and listings with material edits wait here for review. Oldest first." />
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !q.data.items.length ? <EmptyState icon="✅" title="Nothing to review" message="All submitted listings have been reviewed." />
          : (
            <>
              <ul className="space-y-3">
                {q.data.items.map((p) => (
                  <li key={p._id} className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
                    <img src={imgSrc(p.images?.[0]?.url)} alt="" className="h-28 w-full rounded-lg object-cover sm:h-20 sm:w-28" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-sm text-slate-600">{p.address.locality}, {p.address.city} · {p.images.length} photos · {p.minRent ? `from ${formatINR(p.minRent)}` : 'no rooms'}</p>
                      <p className="text-xs text-slate-500">By {p.owner?.name} · submitted {timeAgo(p.submittedAt || p.updatedAt)}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => setPreview(p._id)}>Preview</Button>
                      <Button size="sm" variant="admin" onClick={() => verify.mutate({ id: p._id, decision: 'approve' })} loading={verify.isPending && verify.variables?.id === p._id}>Approve</Button>
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setRejecting(p)}>Reject</Button>
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination page={page} pages={q.data.pages} onChange={setPage} />
            </>
          )}
      <PreviewModal id={preview} onClose={() => setPreview(null)} actions={(d) => (
        <>
          <Button variant="ghost" className="text-red-600" onClick={() => setRejecting(d.property)}>Reject</Button>
          <Button variant="admin" onClick={() => verify.mutate({ id: d.property._id, decision: 'approve' })} loading={verify.isPending}>Approve listing</Button>
        </>
      )} />
      <ReasonModal open={Boolean(rejecting)} title={`Reject “${rejecting?.name}”?`} confirmLabel="Reject listing" loading={verify.isPending}
        onClose={() => setRejecting(null)} onConfirm={(reason) => verify.mutate({ id: rejecting._id, decision: 'reject', reason })} />
    </div>
  );
}
