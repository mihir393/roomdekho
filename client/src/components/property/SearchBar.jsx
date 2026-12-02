import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';

/** City / area / locality search with suggestions from live listings. Keyboard accessible combobox. */
export function SearchBar({ initial = '', onSubmit, size = 'lg', extraParams = {} }) {
  const [value, setValue] = useState(initial);
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const navigate = useNavigate();
  const listId = useId();
  const boxRef = useRef(null);

  useEffect(() => setValue(initial), [initial]);
  useEffect(() => {
    if (value.trim().length < 2) { setItems([]); return undefined; }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api('/properties/suggestions', { params: { q: value.trim() }, signal: ctrl.signal }).then((r) => setItems(r.items)).catch(() => {});
    }, 180);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [value]);
  useEffect(() => {
    const close = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const go = (params) => {
    setOpen(false);
    if (onSubmit) return onSubmit(params);
    const sp = new URLSearchParams({ ...extraParams, ...params });
    for (const [k, v] of [...sp.entries()]) if (!v) sp.delete(k);
    navigate(`/search?${sp.toString()}`);
  };
  const choose = (s) => {
    if (s.type === 'property') { navigate(`/pg/${s.slug}`); return; }
    setValue(s.label);
    go(s.type === 'city' ? { city: s.city, locality: '', q: '' } : { locality: s.locality, city: s.city, q: '' });
  };
  const submit = (e) => {
    e.preventDefault();
    if (active >= 0 && items[active]) return choose(items[active]);
    return go({ q: value.trim(), city: '', locality: '' });
  };
  const onKey = (e) => {
    if (!open || !items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % items.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + items.length) % items.length); }
    if (e.key === 'Escape') setOpen(false);
  };
  const big = size === 'lg';
  return (
    <form onSubmit={submit} className="relative w-full" ref={boxRef} role="search">
      <div className={`flex items-center gap-2 rounded-full border border-slate-300 bg-white shadow-card ${big ? 'p-2 pl-6' : 'p-1.5 pl-4'}`}>
        <label htmlFor={`${listId}-input`} className="sr-only">Search by city, area or locality</label>
        <svg className="h-5 w-5 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input
          id={`${listId}-input`} value={value} autoComplete="off"
          onChange={(e) => { setValue(e.target.value); setOpen(true); setActive(-1); }}
          onFocus={() => setOpen(true)} onKeyDown={onKey}
          placeholder="Search city, area or locality (e.g. Sector 32, Koramangala)"
          role="combobox" aria-expanded={open && items.length > 0} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-slate-400 ${big ? 'py-2 text-base' : 'py-1.5 text-sm'}`}
        />
        <button type="submit" className={`shrink-0 rounded-full bg-brand-500 font-semibold text-white hover:bg-brand-600 ${big ? 'px-6 py-3' : 'px-4 py-2 text-sm'}`}>Search</button>
      </div>
      {open && items.length > 0 && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white py-2 text-left shadow-lift">
          {items.map((s, i) => (
            <li key={`${s.type}-${s.label}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); choose(s); }}
              className={`flex cursor-pointer items-center gap-3 px-5 py-2.5 ${i === active ? 'bg-slate-100' : 'hover:bg-slate-50'}`}>
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-base" aria-hidden="true">{s.type === 'property' ? '🏠' : s.type === 'city' ? '🏙️' : '📍'}</span>
              <span>
                <span className="block text-sm font-medium text-slate-900">{s.label}</span>
                <span className="block text-xs text-slate-500">{s.type === 'property' ? s.sub : s.type === 'city' ? 'City' : 'Area / locality'}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
