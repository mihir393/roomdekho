import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { formatINR, imgSrc } from '../../lib/format.js';
import { Badge, Button, EmptyState, ErrorState, Skeleton, Modal, Alert } from '../../components/ui/index.jsx';
import { OwnerPageHeader, useOwnerApproved } from '../../components/layout/OwnerLayout.jsx';
import { useToast } from '../../components/ui/Toast.jsx';

export function StatusBadges({ p }) {
  if (!p) return null;
  const s = p.status;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {s === 'removed' && <Badge color="dark">Removed</Badge>}
      {s === 'draft' && <Badge>Draft</Badge>}
      {s === 'pending' && <Badge color="amber">Pending review</Badge>}
      {s === 'approved' && <Badge color="green">Approved</Badge>}
      {s === 'rejected' && <Badge color="red">Rejected</Badge>}
      {s !== 'removed' && (p.isPublished ? <Badge color="blue">Published</Badge> : <Badge>Unpublished</Badge>)}
    </span>
  );
}

function liveNote(p) {
  if (p.status === 'removed') return `Removed by admin${p.removedReason ? `: ${p.removedReason}` : ''}`;
  if (p.status === 'approved' && p.isPublished) return 'Live: visible to seekers';
  if (p.status === 'approved') return 'Approved. Publish to go live.';
  if (p.status === 'pending') return p.isPublished ? 'Goes live once approved' : 'Awaiting admin review';
  if (p.status === 'rejected') return `Rejected: ${p.rejectionReason || 'see details'}`;
  return 'Draft: finish and submit for review';
}

export default function Properties() {
  const approved = useOwnerApproved();
  const qc = useQueryClient();
  const toast = useToast();
  const [toDelete, setToDelete] = useState(null);
  const q = useQuery({ queryKey: ['owner-properties'], queryFn: () => api('/owner/properties') });
  const publish = useMutation({
    mutationFn: ({ id, isPublished }) => api(`/owner/properties/${id}/publish`, { method: 'PATCH', body: { isPublished } }),
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: ['owner-properties'] }); toast(v.isPublished ? 'Published' : 'Unpublished'); },
    onError: (e) => toast(e.message, 'error'),
  });
  const del = useMutation({
    mutationFn: (id) => api(`/owner/properties/${id}`, { method: 'DELETE' }),
    onSuccess: () => { setToDelete(null); qc.invalidateQueries({ queryKey: ['owner-properties'] }); toast('Property deleted'); },
    onError: (e) => toast(e.message, 'error'),
  });

  return (
    <div>
      <OwnerPageHeader title="Properties" description="Manage your listings, publish them and track their review status."
        action={approved ? <Button to="/owner/properties/new" variant="owner">+ Add property</Button> : <Button variant="owner" disabled>+ Add property</Button>} />
      {q.isLoading ? <div className="space-y-3">{[1, 2].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
          : !q.data.items.length ? (
            <EmptyState title="No properties yet" message={approved ? 'Add your first PG with photos and room types, then submit it for review.' : 'You can add properties once an admin approves your account.'}
              action={approved && <Button to="/owner/properties/new" variant="owner">Add your first property</Button>} />
          ) : (
            <ul className="space-y-3">
              {q.data.items.map((p) => (
                <li key={p._id} className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                  <img src={imgSrc(p.images?.[0]?.url)} alt="" className="h-28 w-full rounded-xl object-cover sm:h-20 sm:w-28" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{p.name}</p><StatusBadges p={p} /></div>
                    <p className="text-sm text-slate-600">{p.address.locality}, {p.address.city} · {p.minRent ? `From ${formatINR(p.minRent)}` : 'No rooms yet'} · {p.availableBeds}/{p.totalBeds} beds free</p>
                    <p className="mt-0.5 text-xs text-slate-500">{liveNote(p)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {p.status === 'approved' && p.isPublished && <Button size="sm" variant="ghost" to={`/pg/${p.slug}`}>View live</Button>}
                    <Button size="sm" variant="outline" to={`/owner/properties/${p._id}/edit`} disabled={p.status === 'removed'}>Edit</Button>
                    {p.status !== 'removed' && (
                      <Button size="sm" variant={p.isPublished ? 'outline' : 'owner'} disabled={!approved} loading={publish.isPending && publish.variables?.id === p._id}
                        onClick={() => publish.mutate({ id: p._id, isPublished: !p.isPublished })}>{p.isPublished ? 'Unpublish' : 'Publish'}</Button>
                    )}
                    <Button size="sm" variant="ghost" className="text-red-600" disabled={!approved} onClick={() => setToDelete(p)}>Delete</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
      <Modal open={Boolean(toDelete)} onClose={() => setToDelete(null)} title="Delete property?" size="sm"
        footer={<><Button variant="ghost" onClick={() => setToDelete(null)}>Cancel</Button><Button variant="danger" loading={del.isPending} onClick={() => del.mutate(toDelete._id)}>Delete permanently</Button></>}>
        <Alert tone="error">“{toDelete?.name}”, its room types and photos will be deleted. This cannot be undone.</Alert>
        <p className="mt-3 text-sm text-slate-600">Tip: to hide it temporarily, use Unpublish instead.</p>
      </Modal>
      <p className="mt-6 text-xs text-slate-500">A listing is visible to seekers only when it is approved by an admin and published by you. <Link to="/owner/availability" className="underline">Update availability</Link> any time.</p>
    </div>
  );
}
