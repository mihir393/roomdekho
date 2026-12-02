import { forwardRef, useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';

const cx = (...c) => c.filter(Boolean).join(' ');
export { cx };

const VARIANTS = {
  primary: 'bg-brand-500 text-white hover:bg-brand-600 shadow-sm',
  owner: 'bg-owner-600 text-white hover:bg-owner-700 shadow-sm',
  admin: 'bg-admin-600 text-white hover:bg-admin-500 shadow-sm',
  dark: 'bg-slate-900 text-white hover:bg-slate-800',
  outline: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
  ghost: 'text-slate-700 hover:bg-slate-100',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  whatsapp: 'bg-[#1a9e4f] text-white hover:bg-[#168a45] shadow-sm',
};
const SIZES = { sm: 'px-3 py-1.5 text-sm', md: 'px-4 py-2.5 text-sm', lg: 'px-6 py-3 text-base' };

export const Button = forwardRef(function Button({ variant = 'primary', size = 'md', loading, className, children, to, ...props }, ref) {
  const cls = cx('inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition disabled:cursor-not-allowed disabled:opacity-60', VARIANTS[variant], SIZES[size], className);
  if (to) return <Link ref={ref} to={to} className={cls} {...props}>{children}</Link>;
  return (
    <button ref={ref} className={cls} disabled={loading || props.disabled} {...props}>
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  );
});

export function Spinner({ className = 'h-5 w-5' }) {
  return (
    <svg className={cx('animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
      <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Field({ label, error, hint, children, id, required }) {
  return (
    <div>
      {label && <label htmlFor={id} className="label">{label}{required && <span className="text-red-600"> *</span>}</label>}
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs font-medium text-red-600" role="alert">{error}</p>}
    </div>
  );
}

export const Input = forwardRef(function Input({ label, error, hint, className, required, ...props }, ref) {
  const autoId = useId();
  const id = props.id || autoId;
  return (
    <Field label={label} error={error} hint={hint} id={id} required={required}>
      <input ref={ref} id={id} aria-invalid={Boolean(error)} className={cx('input', error && 'input-error', className)} {...props} />
    </Field>
  );
});

export const Textarea = forwardRef(function Textarea({ label, error, hint, className, ...props }, ref) {
  const autoId = useId();
  const id = props.id || autoId;
  return (
    <Field label={label} error={error} hint={hint} id={id}>
      <textarea ref={ref} id={id} aria-invalid={Boolean(error)} className={cx('input min-h-[96px]', error && 'input-error', className)} {...props} />
    </Field>
  );
});

export const Select = forwardRef(function Select({ label, error, hint, className, children, ...props }, ref) {
  const autoId = useId();
  const id = props.id || autoId;
  return (
    <Field label={label} error={error} hint={hint} id={id}>
      <select ref={ref} id={id} aria-invalid={Boolean(error)} className={cx('input pr-8', error && 'input-error', className)} {...props}>{children}</select>
    </Field>
  );
});

const BADGE = {
  gray: 'bg-slate-100 text-slate-700', green: 'bg-emerald-100 text-emerald-800', red: 'bg-red-100 text-red-700',
  amber: 'bg-amber-100 text-amber-800', blue: 'bg-sky-100 text-sky-800', brand: 'bg-brand-50 text-brand-700',
  violet: 'bg-violet-100 text-violet-800', dark: 'bg-slate-800 text-white',
};
export function Badge({ color = 'gray', children, className }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', BADGE[color], className)}>{children}</span>;
}

export function Skeleton({ className }) {
  return <div className={cx('animate-pulse rounded-lg bg-slate-200/80', className)} aria-hidden="true" />;
}

export function EmptyState({ title, message, action, icon = '🏠' }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 px-6 py-14 text-center">
      <div className="mb-3 text-4xl" aria-hidden="true">{icon}</div>
      <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
      {message && <p className="mt-1 max-w-md text-sm text-slate-600">{message}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8 text-center" role="alert">
      <p className="font-semibold text-red-800">We couldn't load this right now.</p>
      <p className="mt-1 text-sm text-red-700">{error?.message || 'Please check your connection and try again.'}</p>
      {onRetry && <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Alert({ tone = 'info', title, children, className }) {
  const tones = {
    info: 'border-sky-200 bg-sky-50 text-sky-900', warn: 'border-amber-200 bg-amber-50 text-amber-900',
    error: 'border-red-200 bg-red-50 text-red-900', success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  };
  return (
    <div className={cx('rounded-xl border px-4 py-3 text-sm', tones[tone], className)} role={tone === 'error' ? 'alert' : 'status'}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => ref.current?.querySelector('input,textarea,select,button')?.focus(), 0);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl', xl: 'max-w-5xl' };
  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cx('max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-lift sm:rounded-2xl', widths[size])}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Close">
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path d="M6.3 5 5 6.3 8.7 10 5 13.7 6.3 15 10 11.3 13.7 15 15 13.7 11.3 10 15 6.3 13.7 5 10 8.7z" /></svg>
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Pagination({ page, pages, onChange }) {
  if (!pages || pages <= 1) return null;
  return (
    <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</Button>
      <span className="px-2 text-sm text-slate-600">Page {page} of {pages}</span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</Button>
    </nav>
  );
}

export function StatCard({ label, value, sub, tone = 'slate', dark }) {
  return (
    <div className={cx('rounded-2xl p-5', dark ? 'border border-slate-700 bg-slate-800' : 'border border-slate-200 bg-white')}>
      <p className={cx('text-sm font-medium', dark ? 'text-slate-400' : 'text-slate-500')}>{label}</p>
      <p className={cx('mt-1 text-3xl font-bold tabular-nums', dark ? 'text-white' : 'text-slate-900')}>{value}</p>
      {sub && <p className={cx('mt-1 text-xs', dark ? 'text-slate-400' : 'text-slate-500', tone)}>{sub}</p>}
    </div>
  );
}

export const Checkbox = forwardRef(function Checkbox({ label, className, ...props }, ref) {
  return (
    <label className={cx('inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700', className)}>
      <input ref={ref} type="checkbox" className="h-4 w-4 rounded border-slate-300 accent-current" {...props} />
      <span className="text-slate-700">{label}</span>
    </label>
  );
});
