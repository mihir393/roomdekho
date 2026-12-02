import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';

export function useFavouriteIds() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['favourites'],
    queryFn: () => api('/me/favorites'),
    enabled: user?.role === 'seeker',
    staleTime: 60000,
  });
}

export function FavouriteButton({ propertyId, size = 'sm' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data } = useFavouriteIds();
  const saved = data?.ids?.includes(propertyId);
  const m = useMutation({
    mutationFn: () => api(`/me/favorites/${propertyId}`, { method: saved ? 'DELETE' : 'POST' }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['favourites'] }),
  });
  if (user && user.role !== 'seeker') return null;
  const onClick = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!user) { navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`); return; }
    m.mutate();
  };
  return (
    <button type="button" onClick={onClick} aria-pressed={Boolean(saved)} aria-label={saved ? 'Remove from saved' : 'Save this PG'}
      className={`grid place-items-center rounded-full bg-white/90 shadow-card transition hover:scale-105 ${size === 'lg' ? 'h-11 w-11' : 'h-9 w-9'}`}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill={saved ? '#ef3e55' : 'none'} stroke={saved ? '#ef3e55' : '#334155'} strokeWidth="2" aria-hidden="true">
        <path d="M12 21s-7.5-4.6-9.5-9.3C1.1 8.4 3.2 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.8 0 5.9 3.9 4.5 7.2C19.5 16.4 12 21 12 21z" />
      </svg>
    </button>
  );
}
