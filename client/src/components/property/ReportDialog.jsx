import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
import { REPORT_REASONS, REPORT_REASON_LABELS } from '@roomdekho/shared';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { Modal, Select, Textarea, Input, Button, Alert } from '../ui/index.jsx';

const schema = z.object({
  reason: z.enum(REPORT_REASONS, { errorMap: () => ({ message: 'Choose a reason' }) }),
  details: z.string().max(1000, 'Keep it under 1000 characters').optional(),
  reporterEmail: z.string().email('Enter a valid email').optional().or(z.literal('')),
});

export function ReportDialog({ open, onClose, propertyId }) {
  const { user } = useAuth();
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  const { register, handleSubmit, formState: { errors, isSubmitting }, reset } = useForm({ resolver: zodResolver(schema), defaultValues: { reason: '', details: '', reporterEmail: '' } });
  const close = () => { onClose(); setTimeout(() => { setDone(false); setError(null); reset(); }, 200); };
  const onSubmit = async (v) => {
    setError(null);
    try {
      await api('/reports', { method: 'POST', body: { propertyId, ...v } });
      setDone(true);
    } catch (e) { setError(e.message); }
  };
  return (
    <Modal open={open} onClose={close} title="Report this listing">
      {done ? (
        <div className="space-y-4">
          <Alert tone="success" title="Thanks for letting us know">Our team will review this listing.</Alert>
          <Button variant="dark" onClick={close} className="w-full">Close</Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error && <Alert tone="error">{error}</Alert>}
          <Select label="What's wrong?" {...register('reason')} error={errors.reason?.message}>
            <option value="">Choose a reason</option>
            {REPORT_REASONS.map((r) => <option key={r} value={r}>{REPORT_REASON_LABELS[r]}</option>)}
          </Select>
          <Textarea label="Details (optional)" maxLength={1000} {...register('details')} error={errors.details?.message} placeholder="Tell us what you noticed" />
          {!user && <Input type="email" label="Your email (optional)" {...register('reporterEmail')} error={errors.reporterEmail?.message} hint="Only used if we need to follow up." />}
          <Button type="submit" variant="dark" loading={isSubmitting} className="w-full">Submit report</Button>
        </form>
      )}
    </Modal>
  );
}
