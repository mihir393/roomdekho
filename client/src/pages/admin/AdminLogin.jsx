import { LoginForm } from '../seeker/Auth.jsx';
import { Logo } from '../../components/layout/Logo.jsx';
import { Seo } from '../../lib/useSeo.jsx';

export default function AdminLogin() {
  return (
    <div className="theme-admin grid min-h-screen place-items-center bg-slate-950 px-4">
      <Seo title="Admin login" noindex />
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center text-white"><Logo to="/admin/login" tone="admin" suffix="Admin" /></div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-lift [&_.label]:text-slate-300 [&_.input]:border-slate-700 [&_.input]:bg-slate-800 [&_.input]:text-white">
          <h1 className="text-lg font-semibold text-white">Sign in to the admin panel</h1>
          <p className="mb-5 mt-1 text-sm text-slate-400">Restricted to platform administrators.</p>
          <LoginForm area="admin" />
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">Admin accounts are created by existing admins. There is no public sign-up.</p>
      </div>
    </div>
  );
}
