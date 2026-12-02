import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api, setAccessToken } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { applyServerErrors, zPassword, zPhone } from '../../lib/forms.js';
import { Input, Button, Alert } from '../../components/ui/index.jsx';
import { OwnerPageHeader } from '../../components/layout/OwnerLayout.jsx';
import { useToast } from '../../components/ui/Toast.jsx';

const profileSchema = z.object({ name: z.string().trim().min(2, 'Enter your name').max(80), phone: zPhone, whatsappNumber: zPhone });
const pwSchema = z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: zPassword, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export default function Profile() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [err1, setErr1] = useState(null);
  const [err2, setErr2] = useState(null);
  const f1 = useForm({ resolver: zodResolver(profileSchema), defaultValues: { name: user.name, phone: user.phone?.replace('+91', '') || '', whatsappNumber: user.ownerProfile?.whatsappNumber?.replace('+91', '') || '' } });
  const f2 = useForm({ resolver: zodResolver(pwSchema) });
  const saveProfile = async (v) => {
    setErr1(null);
    try { const r = await api('/owner/profile', { method: 'PATCH', body: v }); setUser(r.user); toast('Profile updated'); } catch (e) { setErr1(applyServerErrors(e, f1.setError)); }
  };
  const changePw = async (v) => {
    setErr2(null);
    try {
      const r = await api('/auth/change-password', { method: 'POST', body: { currentPassword: v.currentPassword, newPassword: v.newPassword } });
      setAccessToken(r.accessToken); f2.reset(); toast('Password changed. Other devices were signed out.');
    } catch (e) { setErr2(applyServerErrors(e, f2.setError)); }
  };
  return (
    <div>
      <OwnerPageHeader title="Profile" description="Your contact details. Seekers reach you on this WhatsApp number (it is never shown as text on your listings)." />
      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={f1.handleSubmit(saveProfile)} className="card space-y-4 p-5" noValidate>
          <h2 className="font-semibold">Contact details</h2>
          {err1 && <Alert tone="error">{err1}</Alert>}
          <Input label="Full name" {...f1.register('name')} error={f1.formState.errors.name?.message} />
          <Input label="Email" value={user.email} disabled hint="Contact support to change your email." />
          <Input label="Phone" type="tel" inputMode="tel" {...f1.register('phone')} error={f1.formState.errors.phone?.message} />
          <Input label="WhatsApp number" type="tel" inputMode="tel" {...f1.register('whatsappNumber')} error={f1.formState.errors.whatsappNumber?.message} hint="10-digit Indian mobile number. Booking requests open a chat with this number." />
          <Button type="submit" variant="owner" loading={f1.formState.isSubmitting}>Save details</Button>
        </form>
        <form onSubmit={f2.handleSubmit(changePw)} className="card space-y-4 p-5" noValidate>
          <h2 className="font-semibold">Change password</h2>
          {err2 && <Alert tone="error">{err2}</Alert>}
          <Input label="Current password" type="password" autoComplete="current-password" {...f2.register('currentPassword')} error={f2.formState.errors.currentPassword?.message} />
          <Input label="New password" type="password" autoComplete="new-password" {...f2.register('newPassword')} error={f2.formState.errors.newPassword?.message} hint="At least 8 characters, with a letter and a number." />
          <Input label="Confirm new password" type="password" autoComplete="new-password" {...f2.register('confirm')} error={f2.formState.errors.confirm?.message} />
          <Button type="submit" variant="owner" loading={f2.formState.isSubmitting}>Change password</Button>
        </form>
      </div>
    </div>
  );
}
