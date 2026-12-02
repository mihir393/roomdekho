import { useState } from 'react';

/**
 * Small single-series daily bar chart with a hover/focus tooltip.
 * Two measures are shown as two charts (small multiples), never on a dual axis.
 */
export function DailyBars({ title, data, field, color = '#6366f1' }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map((d) => d[field]));
  const total = data.reduce((s, d) => s + d[field], 0);
  const W = 600; const H = 140; const gap = 2;
  const bw = W / data.length - gap;
  const fmt = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  const ticks = [0, Math.ceil(max / 2), max];
  return (
    <figure className="rounded-2xl border border-slate-200 bg-white p-5">
      <figcaption className="flex items-baseline justify-between">
        <span className="font-semibold text-slate-900">{title}</span>
        <span className="text-sm text-slate-500">{total} in 30 days</span>
      </figcaption>
      <div className="relative mt-4">
        <svg viewBox={`0 0 ${W} ${H + 20}`} className="h-44 w-full" role="img" aria-label={`${title}: ${total} over the last 30 days`} preserveAspectRatio="none">
          {ticks.map((t) => (
            <line key={t} x1="0" x2={W} y1={H - (t / max) * H} y2={H - (t / max) * H} stroke="#e2e8f0" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {data.map((d, i) => {
            const h = (d[field] / max) * H;
            const x = i * (bw + gap);
            return (
              <g key={d.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${fmt(d.date)}: ${d[field]}`}>
                <rect x={x} y="0" width={bw + gap} height={H} fill="transparent" />
                {d[field] > 0 && <rect x={x} y={H - h} width={bw} height={h} rx="2" fill={color} opacity={hover === null || hover === i ? 1 : 0.45} />}
              </g>
            );
          })}
        </svg>
        <div className="flex justify-between text-[11px] text-slate-500"><span>{fmt(data[0].date)}</span><span>{fmt(data[data.length - 1].date)}</span></div>
        {hover !== null && (
          <div className="pointer-events-none absolute -top-2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lift"
            style={{ left: `clamp(0px, calc(${((hover + 0.5) / data.length) * 100}% - 48px), calc(100% - 96px))` }}>
            <p className="font-semibold">{fmt(data[hover].date)}</p>
            <p>{data[hover][field]} {title.toLowerCase()}</p>
          </div>
        )}
      </div>
      <details className="mt-2 text-xs text-slate-500">
        <summary className="cursor-pointer">Show as table</summary>
        <table className="mt-2 w-full">
          <tbody>{data.filter((d) => d[field]).map((d) => <tr key={d.date}><td>{fmt(d.date)}</td><td className="text-right tabular-nums">{d[field]}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
