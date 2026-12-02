import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents, Circle } from 'react-leaflet';
import { Link } from 'react-router-dom';
import { formatINR } from '@roomdekho/shared';

const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const priceIcon = (label, active) => L.divIcon({
  className: '',
  html: `<div style="transform:translate(-50%,-100%);white-space:nowrap" class="rounded-full border ${active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-900'} px-2.5 py-1 text-xs font-bold shadow-card">${label}</div>`,
  iconSize: [0, 0],
});

const pinIcon = L.divIcon({
  className: '',
  html: '<svg width="34" height="44" viewBox="0 0 34 44" style="transform:translate(-50%,-100%)"><path d="M17 0C7.6 0 0 7.4 0 16.6 0 29 17 44 17 44s17-15 17-27.4C34 7.4 26.4 0 17 0z" fill="#ef3e55"/><circle cx="17" cy="16.5" r="6.5" fill="#fff"/></svg>',
  iconSize: [0, 0],
});

function FitBounds({ points, center }) {
  const map = useMap();
  useEffect(() => {
    if (points.length > 1) map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 15 });
    else if (points.length === 1) map.setView([points[0].lat, points[0].lng], 14);
    else if (center) map.setView([center.lat, center.lng], 12);
  }, [map, JSON.stringify(points.map((p) => [p.lat, p.lng])), center?.lat, center?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Read-only map with price markers (search) or a single pin (details). */
export function LeafletMapView({ markers = [], center, zoom = 13, className = 'h-72', activeId, onHover, single, radiusKm }) {
  const points = useMemo(() => markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng)), [markers]);
  const start = center || points[0] || { lat: 22.5, lng: 79 };
  return (
    <div className={`overflow-hidden rounded-2xl border border-slate-200 ${className}`}>
      <MapContainer center={[start.lat, start.lng]} zoom={points.length || center ? zoom : 4} scrollWheelZoom={!single} className="h-full w-full" attributionControl>
        <TileLayer url={TILE_URL} attribution={ATTRIBUTION} />
        <FitBounds points={points} center={center} />
        {center && radiusKm && <Circle center={[center.lat, center.lng]} radius={radiusKm * 1000} pathOptions={{ color: '#ef3e55', weight: 1, fillOpacity: 0.05 }} />}
        {points.map((m) => (
          <Marker
            key={m.id}
            position={[m.lat, m.lng]}
            icon={single ? pinIcon : priceIcon(m.price ? formatINR(m.price) : m.label, activeId === m.id)}
            eventHandlers={onHover ? { mouseover: () => onHover(m.id), mouseout: () => onHover(null) } : undefined}
            keyboard
            alt={m.label}
          >
            {!single && (
              <Popup>
                <div className="min-w-[160px]">
                  <p className="font-semibold">{m.label}</p>
                  {m.sub && <p className="text-xs text-slate-500">{m.sub}</p>}
                  {m.href && <Link to={m.href} className="mt-1 inline-block text-sm font-semibold text-brand-600">View details →</Link>}
                </div>
              </Popup>
            )}
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}

function ClickToMove({ onChange }) {
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

function Recenter({ value }) {
  const map = useMap();
  useEffect(() => { if (value) map.setView([value.lat, value.lng], Math.max(map.getZoom(), 15)); }, [value?.lat, value?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Owner pin adjustment: drag the pin or click the map. */
export function LeafletPinPicker({ value, onChange, className = 'h-80' }) {
  const start = value || { lat: 22.5, lng: 79 };
  return (
    <div className={`overflow-hidden rounded-2xl border border-slate-200 ${className}`}>
      <MapContainer center={[start.lat, start.lng]} zoom={value ? 15 : 4} className="h-full w-full">
        <TileLayer url={TILE_URL} attribution={ATTRIBUTION} />
        <ClickToMove onChange={onChange} />
        <Recenter value={value} />
        {value && (
          <Marker
            position={[value.lat, value.lng]}
            icon={pinIcon}
            draggable
            eventHandlers={{ dragend: (e) => { const p = e.target.getLatLng(); onChange({ lat: p.lat, lng: p.lng }); } }}
          />
        )}
      </MapContainer>
    </div>
  );
}
