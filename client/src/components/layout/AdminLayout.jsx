import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Logo } from './Logo.jsx';
import { Seo } from '../../lib/useSeo.jsx';
import { useAuth } from '../../lib/auth.jsx';

const NAV = [
  ['/admin', 'Dashboard', true],
  ['/admin/owners', 'Owner approvals'],
  ['/admin/verification', 'Property verification'],
  ['/admin/listings', 'All listings'],
  ['/admin/users', 'Users & owners'],
  ['/admin/reports', 'Reports'],
  ['/admin/activity', 'Activity log'],
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const nav = (
    <nav className="space-y-0.5" aria-label="Admin">
      {NAV.map(([to, label, end]) => (
        <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
          className={({ isActive }) => `block rounded-md border-l-2 px-3 py-2 text-sm font-medium transition ${isActive ? 'border-admin-400 bg-slate-800 text-white' : 'border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'}`}>
          {label}
        </NavLink>
      ))}
    </nav>
  );
  const doLogout = async () => { await logout(); navigate('/admin/login'); };
  return (
    <div className="theme-admin min-h-screen bg-slate-100">
      <Seo title="Admin" noindex />
      <a href="#admin-main" className="sr-only focus:not-sr-only">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col bg-slate-900 px-3 py-5 text-white lg:flex">
        <div className="px-2"><Logo to="/admin" tone="admin" suffix="Admin" /></div>
        <div className="mt-8">{nav}</div>
        <div className="mt-auto border-t border-slate-800 px-3 pt-4 text-sm">
          <p className="font-semibold">{user?.name}</p>
          <p className="truncate text-xs text-slate-400">{user?.email}</p>
          <button type="button" onClick={doLogout} className="mt-2 text-xs font-semibold text-admin-300 hover:underline">Log out</button>
        </div>
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-slate-900 px-4 text-white lg:hidden">
        <Logo to="/admin" tone="admin" suffix="Admin" />
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu" className="rounded p-2 hover:bg-slate-800">
          <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
      </header>
      {open && <div className="bg-slate-900 p-3 lg:hidden">{nav}<button type="button" onClick={doLogout} className="mt-2 px-3 py-2 text-sm text-admin-300">Log out</button></div>}
      <main id="admin-main" className="px-4 py-6 sm:px-6 lg:ml-60 lg:px-8">
        <div className="mx-auto max-w-7xl"><Outlet /></div>
      </main>
    </div>
  );
}

export function AdminPageHeader({ title, description, action }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}
