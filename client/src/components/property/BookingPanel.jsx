import { useEffect, useMemo, useState } from 'react';
import {
  calculateEstimate, durationsFor, buildWhatsAppMessage, buildWhatsAppLink, validateBookingSelection, ESTIMATE_NOTE, PLATFORM_NAME,
} from '@roomdekho/shared';
import { formatINR, isSharedCategory, todayISO } from '../../lib/format.js';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { Button, Select, Input, Field, cx } from '../ui/index.jsx';

export function EstimateBreakdown({ est, deposit, category }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4 text-sm">
      <dl className="space-y-1.5">
        <div className="flex justify-between gap-3">
          <dt className="text-slate-600">{formatINR(est.rentPerMonth)} × {est.durationMonths} {est.durationMonths === 1 ? 'month' : 'months'}{isSharedCategory(category) ? ' (per person)' : ''}</dt>
          <dd className="font-medium tabular-nums">{formatINR(est.rentTotal)}</dd>
        </div>
        {est.lines.map((l) => (
          <div key={l.label} className="flex justify-between gap-3"><dt className="text-slate-600">{l.label}</dt><dd className="font-medium tabular-nums">{formatINR(l.amount)}</dd></div>
        ))}
        <div className="flex justify-between gap-3">
          <dt className="text-slate-600">Security deposit <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-800">refundable</span></dt>
          <dd className="font-medium tabular-nums">{formatINR(deposit)}</dd>
        </div>
        <div className="mt-2 flex justify-between gap-3 border-t border-slate-200 pt-2 text-base">
          <dt className="font-semibold">Estimated total</dt>
          <dd className="font-bold tabular-nums">{formatINR(est.estimatedTotal)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-slate-500">{ESTIMATE_NOTE}</p>
    </div>
  );
}

function decodeContact(token) {
  try { return atob(token || ''); } catch { return ''; }
}

/**
 * Booking panel: pick room, move-in date and duration, see a live estimate, then hand off to WhatsApp.
 * The WhatsApp tab opens synchronously in the click handler (so popup blockers allow it) and the
 * inquiry is logged in the background; a failed log never blocks the redirect.
 */
export function BookingPanel({ property, rooms, roomId, onRoomChange, preview }) {
  const { user } = useAuth();
  const room = rooms.find((r) => r._id === roomId) || null;
  const [moveInDate, setMoveInDate] = useState(todayISO(7));
  const [duration, setDuration] = useState('');
  const [errors, setErrors] = useState({});
  const [sent, setSent] = useState(false);
  const options = useMemo(() => (room ? durationsFor(room.minDurationMonths) : []), [room]);

  useEffect(() => {
    if (room && (!duration || !options.includes(Number(duration)))) setDuration(String(options.includes(6) ? 6 : options[0]));
  }, [room, options]); // eslint-disable-line react-hooks/exhaustive-deps

  const est = room && duration ? calculateEstimate({
    rentPerMonth: room.rentPerMonth, durationMonths: Number(duration), securityDeposit: room.securityDeposit,
    additionalCharges: property.additionalCharges, category: room.category,
  }) : null;
  const full = room?.availableBeds === 0;

  const onBook = () => {
    const errs = validateBookingSelection({ roomType: room, moveInDate, durationMonths: Number(duration) });
    setErrors(errs);
    if (Object.keys(errs).length || preview) return;
    const message = buildWhatsAppMessage({
      platformName: PLATFORM_NAME, propertyName: property.name, locality: property.address.locality, city: property.address.city,
      roomTitle: room.title, category: room.category, rentPerMonth: room.rentPerMonth, moveInDate,
      durationMonths: Number(duration), estimatedTotal: est.estimatedTotal,
      propertyUrl: `${window.location.origin}/pg/${property.slug}`, waitlist: full,
    });
    window.open(buildWhatsAppLink(decodeContact(property.contactToken), message), '_blank', 'noopener');
    api('/inquiries', {
      method: 'POST',
      body: { propertyId: property._id, roomTypeId: room._id, moveInDate, durationMonths: Number(duration) },
    }).catch(() => { /* fire-and-forget */ });
    setSent(true);
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="text-2xl font-bold">
          {room ? formatINR(room.rentPerMonth) : formatINR(Math.min(...rooms.map((r) => r.rentPerMonth)))}
          <span className="text-base font-normal text-slate-600"> /month{room && isSharedCategory(room.category) ? ' per person' : ''}</span>
        </p>
        {!room && <p className="text-sm text-slate-500">Lowest rent. Choose a room type to see your estimate.</p>}
      </div>
      <Select label="Room type" value={roomId || ''} onChange={(e) => onRoomChange(e.target.value)} error={errors.roomType}>
        <option value="">Select a room type</option>
        {rooms.map((r) => (
          <option key={r._id} value={r._id}>{r.title} · {formatINR(r.rentPerMonth)}{r.availableBeds === 0 ? ' · Full' : ''}</option>
        ))}
      </Select>
      <div className="grid grid-cols-2 gap-3">
        <Input type="date" label="Move-in date" value={moveInDate} min={todayISO(0)} max={todayISO(183)} onChange={(e) => setMoveInDate(e.target.value)} error={errors.moveInDate} />
        <Select label="Duration" value={duration} onChange={(e) => setDuration(e.target.value)} disabled={!room} error={errors.durationMonths}>
          {!room && <option value="">—</option>}
          {options.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'month' : 'months'}</option>)}
        </Select>
      </div>
      {room && room.minDurationMonths > 1 && <p className="-mt-2 text-xs text-slate-500">Minimum stay for this room: {room.minDurationMonths} months.</p>}
      {est && <EstimateBreakdown est={est} deposit={room.securityDeposit} category={room.category} />}
      <Button variant="whatsapp" size="lg" className="w-full" onClick={onBook} disabled={preview}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-3.3-.8-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 .9-2.3c.3-.3.6-.3.7-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.6-.1 1.1z" /></svg>
        {full ? 'Ask about waitlist' : 'Book via WhatsApp'}
      </Button>
      {full && <p className="-mt-2 text-xs text-slate-600">This room is full. We'll send your request to the owner as a waitlist inquiry.</p>}
      <p className={cx('rounded-lg px-3 py-2 text-xs', sent ? 'bg-emerald-50 font-medium text-emerald-800' : 'text-slate-500')} role="status">
        {sent ? 'WhatsApp opened in a new tab. ' : ''}Your booking is confirmed only after the owner replies on WhatsApp.
        {sent && !user && ' Create an account to keep a history of your inquiries.'}
      </p>
      {preview && <p className="text-xs font-semibold text-admin-700">Preview mode: the WhatsApp button is disabled.</p>}
    </div>
  );
}

export { Field };
