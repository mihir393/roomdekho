import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../lib/auth.jsx';
import { Spinner } from '../ui/index.jsx';

/** Sends visitors to the login page for the area they are trying to reach. The server still enforces access. */
export function RequireRole({ roles, loginPath, children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <div className="grid min-h-[50vh] place-items-center text-slate-400"><Spinner className="h-8 w-8" /></div>;
  if (!user || !roles.includes(user.role)) {
    return <Navigate to={`${loginPath}?next=${encodeURIComponent(location.pathname + location.search)}`} replace state={{ wrongRole: Boolean(user) }} />;
  }
  return children;
}
