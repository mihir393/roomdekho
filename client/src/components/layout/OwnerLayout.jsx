import { useState } from 'react';
import { NavLink, Outlet, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Logo } from './Logo.jsx';
import { Seo } from '../../lib/useSeo.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { api } from '../../lib/api.js';
import { Alert } from '../ui/index.jsx';

const NAV = [
  ['/owner', 'Overview', 'M3 12l9-9 9 9M5 10v10h14V10', true],
  ['/owner/properties', 'Properties', 'M4 21V7l8-4 8 4v14M9 21v-6h6v6'],
  ['/owner/availability', 'Availability', 'M4 6h16M4 12h16M4 18h10'],
  ['/owner/inquiries', 'Inquiries', 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  ['/owner/profile', 'Profile', 'M20 21a8 8 0 0 0-16 0M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
];

export function ApprovalBanner() {
  const { user } = useAuth();
  const status = user?.ownerProfile?.verificationStatus;
  if (status === 'approved') return null;
  if (status === 'rejected') {
    return (
      <Alert tone="error" title="Your owner account was not approved" className="mb-6">
        Reason: {user.ownerProfile.rejectionReason || 'Not specified'}. Update your <Link to="/owner/profile" className="font-semibold underline">profile</Link> and contact support to request another review.
      </Alert>
    );
  }
  return (
    <Alert tone="warn" title="Awaiting admin approval" className="mb-6">
      Our team is verifying your account. You can update your profile now, and add and publish properties once you are approved.
    </Alert>
  );
}

export function OwnerLayout() {
  const { user, logout, reloadUser } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  // Keep approval status fresh while the owner waits.
  useQuery({ queryKey: ['owner-me'], queryFn: reloadUser, refetchInterval: user?.ownerProfile?.verificationStatus === 'pending' ? 60000 : false });

  const nav = (
    <nav className="space-y-1" aria-label="Owner">
      {NAV.map(([to, label, d, end]) => (
        <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
          className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-owner-600 text-white' : 'text-owner-900 hover:bg-owner-100'}`}>
          <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>
          {label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="theme-owner min-h-screen bg-owner-50/60">
      <Seo title="Owner dashboard" noindex />
      <a href="#owner-main" className="sr-only focus:not-sr-only">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-owner-100 bg-white px-4 py-5 lg:flex">
        <Logo to="/owner" tone="owner" />
        <p className="mb-6 mt-1 pl-10 text-xs font-semibold uppercase tracking-wider text-owner-700">Owner dashboard</p>
        {nav}
        <div className="mt-auto rounded-xl bg-owner-50 p-3 text-sm">
          <p className="font-semibold text-owner-900">{user?.name}</p>
          <p className="truncate text-xs text-owner-700">{user?.email}</p>
          <div className="mt-2 flex gap-3 text-xs font-semibold">
            <Link to="/" className="text-owner-700 hover:underline">View site</Link>
            <button type="button" className="text-owner-700 hover:underline" onClick={async () => { await logout(); navigate('/owner/login'); }}>Log out</button>
          </div>
        </div>
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-owner-100 bg-white px-4 lg:hidden">
        <Logo to="/owner" tone="owner" />
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu" className="rounded-lg p-2 text-owner-800 hover:bg-owner-50">
          <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
      </header>
      {open && (
        <div className="border-b border-owner-100 bg-white p-4 lg:hidden">
          {nav}
          <button type="button" className="mt-3 w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-owner-800 hover:bg-owner-50" onClick={async () => { await logout(); navigate('/owner/login'); }}>Log out</button>
        </div>
      )}
      <main id="owner-main" className="px-4 py-6 sm:px-6 lg:ml-64 lg:px-10 lg:py-8">
        <div className="mx-auto max-w-6xl">
          <ApprovalBanner />
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export function OwnerPageHeader({ title, description, action }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export const useOwnerApproved = () => useAuth().user?.ownerProfile?.verificationStatus === 'approved';
export { api };
