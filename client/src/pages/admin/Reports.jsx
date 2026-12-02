import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { REPORT_REASON_LABELS, REPORT_STATUSES } from '@roomdekho/shared';
import { api } from '../../lib/api.js';
import { timeAgo } from '../../lib/format.js';
import { Button, Skeleton, ErrorState, EmptyState, Pagination, Select, Badge, Modal, Textarea } from '../../components/ui/index.jsx';
import { AdminPageHeader } from '../../components/layout/AdminLayout.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { FilterBar } from './common.jsx';
import { PreviewModal } from './Verification.jsx';

const STATUS = { open: ['Open', 'amber'], reviewed: ['Reviewed', 'blue'], action_taken: ['Action taken', 'green'], dismissed: ['Dismissed', 'gray'] };

function Resolve({ report, onClose }) {
  const [status, setStatus] = useState(report.status === 'open' ? 'reviewed' : report.status);
  const [note, setNote] = useState(report.adminNote || '');
  const qc = useQueryClient();
  const toast = useToast();
  const m = useMutation({
    mutationFn: () => api(`/admin/reports/${report._id}`, { method: 'PATCH', body: { status, adminNote: note } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-reports'] }); qc.invalidateQueries({ queryKey: ['admin-stats'] }); toast('Report updated'); onClose(); },
    onError: (e) => toast(e.message, 'error'),
  });
  return (
    <Modal open onClose={onClose} title="Resolve report" size="sm" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="admin" loading={m.isPending} onClick={() => m.mutate()}>Save</Button></>}>
      <div className="space-y-3">
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          {REPORT_STATUSES.map((s) => <option key={s} value={s}>{STATUS[s][0]}</option>)}
        </Select>
        <Textarea label="Admin note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="What did you find or do?" />
        <p className="text-xs text-slate-500">To take the listing down, use Remove in All listings.</p>
      </div>
    </Modal>
  );
}

export default function Reports() {
  const [status, setStatus] = useState('open');
  const [page, setPage] = useState(1);
  const [resolving, setResolving] = useState(null);
  const [preview, setPreview] = useState(null);
  const q = useQuery({ queryKey: ['admin-reports', status, page], queryFn: () => api('/admin/reports', { params: { status, page } }), placeholderData: keepPreviousData });
  return (
    <div>
      <AdminPageHeader title="Reports" description="Listings flagged by visitors." action={<Button to="/admin/listings" variant="outline" size="sm">All listings</Button>} />
      <FilterBar>
        <Select label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="open">Open</option><option value="reviewed">Reviewed</option><option value="action_taken">Action taken</option><option value="dismissed">Dismissed</option><option value="all">All</option>
        </Select>
      </FilterBar>
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !q.data.items.length ? <EmptyState icon="🛡️" title="No reports here" />
          : (
            <>
              <ul className="space-y-3">
                {q.data.items.map((r) => (
                  <li key={r._id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">
                          {r.propertyId ? <button type="button" className="hover:underline" onClick={() => setPreview(r.propertyId._id)}>{r.propertyId.name}</button> : 'Deleted listing'}
                          {r.propertyId?.isRemoved && <Badge color="dark" className="ml-2">Removed</Badge>}
                        </p>
                        <p className="text-xs text-slate-500">{r.propertyId && `${r.propertyId.address.locality}, ${r.propertyId.address.city} · `}{r.reporterId?.email || r.reporterEmail || 'Anonymous'} · {timeAgo(r.createdAt)}
                          {r.propertyId && <> · <Link to={`/pg/${r.propertyId.slug}`} target="_blank" className="underline">public page</Link></>}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge color="red">{REPORT_REASON_LABELS[r.reason]}</Badge>
                        <Badge color={STATUS[r.status][1]}>{STATUS[r.status][0]}</Badge>
                        <Button size="sm" variant="outline" onClick={() => setResolving(r)}>Resolve</Button>
                      </div>
                    </div>
                    {r.details && <p className="mt-3 whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{r.details}</p>}
                    {r.adminNote && <p className="mt-2 text-xs text-slate-600"><span className="font-semibold">Admin note{r.resolvedBy ? ` (${r.resolvedBy.name})` : ''}:</span> {r.adminNote}</p>}
                  </li>
                ))}
              </ul>
              <Pagination page={page} pages={q.data.pages} onChange={setPage} />
            </>
          )}
      {resolving && <Resolve report={resolving} onClose={() => setResolving(null)} />}
      <PreviewModal id={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
