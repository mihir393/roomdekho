import { useState } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { timeAgo } from '../../lib/format.js';
import { Button, Skeleton, ErrorState, EmptyState, Pagination, Badge, Input, Select } from '../../components/ui/index.jsx';
import { AdminPageHeader } from '../../components/layout/AdminLayout.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ReasonModal, AdminTable, FilterBar } from './common.jsx';

export default function Owners() {
  const [status, setStatus] = useState('pending');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [rejecting, setRejecting] = useState(null);
  const qc = useQueryClient();
  const toast = useToast();
  const query = useQuery({ queryKey: ['admin-owners', status, q, page], queryFn: () => api('/admin/owners', { params: { status, q, page } }), placeholderData: keepPreviousData });
  const verify = useMutation({
    mutationFn: ({ id, decision, reason }) => api(`/admin/owners/${id}/verify`, { method: 'PATCH', body: { decision, reason } }),
    onSuccess: (_d, v) => { setRejecting(null); qc.invalidateQueries({ queryKey: ['admin-owners'] }); qc.invalidateQueries({ queryKey: ['admin-stats'] }); toast(v.decision === 'approve' ? 'Owner approved' : 'Owner rejected'); },
    onError: (e) => toast(e.message, 'error'),
  });
  return (
    <div>
      <AdminPageHeader title="Owner approvals" description="Verify new PG owners before they can list properties." />
      <FilterBar>
        <Select label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All</option>
        </Select>
        <Input label="Search" placeholder="Name, email or phone" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </FilterBar>
      {query.isLoading ? <Skeleton className="h-64" /> : query.isError ? <ErrorState error={query.error} onRetry={query.refetch} />
        : !query.data.items.length ? <EmptyState icon="✅" title={status === 'pending' ? 'No owners waiting for approval' : 'No owners found'} />
          : (
            <>
              <AdminTable head={['Owner', 'Contact', 'WhatsApp', 'Registered', 'Properties', 'Status', '']}>
                {query.data.items.map((o) => (
                  <tr key={o._id}>
                    <td className="px-4 py-3 font-medium">{o.user?.name}{o.user?.status === 'suspended' && <Badge color="red" className="ml-1">Suspended</Badge>}</td>
                    <td className="px-4 py-3">{o.user?.email}<span className="block text-xs text-slate-500">{o.user?.phone}</span></td>
                    <td className="px-4 py-3 tabular-nums">{o.whatsappNumber}</td>
                    <td className="px-4 py-3 text-slate-500">{timeAgo(o.createdAt)}</td>
                    <td className="px-4 py-3">{o.propertyCount}</td>
                    <td className="px-4 py-3">
                      <Badge color={{ pending: 'amber', approved: 'green', rejected: 'red' }[o.verificationStatus]}>{o.verificationStatus}</Badge>
                      {o.rejectionReason && <span className="block text-xs text-slate-500">{o.rejectionReason}</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        {o.verificationStatus !== 'approved' && <Button size="sm" variant="admin" loading={verify.isPending && verify.variables?.id === o.userId && verify.variables?.decision === 'approve'} onClick={() => verify.mutate({ id: o.userId, decision: 'approve' })}>Approve</Button>}
                        {o.verificationStatus !== 'rejected' && <Button size="sm" variant="outline" onClick={() => setRejecting(o)}>Reject</Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </AdminTable>
              <Pagination page={page} pages={query.data.pages} onChange={setPage} />
            </>
          )}
      <ReasonModal open={Boolean(rejecting)} title={`Reject ${rejecting?.user?.name}?`} confirmLabel="Reject owner" loading={verify.isPending}
        onClose={() => setRejecting(null)} onConfirm={(reason) => verify.mutate({ id: rejecting.userId, decision: 'reject', reason })} />
    </div>
  );
}
