import { useState, useRef, useEffect } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Logo } from './Logo.jsx';
import { useAuth } from '../../lib/auth.jsx';

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const links = user.role === 'seeker'
    ? [['/favourites', 'Saved PGs'], ['/my-inquiries', 'My inquiries']]
    : user.role === 'owner' ? [['/owner', 'Owner dashboard']] : [['/admin', 'Admin panel']];
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
        className="flex items-center gap-2 rounded-full border border-slate-300 py-1 pl-3 pr-1 text-sm font-medium hover:shadow-card">
        <span className="hidden sm:inline">{user.name.split(' ')[0]}</span>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-800 text-sm font-bold uppercase text-white">{user.name[0]}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lift">
          {links.map(([to, label]) => (
            <Link key={to} to={to} role="menuitem" onClick={() => setOpen(false)} className="block px-4 py-2.5 text-sm hover:bg-slate-50">{label}</Link>
          ))}
          <button type="button" role="menuitem" className="block w-full px-4 py-2.5 text-left text-sm hover:bg-slate-50"
            onClick={async () => { setOpen(false); await logout(); navigate('/'); }}>Log out</button>
        </div>
      )}
    </div>
  );
}

export function SeekerLayout() {
  const { user } = useAuth();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[3000] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow-lift">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <Logo />
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Main">
            <NavLink to="/search" className="hidden rounded-full px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 sm:block">Explore PGs</NavLink>
            <Link to="/owner/register" className="rounded-full px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">List your PG</Link>
            {user ? <UserMenu /> : (
              <>
                <Link to="/login" className="rounded-full px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Log in</Link>
                <Link to="/signup" className="hidden rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 sm:block">Sign up</Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1"><Outlet /></main>
      <footer className="mt-16 border-t border-slate-200 bg-slate-50">
        <div className="container-page grid gap-8 py-10 text-sm text-slate-600 sm:grid-cols-3">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs">Find PGs and shared rooms by location, budget and room type. Book directly with owners on WhatsApp.</p>
          </div>
          <div>
            <p className="font-semibold text-slate-900">For seekers</p>
            <ul className="mt-2 space-y-1.5">
              <li><Link to="/search" className="hover:underline">Search PGs</Link></li>
              <li><Link to="/signup" className="hover:underline">Create an account</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-slate-900">For owners</p>
            <ul className="mt-2 space-y-1.5">
              <li><Link to="/owner/register" className="hover:underline">List your property</Link></li>
              <li><Link to="/owner/login" className="hover:underline">Owner login</Link></li>
            </ul>
          </div>
        </div>
        <p className="container-page border-t border-slate-200 py-4 text-xs text-slate-500">© {new Date().getFullYear()} RoomDekho. Bookings are confirmed directly by owners. RoomDekho does not collect payments.</p>
      </footer>
    </div>
  );
}
