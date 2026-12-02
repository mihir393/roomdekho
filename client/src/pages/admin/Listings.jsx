import { useState } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { timeAgo } from '../../lib/format.js';
import { Button, Skeleton, ErrorState, EmptyState, Pagination, Input, Select } from '../../components/ui/index.jsx';
import { AdminPageHeader } from '../../components/layout/AdminLayout.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ReasonModal, AdminTable, FilterBar, PropertyStatusBadge } from './common.jsx';
import { PreviewModal } from './Verification.jsx';

export default function Listings() {
  const [f, setF] = useState({ status: 'all', q: '', city: '', owner: '' });
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState(null);
  const [removing, setRemoving] = useState(null);
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['admin-properties', f, page], queryFn: () => api('/admin/properties', { params: { ...f, page } }), placeholderData: keepPreviousData });
  const remove = useMutation({
    mutationFn: ({ id, remove: r, reason }) => api(`/admin/properties/${id}/remove`, { method: 'PATCH', body: { remove: r, reason } }),
    onSuccess: (_d, v) => { setRemoving(null); qc.invalidateQueries({ queryKey: ['admin-properties'] }); qc.invalidateQueries({ queryKey: ['admin-property'] }); toast(v.remove ? 'Listing removed' : 'Listing restored'); },
    onError: (e) => toast(e.message, 'error'),
  });
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1); };
  return (
    <div>
      <AdminPageHeader title="All listings" description="Search every property on the platform. Removing a listing hides it from the public immediately." />
      <FilterBar>
        <Select label="Status" value={f.status} onChange={set('status')}>
          {['all', 'pending', 'approved', 'rejected', 'draft', 'removed'].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </Select>
        <Input label="Name or locality" value={f.q} onChange={set('q')} />
        <Input label="City" value={f.city} onChange={set('city')} />
        <Input label="Owner" placeholder="Name or email" value={f.owner} onChange={set('owner')} />
      </FilterBar>
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !q.data.items.length ? <EmptyState icon="🔎" title="No listings match" action={<Button variant="outline" onClick={() => setF({ status: 'all', q: '', city: '', owner: '' })}>Clear filters</Button>} />
          : (
            <>
              <p className="mb-2 text-sm text-slate-500">{q.data.total} listings</p>
              <AdminTable head={['Property', 'Owner', 'Status', 'Beds', 'Updated', '']}>
                {q.data.items.map((p) => (
                  <tr key={p._id}>
                    <td className="px-4 py-3"><p className="font-medium">{p.name}</p><p className="text-xs text-slate-500">{p.address.locality}, {p.address.city}</p></td>
                    <td className="px-4 py-3">{p.owner?.name}<span className="block text-xs text-slate-500">{p.owner?.email}</span></td>
                    <td className="px-4 py-3"><PropertyStatusBadge status={p.status} isPublished={p.isPublished} />{p.removedReason && <span className="block text-xs text-slate-500">{p.removedReason}</span>}</td>
                    <td className="px-4 py-3 tabular-nums">{p.availableBeds}/{p.totalBeds}</td>
                    <td className="px-4 py-3 text-slate-500">{timeAgo(p.updatedAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => setPreview(p._id)}>Preview</Button>
                        {p.isRemoved
                          ? <Button size="sm" variant="admin" onClick={() => remove.mutate({ id: p._id, remove: false })}>Restore</Button>
                          : <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setRemoving(p)}>Remove</Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </AdminTable>
              <Pagination page={page} pages={q.data.pages} onChange={setPage} />
            </>
          )}
      <PreviewModal id={preview} onClose={() => setPreview(null)} />
      <ReasonModal open={Boolean(removing)} title={`Remove “${removing?.name}”?`} confirmLabel="Remove listing" loading={remove.isPending}
        description="The listing will be hidden from the public. You can restore it later."
        onClose={() => setRemoving(null)} onConfirm={(reason) => remove.mutate({ id: removing._id, remove: true, reason })} />
    </div>
  );
}
