import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AMENITIES, GENDER_PREFERENCES, LIMITS } from '@roomdekho/shared';
import { api } from '../../lib/api.js';
import { applyServerErrors } from '../../lib/forms.js';
import { AMENITY_LABELS, GENDER_LABELS, formatINR, ROOM_CATEGORY_LABELS } from '../../lib/format.js';
import { Input, Textarea, Select, Button, Alert, Checkbox, Skeleton, ErrorState, Badge, cx } from '../../components/ui/index.jsx';
import { PhotoUploader } from '../../components/property/PhotoUploader.jsx';
import { PinPicker } from '../../components/map/index.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { OwnerPageHeader } from '../../components/layout/OwnerLayout.jsx';
import { RoomForm } from './RoomForm.jsx';
import { StatusBadges } from './Properties.jsx';

const schema = z.object({
  name: z.string().trim().min(3, 'Enter the PG name').max(120),
  description: z.string().max(5000).optional(),
  genderPreference: z.enum(GENDER_PREFERENCES, { errorMap: () => ({ message: 'Choose who this PG is for' }) }),
  address: z.object({
    line1: z.string().trim().min(3, 'Enter the street address').max(200),
    locality: z.string().trim().min(2, 'Enter the locality').max(100),
    city: z.string().trim().min(2, 'Enter the city').max(80),
    state: z.string().trim().min(2, 'Enter the state').max(80),
    pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit pincode'),
  }),
  location: z.object({ lat: z.number(), lng: z.number() }, { required_error: 'Place the pin on the map', invalid_type_error: 'Place the pin on the map' }),
  amenities: z.array(z.enum(AMENITIES)),
  houseRules: z.array(z.object({ value: z.string().trim().min(1, 'Enter a rule or remove it').max(200) })),
  additionalCharges: z.array(z.object({
    label: z.string().trim().min(1, 'Enter a label').max(60),
    amount: z.coerce.number({ invalid_type_error: 'Enter an amount' }).int().min(0).max(100000),
    frequency: z.enum(['one_time', 'monthly']),
  })),
  images: z.array(z.object({ url: z.string(), publicId: z.string() })).max(LIMITS.propertyImagesMax),
});

const STEPS = [
  { key: 'basic', label: 'Basic info', fields: ['name', 'description', 'genderPreference'] },
  { key: 'address', label: 'Address & map', fields: ['address', 'location'] },
  { key: 'details', label: 'Amenities & charges', fields: ['amenities', 'houseRules', 'additionalCharges'] },
  { key: 'photos', label: 'Photos', fields: ['images'] },
  { key: 'rooms', label: 'Room types' },
  { key: 'review', label: 'Review & submit' },
];

const EMPTY = {
  name: '', description: '', genderPreference: undefined,
  address: { line1: '', locality: '', city: '', state: '', pincode: '' }, location: undefined,
  amenities: [], houseRules: [], additionalCharges: [], images: [],
};

function toForm(p) {
  return {
    name: p.name, description: p.description || '', genderPreference: p.genderPreference, address: p.address, location: p.location,
    amenities: p.amenities || [], houseRules: (p.houseRules || []).map((value) => ({ value })), additionalCharges: p.additionalCharges || [], images: p.images || [],
  };
}

function toBody(v) {
  return { ...v, description: v.description || '', houseRules: v.houseRules.map((r) => r.value) };
}

