import { useState } from 'react';
import { Modal, Textarea, Button, Badge } from '../../components/ui/index.jsx';

/** Asks for a reason (required) before a reject/remove action. */
export function ReasonModal({ open, title, confirmLabel = 'Confirm', onClose, onConfirm, loading, required = true, description }) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState(null);
  const submit = () => {
    if (required && reason.trim().length < 3) { setErr('Please give a reason (at least 3 characters).'); return; }
    onConfirm(reason.trim());
  };
  return (
    <Modal open={open} onClose={() => { setReason(''); setErr(null); onClose(); }} title={title} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" loading={loading} onClick={submit}>{confirmLabel}</Button></>}>
      {description && <p className="mb-3 text-sm text-slate-600">{description}</p>}
      <Textarea label={required ? 'Reason (shown to the owner)' : 'Note (optional)'} value={reason} onChange={(e) => { setReason(e.target.value); setErr(null); }} error={err} maxLength={500} />
    </Modal>
  );
}

export function AdminTable({ head, children, minWidth = 760 }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm" style={{ minWidth }}>
        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>{head.map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function PropertyStatusBadge({ status, isPublished }) {
  const map = { draft: ['Draft', 'gray'], pending: ['Pending', 'amber'], approved: ['Approved', 'green'], rejected: ['Rejected', 'red'], removed: ['Removed', 'dark'] };
  const [l, c] = map[status] || [status, 'gray'];
  return <span className="inline-flex gap-1"><Badge color={c}>{l}</Badge>{status !== 'removed' && (isPublished ? <Badge color="blue">Published</Badge> : <Badge>Unpublished</Badge>)}</span>;
}

export function FilterBar({ children }) {
  return <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">{children}</div>;
}
