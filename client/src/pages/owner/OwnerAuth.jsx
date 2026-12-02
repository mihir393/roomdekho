import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '../../lib/auth.jsx';
import { applyServerErrors, zPassword, zPhone, zEmail } from '../../lib/forms.js';
import { Input, Button, Alert, Checkbox } from '../../components/ui/index.jsx';
import { Logo } from '../../components/layout/Logo.jsx';
import { LoginForm } from '../seeker/Auth.jsx';
import { Seo } from '../../lib/useSeo.jsx';

function OwnerAuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="theme-owner grid min-h-screen bg-owner-50 lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-owner-800 p-10 text-white lg:flex">
        <Logo to="/" tone="owner" />
        <div>
          <h2 className="text-3xl font-bold leading-tight">List your PG.<br />Get booking requests on WhatsApp.</h2>
          <ul className="mt-6 space-y-3 text-owner-100">
            <li>✓ Free to list, no commission</li>
            <li>✓ Show rent, deposits and charges clearly</li>
            <li>✓ Manage rooms and availability in one place</li>
          </ul>
        </div>
        <p className="text-sm text-owner-200">Every owner is verified by our team before listings go live.</p>
      </div>
      <div className="flex items-center justify-center p-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden"><Logo to="/" tone="owner" /></div>
          <div className="card p-6 shadow-card sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-owner-700">Owner dashboard</p>
            <h1 className="mt-1 text-2xl font-bold">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
          {footer && <p className="mt-4 text-center text-sm text-slate-600">{footer}</p>}
        </div>
      </div>
    </div>
  );
}

export function OwnerLogin() {
  return (
    <OwnerAuthShell title="Owner login" footer={<>New owner? <Link to="/owner/register" className="font-semibold text-owner-800 underline">Register your PG</Link></>}>
      <Seo title="Owner login" noindex />
      <LoginForm area="owner" />
    </OwnerAuthShell>
  );
}

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80),
  email: zEmail,
  phone: zPhone,
  sameAsPhone: z.boolean(),
  whatsappNumber: z.string().optional(),
  password: zPassword,
  confirm: z.string(),
}).superRefine((v, ctx) => {
  if (v.password !== v.confirm) ctx.addIssue({ code: 'custom', path: ['confirm'], message: 'Passwords do not match' });
  if (!v.sameAsPhone && !zPhone.safeParse(v.whatsappNumber || '').success) ctx.addIssue({ code: 'custom', path: ['whatsappNumber'], message: 'Enter a valid 10-digit WhatsApp number' });
});

export function OwnerRegister() {
  const { registerOwner } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  const { register, handleSubmit, watch, setError: setFieldError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { sameAsPhone: true } });
  const same = watch('sameAsPhone');
  const onSubmit = async (v) => {
    setError(null);
    try {
      await registerOwner({ name: v.name, email: v.email, phone: v.phone, whatsappNumber: v.sameAsPhone ? v.phone : v.whatsappNumber, password: v.password });
      navigate('/owner?welcome=1', { replace: true });
    } catch (e) { setError(applyServerErrors(e, setFieldError)); }
  };
  return (
    <OwnerAuthShell title="Register as a PG owner" subtitle="After you sign up, our team verifies your account. You'll see “Awaiting admin approval” until then."
      footer={<>Already registered? <Link to="/owner/login" className="font-semibold text-owner-800 underline">Log in</Link></>}>
      <Seo title="Register your PG" description="List your PG or hostel on RoomDekho for free and receive booking requests on WhatsApp." />
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <Input label="Full name" autoComplete="name" {...register('name')} error={errors.name?.message} required />
        <Input label="Email" type="email" autoComplete="email" {...register('email')} error={errors.email?.message} required />
        <Input label="Phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" {...register('phone')} error={errors.phone?.message} required />
        <Checkbox label="My WhatsApp number is the same as my phone" className="text-owner-700" {...register('sameAsPhone')} />
        {!same && <Input label="WhatsApp number" type="tel" inputMode="tel" placeholder="98765 43210" {...register('whatsappNumber')} error={errors.whatsappNumber?.message} required />}
        <Input label="Password" type="password" autoComplete="new-password" {...register('password')} error={errors.password?.message} hint="At least 8 characters, with a letter and a number." required />
        <Input label="Confirm password" type="password" autoComplete="new-password" {...register('confirm')} error={errors.confirm?.message} required />
        <Button type="submit" variant="owner" className="w-full" loading={isSubmitting}>Create owner account</Button>
      </form>
    </OwnerAuthShell>
  );
}