export default function PropertyForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [propertyId, setPropertyId] = useState(id || null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [geo, setGeo] = useState({ loading: false, results: null, error: null });
  const [roomModal, setRoomModal] = useState(null);

  const existing = useQuery({ queryKey: ['owner-property', propertyId], queryFn: () => api(`/owner/properties/${propertyId}`), enabled: Boolean(propertyId) });
  const property = existing.data?.property;
  const rooms = property?.rooms || [];

  const form = useForm({ resolver: zodResolver(schema), defaultValues: EMPTY, mode: 'onTouched' });
  const { register, control, handleSubmit, trigger, watch, setValue, reset, getValues, setError: setFieldError, formState: { errors, isDirty } } = form;
  const rules = useFieldArray({ control, name: 'houseRules' });
  const charges = useFieldArray({ control, name: 'additionalCharges' });
  useEffect(() => { if (property && id) reset(toForm(property)); }, [property?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const amenities = watch('amenities');
  const location = watch('location');

  const save = async () => {
    const ok = await trigger();
    if (!ok) {
      const firstBad = STEPS.findIndex((s) => s.fields?.some((f) => errors[f] || form.getFieldState(f).invalid));
      if (firstBad >= 0) setStep(firstBad);
      return false;
    }
    setSaving(true); setError(null);
    try {
      const body = toBody(getValues());
      if (propertyId) {
        const res = await api(`/owner/properties/${propertyId}`, { method: 'PATCH', body });
        if (res.reverification) toast('Saved. Your listing was sent back for admin review because you changed key details.');
      } else {
        const res = await api('/owner/properties', { method: 'POST', body });
        setPropertyId(res.property._id);
        navigate(`/owner/properties/${res.property._id}/edit`, { replace: true });
      }
      reset(getValues());
      await qc.invalidateQueries({ queryKey: ['owner-property'] });
      qc.invalidateQueries({ queryKey: ['owner-properties'] });
      return true;
    } catch (e) {
      setError(applyServerErrors(e, setFieldError));
      return false;
    } finally { setSaving(false); }
  };

  const next = async () => {
    const s = STEPS[step];
    if (s.fields) {
      const ok = await trigger(s.fields);
      if (!ok) return;
    }
    if (s.key === 'photos' || (propertyId && isDirty && s.fields)) {
      if (!(await save())) return;
    }
    setStep((x) => Math.min(x + 1, STEPS.length - 1));
    window.scrollTo({ top: 0 });
  };

  const findOnMap = async () => {
    const a = getValues('address');
    const q = [a.line1, a.locality, a.city, a.state, a.pincode].filter(Boolean).join(', ');
    if (q.length < 5) { setGeo({ loading: false, results: null, error: 'Fill in the address first.' }); return; }
    setGeo({ loading: true, results: null, error: null });
    try {
      let { items } = await api('/geocode', { params: { q } });
      if (!items.length) ({ items } = await api('/geocode', { params: { q: [a.locality, a.city, a.state].filter(Boolean).join(', ') } }));
      if (!items.length) { setGeo({ loading: false, results: [], error: 'We could not find that address. Click on the map to place the pin yourself.' }); return; }
      setValue('location', { lat: items[0].lat, lng: items[0].lng }, { shouldDirty: true, shouldValidate: true });
      setGeo({ loading: false, results: items, error: null });
    } catch (e) { setGeo({ loading: false, results: null, error: e.message }); }
  };

  const submitForReview = async () => {
    setSaving(true); setError(null);
    try {
      await api(`/owner/properties/${propertyId}/submit`, { method: 'POST' });
      await qc.invalidateQueries({ queryKey: ['owner-properties'] });
      toast('Submitted for review. We will notify you once an admin approves it.');
      navigate('/owner/properties');
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  };

  if (id && existing.isLoading) return <Skeleton className="h-96" />;
  if (id && existing.isError) return <ErrorState error={existing.error} onRetry={existing.refetch} />;

  const current = STEPS[step];
  const values = watch();
  return (
    <div>
      <OwnerPageHeader
        title={id ? `Edit ${property?.name || 'property'}` : 'Add a property'}
        description={id ? <span className="inline-flex items-center gap-2">Status: <StatusBadges p={property} /></span> : 'Fill in each step. You can save and come back later.'}
        action={<Button to="/owner/properties" variant="outline" size="sm">Back to properties</Button>}
      />
      {property?.verificationStatus === 'approved' && (
        <Alert tone="info" className="mb-4">This listing is approved. Changing the name, description, address, map pin or photos sends it back for admin review. Rent, deposit and availability changes go live immediately.</Alert>
      )}
      {property?.verificationStatus === 'rejected' && property.rejectionReason && (
        <Alert tone="error" title="Rejected by admin" className="mb-4">{property.rejectionReason}. Fix the issue and submit again.</Alert>
      )}

      <ol className="no-scrollbar mb-6 flex gap-2 overflow-x-auto" aria-label="Steps">
        {STEPS.map((s, i) => {
          const locked = !propertyId && i >= 4;
          return (
            <li key={s.key} className="shrink-0">
              <button type="button" disabled={locked} onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined}
                className={cx('flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium', i === step ? 'border-owner-600 bg-owner-600 text-white' : 'border-owner-200 bg-white text-owner-900 hover:bg-owner-50', locked && 'cursor-not-allowed opacity-50')}>
                <span className={cx('grid h-5 w-5 place-items-center rounded-full text-xs', i === step ? 'bg-white/20' : 'bg-owner-100')}>{i + 1}</span>{s.label}
              </button>
            </li>
          );
        })}
      </ol>

      {error && <Alert tone="error" className="mb-4">{error}</Alert>}

      <div className="card p-5 sm:p-7">
        <h2 className="mb-5 text-lg font-semibold">{current.label}</h2>

        {current.key === 'basic' && (
          <div className="space-y-4">
            <Input label="PG name" placeholder="Sunrise Boys PG" {...register('name')} error={errors.name?.message} required />
            <Textarea label="Description" rows={5} placeholder="What makes your PG a great place to stay? Nearby colleges, offices, food, facilities…" {...register('description')} error={errors.description?.message} />
            <fieldset>
              <legend className="label">Who is this PG for? <span className="text-red-600">*</span></legend>
              <div className="flex flex-wrap gap-2">
                {GENDER_PREFERENCES.map((g) => (
                  <label key={g} className={cx('chip cursor-pointer', values.genderPreference === g && 'border-owner-600 bg-owner-600 text-white')}>
                    <input type="radio" value={g} className="sr-only" {...register('genderPreference')} />{GENDER_LABELS[g]}
                  </label>
                ))}
              </div>
              {errors.genderPreference && <p className="mt-1 text-xs font-medium text-red-600">{errors.genderPreference.message}</p>}
            </fieldset>
          </div>
        )}

        {current.key === 'address' && (
          <div className="space-y-4">
            <Input label="Street address" placeholder="House no., street, landmark" {...register('address.line1')} error={errors.address?.line1?.message} required />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Locality / area" placeholder="Sector 32" {...register('address.locality')} error={errors.address?.locality?.message} required />
              <Input label="City" placeholder="Chandigarh" {...register('address.city')} error={errors.address?.city?.message} required />
              <Input label="State" placeholder="Chandigarh" {...register('address.state')} error={errors.address?.state?.message} required />
              <Input label="Pincode" inputMode="numeric" maxLength={6} placeholder="160030" {...register('address.pincode')} error={errors.address?.pincode?.message} required />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="owner" onClick={findOnMap} loading={geo.loading}>Find address on map</Button>
              <span className="text-sm text-slate-600">Then drag the pin, or click the map, to the exact building.</span>
            </div>
            {geo.error && <Alert tone="warn">{geo.error}</Alert>}
            {geo.results?.length > 1 && (
              <Select label="Did you mean" onChange={(e) => { const r = geo.results[e.target.value]; setValue('location', { lat: r.lat, lng: r.lng }, { shouldDirty: true, shouldValidate: true }); }}>
                {geo.results.map((r, i) => <option key={r.label} value={i}>{r.label}</option>)}
              </Select>
            )}
            <PinPicker value={location} onChange={(v) => setValue('location', v, { shouldDirty: true, shouldValidate: true })} />
            {location ? <p className="text-xs text-slate-500">Pin at {location.lat.toFixed(5)}, {location.lng.toFixed(5)}</p> : null}
            {errors.location && <p className="text-xs font-medium text-red-600" role="alert">{errors.location.message}</p>}
          </div>
        )}

        {current.key === 'details' && (
          <div className="space-y-7">
            <fieldset>
              <legend className="label">Amenities</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {AMENITIES.map((a) => (
                  <Checkbox key={a} label={AMENITY_LABELS[a]} className="text-owner-700" checked={amenities.includes(a)}
                    onChange={(e) => setValue('amenities', e.target.checked ? [...amenities, a] : amenities.filter((x) => x !== a), { shouldDirty: true })} />
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="label">House rules</legend>
              <div className="space-y-2">
                {rules.fields.map((f, i) => (
                  <div key={f.id} className="flex gap-2">
                    <div className="flex-1"><Input aria-label={`Rule ${i + 1}`} placeholder="e.g. Gate closes at 10:30 PM" {...register(`houseRules.${i}.value`)} error={errors.houseRules?.[i]?.value?.message} /></div>
                    <Button type="button" variant="ghost" onClick={() => rules.remove(i)} aria-label={`Remove rule ${i + 1}`}>Remove</Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => rules.append({ value: '' })}>+ Add rule</Button>
              </div>
            </fieldset>
            <fieldset>
              <legend className="label">Additional charges</legend>
              <p className="mb-2 text-xs text-slate-500">E.g. electricity, maintenance or a one-time registration fee. These are shown to seekers before they contact you and added to their estimate.</p>
              <div className="space-y-2">
                {charges.fields.map((f, i) => (
                  <div key={f.id} className="grid grid-cols-[1fr_7rem] gap-2 sm:grid-cols-[1fr_8rem_9rem_auto]">
                    <Input aria-label="Charge label" placeholder="Electricity" {...register(`additionalCharges.${i}.label`)} error={errors.additionalCharges?.[i]?.label?.message} />
                    <Input aria-label="Amount in rupees" type="number" inputMode="numeric" placeholder="₹" {...register(`additionalCharges.${i}.amount`)} error={errors.additionalCharges?.[i]?.amount?.message} />
                    <Select aria-label="Frequency" {...register(`additionalCharges.${i}.frequency`)}><option value="monthly">Monthly</option><option value="one_time">One-time</option></Select>
                    <Button type="button" variant="ghost" onClick={() => charges.remove(i)}>Remove</Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => charges.append({ label: '', amount: '', frequency: 'monthly' })}>+ Add charge</Button>
              </div>
            </fieldset>
          </div>
        )}

        {current.key === 'photos' && (
          <Controller control={control} name="images" render={({ field }) => (
            <PhotoUploader value={field.value} onChange={(v) => setValue('images', v, { shouldDirty: true, shouldValidate: true })} max={LIMITS.propertyImagesMax} label="Property photos" error={errors.images?.message} />
          )} />
        )}

        {current.key === 'rooms' && (
          <div>
            {!propertyId ? <Alert tone="info">Save the property first to add room types.</Alert> : (
              <>
                <p className="mb-4 text-sm text-slate-600">Add each kind of room you offer, with its own rent, deposit, minimum stay, beds and photos.</p>
                <ul className="space-y-3">
                  {rooms.map((r) => (
                    <li key={r._id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-semibold">{r.title} {!r.isActive && <Badge>Hidden</Badge>}</p>
                        <p className="text-sm text-slate-600">{ROOM_CATEGORY_LABELS[r.category]} · {formatINR(r.rentPerMonth)}/mo · Deposit {formatINR(r.securityDeposit)} · Min {r.minDurationMonths} mo · {r.availableBeds}/{r.totalBeds} beds free</p>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => setRoomModal(r)}>Edit</Button>
                        <Button size="sm" variant="ghost" className="text-red-600" onClick={async () => {
                          if (!window.confirm(`Delete "${r.title}"? This cannot be undone.`)) return;
                          await api(`/owner/rooms/${r._id}`, { method: 'DELETE' });
                          qc.invalidateQueries({ queryKey: ['owner-property', propertyId] });
                        }}>Delete</Button>
                      </div>
                    </li>
                  ))}
                </ul>
                {!rooms.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No room types yet.</p>}
                <Button className="mt-4" variant="owner" onClick={() => setRoomModal('new')}>+ Add room type</Button>
              </>
            )}
          </div>
        )}

        {current.key === 'review' && property && (
          <div className="space-y-5 text-sm">
            <dl className="grid gap-4 sm:grid-cols-2">
              <div><dt className="text-slate-500">Name</dt><dd className="font-semibold">{values.name}</dd></div>
              <div><dt className="text-slate-500">For</dt><dd className="font-semibold">{GENDER_LABELS[values.genderPreference]}</dd></div>
              <div className="sm:col-span-2"><dt className="text-slate-500">Address</dt><dd className="font-semibold">{values.address.line1}, {values.address.locality}, {values.address.city}, {values.address.state} {values.address.pincode}</dd></div>
              <div><dt className="text-slate-500">Amenities</dt><dd>{values.amenities.map((a) => AMENITY_LABELS[a]).join(', ') || '—'}</dd></div>
              <div><dt className="text-slate-500">Additional charges</dt><dd>{values.additionalCharges.map((c) => `${c.label} ${formatINR(c.amount)} ${c.frequency === 'monthly' ? '/mo' : 'once'}`).join(', ') || 'None'}</dd></div>
              <div><dt className="text-slate-500">Photos</dt><dd>{values.images.length}</dd></div>
              <div><dt className="text-slate-500">Room types</dt><dd>{rooms.length}</dd></div>
            </dl>
            {(!values.images.length || !rooms.length) && <Alert tone="warn">Add at least one photo and one room type before submitting.</Alert>}
            {property.status === 'approved' ? (
              <Alert tone="success">This listing is approved. {property.isPublished ? 'It is published and visible to seekers.' : <>Publish it from the <Link to="/owner/properties" className="font-semibold underline">properties list</Link> to make it visible.</>}</Alert>
            ) : property.status === 'pending' ? (
              <Alert tone="info">Submitted. An admin is reviewing this listing.</Alert>
            ) : (
              <Button variant="owner" size="lg" onClick={submitForReview} loading={saving} disabled={!values.images.length || !rooms.length || isDirty}>Submit for review</Button>
            )}
            {isDirty && <p className="text-xs text-amber-700">You have unsaved changes. Save them first.</p>}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap justify-between gap-3">
        <Button variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Back</Button>
        <div className="flex gap-2">
          {propertyId && isDirty && <Button variant="outline" onClick={save} loading={saving}>Save changes</Button>}
          {step < STEPS.length - 1 && <Button variant="owner" onClick={next} loading={saving}>{current.key === 'photos' && !propertyId ? 'Save & continue' : 'Next'}</Button>}
        </div>
      </div>

      {roomModal && (
        <RoomForm open onClose={() => setRoomModal(null)} propertyId={propertyId} room={roomModal === 'new' ? null : roomModal}
          onSaved={() => { qc.invalidateQueries({ queryKey: ['owner-property', propertyId] }); toast('Room saved'); }} />
      )}
    </div>
  );
}
