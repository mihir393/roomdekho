/**
 * Map adapter. Pages import MapView and PinPicker from here and never from a provider.
 * To switch to Google Maps, add a google.jsx exporting the same two components
 * (same props) and select it below, e.g. via import.meta.env.VITE_MAP_PROVIDER.
 */
import { lazy, Suspense } from 'react';
import { Skeleton } from '../ui/index.jsx';

const provider = import.meta.env.VITE_MAP_PROVIDER || 'leaflet';

const impl = {
  leaflet: {
    MapView: lazy(() => import('./leaflet.jsx').then((m) => ({ default: m.LeafletMapView }))),
    PinPicker: lazy(() => import('./leaflet.jsx').then((m) => ({ default: m.LeafletPinPicker }))),
  },
}[provider];

export function MapView(props) {
  return <Suspense fallback={<Skeleton className={props.className || 'h-72'} />}><impl.MapView {...props} /></Suspense>;
}

export function PinPicker(props) {
  return <Suspense fallback={<Skeleton className={props.className || 'h-80'} />}><impl.PinPicker {...props} /></Suspense>;
}
