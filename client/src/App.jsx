import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { SeekerLayout } from './components/layout/SeekerLayout.jsx';
import { RequireRole } from './components/layout/RequireRole.jsx';
import { Spinner } from './components/ui/index.jsx';
import Home from './pages/seeker/Home.jsx';
import NotFound from './pages/seeker/NotFound.jsx';

const Search = lazy(() => import('./pages/seeker/Search.jsx'));
const PropertyDetail = lazy(() => import('./pages/seeker/PropertyDetail.jsx'));
const Login = lazy(() => import('./pages/seeker/Auth.jsx').then((m) => ({ default: m.Login })));
const Signup = lazy(() => import('./pages/seeker/Auth.jsx').then((m) => ({ default: m.Signup })));
const Favourites = lazy(() => import('./pages/seeker/Account.jsx').then((m) => ({ default: m.Favourites })));
const MyInquiries = lazy(() => import('./pages/seeker/Account.jsx').then((m) => ({ default: m.MyInquiries })));

const OwnerLayout = lazy(() => import('./components/layout/OwnerLayout.jsx').then((m) => ({ default: m.OwnerLayout })));
const OwnerLogin = lazy(() => import('./pages/owner/OwnerAuth.jsx').then((m) => ({ default: m.OwnerLogin })));
const OwnerRegister = lazy(() => import('./pages/owner/OwnerAuth.jsx').then((m) => ({ default: m.OwnerRegister })));
const OwnerOverview = lazy(() => import('./pages/owner/Overview.jsx'));
const OwnerProperties = lazy(() => import('./pages/owner/Properties.jsx'));
const PropertyForm = lazy(() => import('./pages/owner/PropertyForm.jsx'));
const Availability = lazy(() => import('./pages/owner/Availability.jsx'));
const OwnerInquiries = lazy(() => import('./pages/owner/Inquiries.jsx'));
const OwnerProfile = lazy(() => import('./pages/owner/Profile.jsx'));

const AdminLayout = lazy(() => import('./components/layout/AdminLayout.jsx').then((m) => ({ default: m.AdminLayout })));
const AdminLogin = lazy(() => import('./pages/admin/AdminLogin.jsx'));
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard.jsx'));
const AdminOwners = lazy(() => import('./pages/admin/Owners.jsx'));
const AdminVerification = lazy(() => import('./pages/admin/Verification.jsx'));
const AdminListings = lazy(() => import('./pages/admin/Listings.jsx'));
const AdminUsers = lazy(() => import('./pages/admin/Users.jsx'));
const AdminReports = lazy(() => import('./pages/admin/Reports.jsx'));
const AdminActivity = lazy(() => import('./pages/admin/Activity.jsx'));

const Loading = () => <div className="grid min-h-[50vh] place-items-center text-slate-400"><Spinner className="h-8 w-8" /></div>;

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        {/* Seeker website */}
        <Route element={<SeekerLayout />}>
          <Route index element={<Home />} />
          <Route path="search" element={<Search />} />
          <Route path="pg/:slug" element={<PropertyDetail />} />
          <Route path="login" element={<Login />} />
          <Route path="signup" element={<Signup />} />
          <Route path="favourites" element={<RequireRole roles={['seeker']} loginPath="/login"><Favourites /></RequireRole>} />
          <Route path="favorites" element={<Navigate to="/favourites" replace />} />
          <Route path="my-inquiries" element={<RequireRole roles={['seeker']} loginPath="/login"><MyInquiries /></RequireRole>} />
          <Route path="*" element={<NotFound />} />
        </Route>

        {/* Owner dashboard */}
        <Route path="owner/login" element={<OwnerLogin />} />
        <Route path="owner/register" element={<OwnerRegister />} />
        <Route path="owner" element={<RequireRole roles={['owner']} loginPath="/owner/login"><OwnerLayout /></RequireRole>}>
          <Route index element={<OwnerOverview />} />
          <Route path="properties" element={<OwnerProperties />} />
          <Route path="properties/new" element={<PropertyForm />} />
          <Route path="properties/:id/edit" element={<PropertyForm />} />
          <Route path="availability" element={<Availability />} />
          <Route path="inquiries" element={<OwnerInquiries />} />
          <Route path="profile" element={<OwnerProfile />} />
          <Route path="*" element={<Navigate to="/owner" replace />} />
        </Route>

        {/* Admin panel */}
        <Route path="admin/login" element={<AdminLogin />} />
        <Route path="admin" element={<RequireRole roles={['admin']} loginPath="/admin/login"><AdminLayout /></RequireRole>}>
          <Route index element={<AdminDashboard />} />
          <Route path="owners" element={<AdminOwners />} />
          <Route path="verification" element={<AdminVerification />} />
          <Route path="listings" element={<AdminListings />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="activity" element={<AdminActivity />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
