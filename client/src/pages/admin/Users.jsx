import { useState } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { timeAgo } from '../../lib/format.js';
import { applyServerErrors, zPassword, zEmail } from '../../lib/forms.js';
import { Button, Skeleton, ErrorState, EmptyState, Pagination, Input, Select, Badge, Modal, Alert } from '../../components/ui/index.jsx';
import { AdminPageHeader } from '../../components/layout/AdminLayout.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ReasonModal, AdminTable, FilterBar } from './common.jsx';

const adminSchema = z.object({ name: z.string().trim().min(2, 'Enter a name'), email: zEmail, password: zPassword });

function NewAdmin({ open, onClose }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [error, setError] = useState(null);
  const { register, handleSubmit, reset, setError: setFieldError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(adminSchema) });
  const onSubmit = async (v) => {
    setError(null);
    try { await api('/admin/admins', { method: 'POST', body: v }); toast('Admin created'); reset(); qc.invalidateQueries({ queryKey: ['admin-users'] }); onClose(); } catch (e) { setError(applyServerErrors(e, setFieldError)); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Create an admin" size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="admin" loading={isSubmitting} onClick={handleSubmit(onSubmit)}>Create admin</Button></>}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <Input label="Name" {...register('name')} error={errors.name?.message} />
        <Input label="Email" type="email" {...register('email')} error={errors.email?.message} />
        <Input label="Temporary password" type="password" autoComplete="new-password" {...register('password')} error={errors.password?.message} hint="Share it securely; they should change it after logging in." />
      </form>
    </Modal>
  );
}

export default function Users() {
  const { user: me } = useAuth();
  const [f, setF] = useState({ q: '', role: '', status: '' });
  const [page, setPage] = useState(1);
  const [suspending, setSuspending] = useState(null);
  const [creating, setCreating] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['admin-users', f, page], queryFn: () => api('/admin/users', { params: { ...f, page } }), placeholderData: keepPreviousData });
  const status = useMutation({
    mutationFn: ({ id, status: s, reason }) => api(`/admin/users/${id}/status`, { method: 'PATCH', body: { status: s, reason } }),
    onSuccess: (_d, v) => { setSuspending(null); qc.invalidateQueries({ queryKey: ['admin-users'] }); toast(v.status === 'suspended' ? 'User suspended' : 'User reactivated'); },
    onError: (e) => toast(e.message, 'error'),
  });
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1); };
  return (
    <div>
      <AdminPageHeader title="Users & owners" description="Suspended users cannot log in and their listings are hidden." action={<Button variant="admin" onClick={() => setCreating(true)}>+ New admin</Button>} />
      <FilterBar>
        <Input label="Search" placeholder="Name, email or phone" value={f.q} onChange={set('q')} />
        <Select label="Role" value={f.role} onChange={set('role')}><option value="">All roles</option><option value="seeker">Seekers</option><option value="owner">Owners</option><option value="admin">Admins</option></Select>
        <Select label="Status" value={f.status} onChange={set('status')}><option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option></Select>
      </FilterBar>
      {q.isLoading ? <Skeleton className="h-64" /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !q.data.items.length ? <EmptyState icon="👤" title="No users match" />
          : (
            <>
              <AdminTable head={['Name', 'Email', 'Role', 'Status', 'Joined', 'Last login', '']}>
                {q.data.items.map((u) => (
                  <tr key={u._id}>
                    <td className="px-4 py-3 font-medium">{u.name}</td>
                    <td className="px-4 py-3">{u.email}<span className="block text-xs text-slate-500">{u.phone}</span></td>
                    <td className="px-4 py-3"><Badge color={{ admin: 'violet', owner: 'blue', seeker: 'gray' }[u.role]}>{u.role}</Badge>{u.ownerVerification && <span className="block text-xs text-slate-500">{u.ownerVerification}</span>}</td>
                    <td className="px-4 py-3"><Badge color={u.status === 'active' ? 'green' : 'red'}>{u.status}</Badge></td>
                    <td className="px-4 py-3 text-slate-500">{timeAgo(u.createdAt)}</td>
                    <td className="px-4 py-3 text-slate-500">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : '—'}</td>
                    <td className="px-4 py-3 text-right">
                      {u._id !== me._id && (u.status === 'active'
                        ? <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setSuspending(u)}>Suspend</Button>
                        : <Button size="sm" variant="admin" onClick={() => status.mutate({ id: u._id, status: 'active' })}>Reactivate</Button>)}
                    </td>
                  </tr>
                ))}
              </AdminTable>
              <Pagination page={page} pages={q.data.pages} onChange={setPage} />
            </>
          )}
      <ReasonModal open={Boolean(suspending)} title={`Suspend ${suspending?.name}?`} confirmLabel="Suspend" loading={status.isPending} required={false}
        description="They will be signed out everywhere and cannot log in. An owner's listings are hidden while suspended."
        onClose={() => setSuspending(null)} onConfirm={(reason) => status.mutate({ id: suspending._id, status: 'suspended', reason })} />
      <NewAdmin open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
