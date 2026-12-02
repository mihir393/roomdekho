import { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { Skeleton, ErrorState, EmptyState, Pagination, Select, Input, Badge } from '../../components/ui/index.jsx';
import { AdminPageHeader } from '../../components/layout/AdminLayout.jsx';
import { AdminTable, FilterBar } from './common.jsx';

function describe(a) {
  const m = a.meta || {};
  return [m.name, m.title, m.email, m.reason && `Reason: ${m.reason}`, m.note && `Note: ${m.note}`, m.from !== undefined && `Beds ${m.from} → ${m.to}`].filter(Boolean).join(' · ');
}

export default function Activity() {
  const [f, setF] = useState({ action: '', targetType: '', actorRole: '' });
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['admin-activity', f, page], queryFn: () => api('/admin/activity', { params: { ...f, page } }), placeholderData: keepPreviousData });
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1); };
  return (
    <div>
      <AdminPageHeader title="Activity log" description="Recent admin and owner actions." />
      <FilterBar>
        <Input label="Action starts with" placeholder="e.g. property. or owner.approved" value={f.action} onChange={set('action')} />
        <Select label="Target" value={f.targetType} onChange={set('targetType')}><option value="">Any</option><option>Property</option><option>User</option><option>RoomType</option><option>Report</option></Select>
        <Select label="Actor" value={f.actorRole} onChange={set('actorRole')}><option value="">Anyone</option><option value="admin">Admins</option><option value="owner">Owners</option></Select>
      </FilterBar>
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !q.data.items.length ? <EmptyState icon="📜" title="No activity yet" />
          : (
            <>
              <AdminTable head={['When', 'Actor', 'Action', 'Details']}>
                {q.data.items.map((a) => (
                  <tr key={a._id}>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">{new Date(a.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="px-4 py-3">{a.actor?.name || 'System'}{a.actor?.role && <Badge className="ml-1" color={a.actor.role === 'admin' ? 'violet' : 'blue'}>{a.actor.role}</Badge>}</td>
                    <td className="px-4 py-3 font-mono text-xs">{a.action}</td>
                    <td className="px-4 py-3 text-slate-600">{describe(a)}</td>
                  </tr>
                ))}
              </AdminTable>
              <Pagination page={page} pages={q.data.pages} onChange={setPage} />
            </>
          )}
    </div>
  );
}
