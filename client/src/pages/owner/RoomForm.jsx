import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
import { ROOM_CATEGORIES, AMENITIES, LIMITS } from '@roomdekho/shared';
import { ROOM_CATEGORY_LABELS, AMENITY_LABELS } from '../../lib/format.js';
import { api } from '../../lib/api.js';
import { applyServerErrors } from '../../lib/forms.js';
import { Modal, Input, Select, Button, Alert, Checkbox } from '../../components/ui/index.jsx';
import { PhotoUploader } from '../../components/property/PhotoUploader.jsx';

const int = (msg) => z.coerce.number({ invalid_type_error: msg }).int(msg);
const schema = z.object({
  category: z.enum(ROOM_CATEGORIES),
  title: z.string().trim().min(2, 'Give this room a title').max(80),
  rentPerMonth: int('Enter rent in whole rupees').min(LIMITS.rentMin, `At least ₹${LIMITS.rentMin}`).max(LIMITS.rentMax, 'At most ₹2,00,000'),
  securityDeposit: int('Enter a whole number').min(0).max(LIMITS.depositMax, 'At most ₹5,00,000'),
  minDurationMonths: int('Choose a minimum stay').min(1).max(12),
  totalBeds: int('Enter total beds').min(1, 'At least 1').max(500),
  availableBeds: int('Enter available beds').min(0).max(500),
  amenities: z.array(z.enum(AMENITIES)),
  images: z.array(z.object({ url: z.string(), publicId: z.string() })).max(LIMITS.roomImagesMax),
  isActive: z.boolean(),
}).refine((r) => r.availableBeds <= r.totalBeds, { path: ['availableBeds'], message: 'Cannot exceed total beds' });

const SUGGESTED = { single: 'Single Room', double: 'Double Sharing', triple: 'Triple Sharing', private: 'Private Room' };

export function RoomForm({ open, onClose, propertyId, room, onSaved }) {
  const [error, setError] = useState(null);
  const { register, handleSubmit, control, watch, setValue, setError: setFieldError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: room ? { ...room } : { category: 'double', title: 'Double Sharing', rentPerMonth: '', securityDeposit: 0, minDurationMonths: 1, totalBeds: '', availableBeds: '', amenities: [], images: [], isActive: true },
  });
  const category = watch('category');
  const amenities = watch('amenities');
  const onSubmit = async (v) => {
    setError(null);
    try {
      const body = { ...v };
      const res = room
        ? await api(`/owner/rooms/${room._id}`, { method: 'PATCH', body })
        : await api(`/owner/properties/${propertyId}/rooms`, { method: 'POST', body });
      onSaved(res.room);
      onClose();
    } catch (e) { setError(applyServerErrors(e, setFieldError)); }
  };
  return (
    <Modal open={open} onClose={onClose} title={room ? 'Edit room type' : 'Add a room type'} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="owner" loading={isSubmitting} onClick={handleSubmit(onSubmit)}>Save room</Button></>}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Category" {...register('category', { onChange: (e) => { if (!room) setValue('title', SUGGESTED[e.target.value]); } })} error={errors.category?.message}>
            {ROOM_CATEGORIES.map((c) => <option key={c} value={c}>{ROOM_CATEGORY_LABELS[c]}</option>)}
          </Select>
          <Input label="Title" placeholder="Double Sharing – AC" {...register('title')} error={errors.title?.message} />
          <Input label={`Rent per month (₹)${['double', 'triple'].includes(category) ? ' per person' : ' per room'}`} type="number" inputMode="numeric" {...register('rentPerMonth')} error={errors.rentPerMonth?.message} />
          <Input label="Security deposit (₹)" type="number" inputMode="numeric" {...register('securityDeposit')} error={errors.securityDeposit?.message} hint="Refundable. Use 0 if none." />
          <Select label="Minimum stay" {...register('minDurationMonths')} error={errors.minDurationMonths?.message}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m} {m === 1 ? 'month' : 'months'}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Total beds" type="number" inputMode="numeric" {...register('totalBeds')} error={errors.totalBeds?.message} />
            <Input label="Available beds" type="number" inputMode="numeric" {...register('availableBeds')} error={errors.availableBeds?.message} />
          </div>
        </div>
        <fieldset>
          <legend className="label">Room amenities</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {AMENITIES.map((a) => (
              <Checkbox key={a} label={AMENITY_LABELS[a]} className="text-owner-700" checked={amenities.includes(a)}
                onChange={(e) => setValue('amenities', e.target.checked ? [...amenities, a] : amenities.filter((x) => x !== a))} />
            ))}
          </div>
        </fieldset>
        <Controller control={control} name="images" render={({ field }) => (
          <PhotoUploader label="Room photos" max={LIMITS.roomImagesMax} value={field.value} onChange={field.onChange} error={errors.images?.message} />
        )} />
        <Checkbox label="Show this room type to seekers" className="text-owner-700" {...register('isActive')} />
      </form>
    </Modal>
  );
}
