import { useState } from 'react';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '../../lib/auth.jsx';
import { Input, Button, Alert } from '../../components/ui/index.jsx';
import { applyServerErrors, zPassword, zEmail, zPhone } from '../../lib/forms.js';
import { Seo } from '../../lib/useSeo.jsx';

const loginSchema = z.object({ email: zEmail, password: z.string().min(1, 'Enter your password') });
const signupSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(80),
  email: zEmail,
  phone: zPhone.optional().or(z.literal('')),
  password: zPassword,
});

export function AuthCard({ title, subtitle, children, footer }) {
  return (
    <div className="container-page grid min-h-[70vh] place-items-center py-12">
      <div className="w-full max-w-md">
        <div className="card p-6 shadow-card sm:p-8">
          <h1 className="text-2xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-4 text-center text-sm text-slate-600">{footer}</div>}
      </div>
    </div>
  );
}

export function LoginForm({ area = 'seeker', defaultNext = '/' }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const location = useLocation();
  const [error, setError] = useState(location.state?.wrongRole ? 'You are signed in with an account that cannot open that page. Log in with the right account.' : null);
  const { register, handleSubmit, formState: { errors, isSubmitting }, setError: setFieldError } = useForm({ resolver: zodResolver(loginSchema) });
  const onSubmit = async (v) => {
    setError(null);
    try {
      const user = await login(v.email, v.password, { admin: area === 'admin' });
      const next = sp.get('next');
      const home = { seeker: '/', owner: '/owner', admin: '/admin' }[user.role];
      navigate(next && next.startsWith(home === '/' ? '/' : home) ? next : home, { replace: true });
    } catch (e) { setError(applyServerErrors(e, setFieldError)); }
  };
  const variant = { seeker: 'primary', owner: 'owner', admin: 'admin' }[area];
  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {error && <Alert tone="error">{error}</Alert>}
      <Input label="Email" type="email" autoComplete="email" {...register('email')} error={errors.email?.message} />
      <Input label="Password" type="password" autoComplete="current-password" {...register('password')} error={errors.password?.message} />
      <Button type="submit" variant={variant} className="w-full" loading={isSubmitting}>Log in</Button>
    </form>
  );
}

export function Login() {
  return (
    <AuthCard title="Welcome back" subtitle="Log in to see your saved PGs and inquiries." footer={<>New here? <Link to="/signup" className="font-semibold text-slate-900 underline">Create an account</Link> · Owner? <Link to="/owner/login" className="font-semibold text-slate-900 underline">Owner login</Link></>}>
      <Seo title="Log in" noindex />
      <LoginForm area="seeker" />
    </AuthCard>
  );
}

export function Signup() {
  const { register: signup } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  const { register, handleSubmit, formState: { errors, isSubmitting }, setError: setFieldError } = useForm({ resolver: zodResolver(signupSchema) });
  const onSubmit = async (v) => {
    setError(null);
    try { await signup({ ...v, phone: v.phone || undefined }); navigate('/', { replace: true }); } catch (e) { setError(applyServerErrors(e, setFieldError)); }
  };
  return (
    <AuthCard title="Create your account" subtitle="Optional. You can browse and book on WhatsApp without an account. An account adds saved PGs and inquiry history." footer={<>Already have an account? <Link to="/login" className="font-semibold text-slate-900 underline">Log in</Link></>}>
      <Seo title="Sign up" noindex />
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <Input label="Full name" autoComplete="name" {...register('name')} error={errors.name?.message} required />
        <Input label="Email" type="email" autoComplete="email" {...register('email')} error={errors.email?.message} required />
        <Input label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" {...register('phone')} error={errors.phone?.message} hint="Optional" />
        <Input label="Password" type="password" autoComplete="new-password" {...register('password')} error={errors.password?.message} hint="At least 8 characters, with a letter and a number." required />
        <Button type="submit" className="w-full" loading={isSubmitting}>Create account</Button>
      </form>
    </AuthCard>
  );
}
