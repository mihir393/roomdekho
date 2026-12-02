import { Link } from 'react-router-dom';

export function Logo({ to = '/', tone = 'brand', suffix }) {
  const color = { brand: 'bg-brand-500', owner: 'bg-owner-600', admin: 'bg-admin-500' }[tone];
  return (
    <Link to={to} className="flex items-center gap-2 font-extrabold tracking-tight" aria-label="RoomDekho home">
      <span className={`grid h-8 w-8 place-items-center rounded-lg ${color}`}>
        <svg viewBox="0 0 64 64" className="h-5 w-5" aria-hidden="true"><path d="M14 33 32 17l18 16v15a3 3 0 0 1-3 3H37V39H27v12H17a3 3 0 0 1-3-3z" fill="#fff" /></svg>
      </span>
      <span className="text-lg">Room<span className={tone === 'brand' ? 'text-brand-500' : ''}>Dekho</span></span>
      {suffix && <span className="ml-1 rounded-md bg-white/10 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide opacity-80">{suffix}</span>}
    </Link>
  );
}
