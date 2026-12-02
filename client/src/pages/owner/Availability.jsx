import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../lib/api.js';
import { formatINR, ROOM_CATEGORY_LABELS } from '../../lib/format.js';
import { Skeleton, ErrorState, EmptyState, Button, Badge } from '../../components/ui/index.jsx';
import { OwnerPageHeader } from '../../components/layout/OwnerLayout.jsx';
import { useToast } from '../../components/ui/Toast.jsx';

function RoomRow({ room, propertyId }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState(room.availableBeds);
  const m = useMutation({
    mutationFn: (availableBeds) => api(`/owner/rooms/${room._id}/availability`, { method: 'PATCH', body: { availableBeds } }),
    onSuccess: (d) => { setValue(d.room.availableBeds); qc.invalidateQueries({ queryKey: ['owner-property', propertyId] }); qc.invalidateQueries({ queryKey: ['owner-properties'] }); },
    onError: (e) => { setValue(room.availableBeds); toast(e.message, 'error'); },
  });
  const set = (v) => { const n = Math.max(0, Math.min(room.totalBeds, v)); setValue(n); m.mutate(n); };
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-medium">{room.title} {!room.isActive && <Badge>Hidden</Badge>}</p>
        <p className="text-xs text-slate-500">{ROOM_CATEGORY_LABELS[room.category]} · {formatINR(room.rentPerMonth)}/mo</p>
      </div>
      <div className="flex items-center gap-3">
        {value === 0 && <Badge color="red">Full</Badge>}
        <div className="flex items-center rounded-full border border-slate-300" role="group" aria-label={`Available beds for ${room.title}`}>
          <button type="button" className="h-9 w-9 rounded-l-full text-lg font-bold hover:bg-slate-100 disabled:opacity-40" onClick={() => set(value - 1)} disabled={value <= 0 || m.isPending} aria-label="One fewer bed">−</button>
          <span className="w-16 text-center text-sm font-semibold tabular-nums" aria-live="polite">{value} / {room.totalBeds}</span>
          <button type="button" className="h-9 w-9 rounded-r-full text-lg font-bold hover:bg-slate-100 disabled:opacity-40" onClick={() => set(value + 1)} disabled={value >= room.totalBeds || m.isPending} aria-label="One more bed">+</button>
        </div>
      </div>
    </li>
  );
}

function PropertyBlock({ id }) {
  const q = useQuery({ queryKey: ['owner-property', id], queryFn: () => api(`/owner/properties/${id}`) });
  if (q.isLoading) return <Skeleton className="h-32" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const p = q.data.property;
  return (
    <section className="card p-5">
      <h2 className="font-semibold">{p.name}</h2>
      <p className="text-xs text-slate-500">{p.address.locality}, {p.address.city}</p>
      {p.rooms.length ? <ul className="mt-2 divide-y divide-slate-100">{p.rooms.map((r) => <RoomRow key={r._id} room={r} propertyId={id} />)}</ul>
        : <p className="mt-3 text-sm text-slate-500">No room types yet. <Button to={`/owner/properties/${id}/edit`} size="sm" variant="ghost">Add rooms</Button></p>}
    </section>
  );
}

export default function Availability() {
  const q = useQuery({ queryKey: ['owner-properties'], queryFn: () => api('/owner/properties') });
  return (
    <div>
      <OwnerPageHeader title="Availability" description="Update free beds after you confirm a booking on WhatsApp. Changes show on your public listing immediately." />
      {q.isLoading ? <Skeleton className="h-40" /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} />
        : !q.data.items.length ? <EmptyState title="No properties yet" message="Add a property to manage its availability." />
          : <div className="space-y-4">{q.data.items.filter((p) => p.status !== 'removed').map((p) => <PropertyBlock key={p._id} id={p._id} />)}</div>}
    </div>
  );
}
