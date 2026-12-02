import { useState } from 'react';
import { AMENITY_LABELS, GENDER_LABELS, formatINR } from '../../lib/format.js';
import { Gallery } from './Gallery.jsx';
import { RoomCard } from './RoomCard.jsx';
import { BookingPanel } from './BookingPanel.jsx';
import { ReportDialog } from './ReportDialog.jsx';
import { FavouriteButton } from './FavouriteButton.jsx';
import { MapView } from '../map/index.jsx';
import { Badge, Button } from '../ui/index.jsx';

const AMENITY_ICONS = { wifi: '📶', ac: '❄️', food: '🍽️', washing_machine: '🧺', parking: '🅿️', attached_bathroom: '🚿', power_backup: '🔋', housekeeping: '🧹', cctv: '📹', gym: '🏋️' };

/**
 * The public listing page body. Also used by the admin verification queue (preview mode)
 * so admins see exactly what the public will see.
 */
export function ListingView({ property, rooms, preview = false }) {
  const [roomId, setRoomId] = useState(rooms.find((r) => r.availableBeds > 0)?._id || rooms[0]?._id || '');
  const [reportOpen, setReportOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const loc = property.location?.coordinates ? { lat: property.location.coordinates[1], lng: property.location.coordinates[0] } : property.location;
  const selectRoom = (id) => { setRoomId(id); };

  const panel = rooms.length ? (
    <BookingPanel property={property} rooms={rooms} roomId={roomId} onRoomChange={setRoomId} preview={preview} />
  ) : <p className="text-sm text-slate-600">No rooms are listed right now.</p>;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{property.name}</h1>
          <p className="mt-1 text-slate-600">{property.address.locality}, {property.address.city}, {property.address.state}</p>
        </div>
        <div className="flex items-center gap-2">
          {!preview && <FavouriteButton propertyId={property._id} size="lg" />}
        </div>
      </div>
      <Gallery images={property.images} title={property.name} />

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-10">
          <section className="flex flex-wrap items-center gap-3 border-b border-slate-200 pb-6">
            <Badge color={property.genderPreference === 'girls' ? 'brand' : property.genderPreference === 'boys' ? 'blue' : 'violet'}>{GENDER_LABELS[property.genderPreference]}</Badge>
            <span className="text-sm text-slate-600">Managed by <span className="font-semibold text-slate-900">{property.owner?.name}</span></span>
            {property.owner?.verified && (
              <Badge color="green">
                <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M10 1l2.4 2.1 3.1-.3.7 3.1 2.7 1.6-1.3 2.9 1.3 2.9-2.7 1.6-.7 3.1-3.1-.3L10 19l-2.4-2.1-3.1.3-.7-3.1L1.1 12.5l1.3-2.9L1.1 6.7l2.7-1.6.7-3.1 3.1.3zM8.6 13.2l5.3-5.3-1.2-1.2-4.1 4.1-2-2-1.2 1.2z" /></svg>
                Verified owner
              </Badge>
            )}
          </section>

          {property.description && (
            <section>
              <h2 className="mb-2 text-xl font-semibold">About this PG</h2>
              <p className="whitespace-pre-line leading-relaxed text-slate-700">{property.description}</p>
            </section>
          )}

          <section aria-labelledby="rooms-h">
            <h2 id="rooms-h" className="mb-4 text-xl font-semibold">Room types</h2>
            <div className="space-y-4">
              {rooms.map((r) => <RoomCard key={r._id} room={r} title={property.name} selected={r._id === roomId} onSelect={(id) => { selectRoom(id); if (window.innerWidth < 1024) setSheet(true); }} />)}
            </div>
          </section>

          {property.amenities?.length > 0 && (
            <section>
              <h2 className="mb-4 text-xl font-semibold">Amenities</h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {property.amenities.map((a) => <li key={a} className="flex items-center gap-2 text-slate-700"><span aria-hidden="true">{AMENITY_ICONS[a]}</span>{AMENITY_LABELS[a]}</li>)}
              </ul>
            </section>
          )}

          <section className="grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="mb-3 text-xl font-semibold">House rules</h2>
              {property.houseRules?.length ? (
                <ul className="list-disc space-y-1.5 pl-5 text-slate-700">{property.houseRules.map((r) => <li key={r}>{r}</li>)}</ul>
              ) : <p className="text-slate-500">No specific rules listed.</p>}
            </div>
            <div>
              <h2 className="mb-3 text-xl font-semibold">Additional charges</h2>
              {property.additionalCharges?.length ? (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {property.additionalCharges.map((c) => (
                    <li key={c.label} className="flex justify-between px-4 py-2.5 text-sm">
                      <span>{c.label} <span className="text-slate-500">({c.frequency === 'monthly' ? 'monthly' : 'one-time'})</span></span>
                      <span className="font-semibold">{formatINR(c.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-slate-500">No additional charges.</p>}
              <p className="mt-2 text-xs text-slate-500">Security deposits are listed per room type and are refundable.</p>
            </div>
          </section>

          <section>
            <h2 className="mb-2 text-xl font-semibold">Location</h2>
            <p className="mb-3 text-slate-700">{property.address.line1}, {property.address.locality}, {property.address.city}, {property.address.state} {property.address.pincode}</p>
            {loc && <MapView single markers={[{ id: property._id, lat: loc.lat, lng: loc.lng, label: property.name }]} zoom={15} className="h-72" />}
          </section>

          {!preview && (
            <button type="button" onClick={() => setReportOpen(true)} className="text-sm font-semibold text-slate-600 underline hover:text-slate-900">
              Report this listing
            </button>
          )}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-2xl border border-slate-200 p-6 shadow-card">{panel}</div>
        </aside>
      </div>

      {/* Mobile: sticky bar that opens a bottom sheet */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm"><span className="font-bold">From {formatINR(Math.min(...rooms.map((r) => r.rentPerMonth), Infinity) || 0)}</span>/month</p>
          <Button variant="whatsapp" onClick={() => setSheet(true)} disabled={!rooms.length}>Check & book</Button>
        </div>
      </div>
      <div className="h-20 lg:hidden" />
      {sheet && (
        <div className="fixed inset-0 z-[900] flex items-end bg-black/40 lg:hidden" onMouseDown={(e) => e.target === e.currentTarget && setSheet(false)}>
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5" role="dialog" aria-modal="true" aria-label="Book a room">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Book a room</h2>
              <button type="button" onClick={() => setSheet(false)} className="rounded-full px-2 py-1 text-sm text-slate-600 hover:bg-slate-100" aria-label="Close">✕</button>
            </div>
            {panel}
          </div>
        </div>
      )}
      <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} propertyId={property._id} />
    </div>
  );
}
