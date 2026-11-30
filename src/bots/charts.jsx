/*
 * Small SVG/HTML charts for the bot overview. Specs follow the data-viz method: thin marks with
 * 4px rounded data-ends, 2px surface gaps between fills, 2px surface rings on points, hairline
 * solid grids, text in text colours (never the series colour), a legend for 2+ series, hover AND
 * keyboard-focus tooltips, and every value also visible as text so nothing depends on hovering.
 */
import React, { useEffect, useRef, useState } from 'react';

/* ---------------------------------------------------------------- tooltip */
function useTip() {
  const [tip, setTip] = useState(null);
  const wrap = useRef(null);
  const show = (event, value, label) => {
    const box = wrap.current?.getBoundingClientRect();
    const target = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX ?? target.left + target.width / 2) - (box?.left || 0);
    const y = (event.clientY ?? target.top) - (box?.top || 0);
    setTip({ x, y, value, label });
  };
  const hide = () => setTip(null);
  const node = tip && (
    <div className="viz-tip" style={{ left: tip.x, top: tip.y }} role="status">
      <b>{tip.value}</b>{tip.label && <span>{tip.label}</span>}
    </div>
  );
  const bind = (value, label) => ({ onPointerMove: e => show(e, value, label), onPointerLeave: hide, onFocus: e => show(e, value, label), onBlur: hide, tabIndex: 0, 'aria-label': `${label ? `${label}: ` : ''}${value}` });
  return { wrap, node, bind };
}

/* ---------------------------------------------------------------- radar (one series) */
export function Radar({ scores, labelFor = s => s.label }) {
  const { wrap, node, bind } = useTip();
  const size = 300, c = size / 2, r = 104;
  const n = scores.length;
  const at = (i, v) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [c + Math.cos(a) * r * (v / 100), c + Math.sin(a) * r * (v / 100)]; };
  const ring = v => scores.map((_, i) => at(i, v).join(',')).join(' ');
  const shape = scores.map((s, i) => at(i, s.value).join(',')).join(' ');
  return (
    <div className="viz viz-radar" ref={wrap}>
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={scores.map(s => `${labelFor(s)} ${s.value}`).join(', ')}>
        {[25, 50, 75, 100].map(v => <polygon key={v} points={ring(v)} className="viz-grid-line" fill="none" />)}
        {scores.map((_, i) => { const [x, y] = at(i, 100); return <line key={i} x1={c} y1={c} x2={x} y2={y} className="viz-grid-line" />; })}
        <polygon points={shape} className="viz-radar-area" />
        {scores.map((s, i) => {
          const [x, y] = at(i, s.value);
          return (
            <g key={s.key} {...bind(s.value, labelFor(s))} className="viz-hit">
              <circle cx={x} cy={y} r="13" fill="transparent" />
              <circle cx={x} cy={y} r="4.5" className="viz-dot" />
            </g>
          );
        })}
        {scores.map((s, i) => {
          const [x, y] = at(i, 124);
          const anchor = Math.abs(x - c) < 8 ? 'middle' : x > c ? 'start' : 'end';
          return <text key={s.key} x={x} y={y + 4} textAnchor={anchor} className="viz-axis-label">{labelFor(s)}</text>;
        })}
      </svg>
      {node}
    </div>
  );
}

/* ---------------------------------------------------------------- meter list */
export function MeterList({ rows }) {
  return (
    <ul className="viz-meters">
      {rows.map(row => (
        <li key={row.key || row.label}>
          <span className="viz-meter-name">{row.label}{row.hint && <small>{row.hint}</small>}</span>
          <span className="viz-meter-track"><span style={{ width: `${Math.max(2, Math.min(100, (row.value / (row.max || 100)) * 100))}%` }} /></span>
          <b className="viz-meter-value">{row.display ?? row.value}</b>
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------------------- segmented bar (one whole) */
export function SegmentedBar({ parts, tall = false, label }) {
  const { wrap, node, bind } = useTip();
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const shown = parts.filter(p => p.value > 0);
  return (
    <div className="viz" ref={wrap}>
      <div className={`viz-seg ${tall ? 'is-tall' : ''}`} role="img" aria-label={`${label ? `${label}: ` : ''}${parts.map(p => `${p.label} ${p.value}`).join(', ')}`}>
        {shown.map(p => {
          const pct = (p.value / total) * 100;
          return (
            <span key={p.key} className="viz-seg-part" style={{ flexGrow: p.value, background: p.color }} {...bind(`${p.display ?? p.value} · ${Math.round(pct)}%`, p.label)}>
              {tall && pct >= 14 && <em className={p.ink === 'dark' ? 'is-dark' : ''}>{Math.round(pct)}%</em>}
            </span>
          );
        })}
      </div>
      {tall && (
        <ul className="viz-legend">
          {parts.map(p => <li key={p.key}><i style={{ background: p.color }} />{p.label}<span>{p.display ?? p.value}</span></li>)}
        </ul>
      )}
      {node}
    </div>
  );
}

/* ---------------------------------------------------------------- ranked horizontal bars */
export function RankedBars({ rows, max }) {
  const { wrap, node, bind } = useTip();
  const top = max ?? Math.max(1, ...rows.map(r => r.value));
  return (
    <div className="viz" ref={wrap}>
      <ul className="viz-ranked">
        {rows.map(row => (
          <li key={row.key || row.label}>
            <span className="viz-ranked-name" dir={row.dir}>{row.label}</span>
            <span className="viz-ranked-track" {...bind(row.display ?? row.value, row.label)}><span style={{ width: `${Math.max(1.5, (row.value / top) * 100)}%` }} /></span>
            <b>{row.display ?? row.value}</b>
            {row.sub && <small>{row.sub}</small>}
          </li>
        ))}
      </ul>
      {node}
    </div>
  );
}

/* ---------------------------------------------------------------- stacked rows (ordered scale) */
export function StackedRows({ rows, keys }) {
  const { wrap, node, bind } = useTip();
  return (
    <div className="viz" ref={wrap}>
      <ul className="viz-legend viz-legend-top">{keys.map(k => <li key={k.key}><i style={{ background: k.color }} />{k.label}</li>)}</ul>
      <ul className="viz-stacked">
        {rows.map(row => (
          <li key={row.key}>
            <span className="viz-stacked-name">{row.label}{row.sub && <small>{row.sub}</small>}</span>
            <span className="viz-stacked-bar">
              {keys.filter(k => row.values[k.key] > 0).map(k => <span key={k.key} style={{ flexGrow: row.values[k.key], background: k.color }} {...bind(`${row.values[k.key]}%`, `${row.label} · ${k.label}`)} />)}
            </span>
          </li>
        ))}
      </ul>
      {node}
    </div>
  );
}

/* ---------------------------------------------------------------- line chart over time */
function niceTicks(min, max, count = 4) {
  const span = Math.max(1, max - min);
  const step = [10, 20, 25, 50, 100, 200, 250, 500].find(s => span / s <= count) || 1000;
  const ticks = [];
  for (let v = Math.floor(min / step) * step; ; v += step) { ticks.push(v); if (v >= max) break; }
  return ticks;
}

export function LineChart({ series, height = 220, monthLabel = d => d.toLocaleDateString(undefined, { month: 'short' }) }) {
  const box = useRef(null);
  const [width, setWidth] = useState(0); // measured before drawing, so the chart never pushes its card wider
  const [hover, setHover] = useState(null);
  useEffect(() => {
    if (!box.current) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.floor(entry.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const all = series.flatMap(s => s.points);
  if (all.length < 2) return null;
  if (!width) return <div className="viz viz-line" ref={box} style={{ height }} />;
  const xs = all.map(p => p.x.getTime()), ys = all.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const ticks = niceTicks(Math.min(...ys), Math.max(...ys));
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const pad = { l: 44, r: 64, t: 12, b: 26 };
  const sx = t => pad.l + ((t - x0) / Math.max(1, x1 - x0)) * (width - pad.l - pad.r);
  const sy = v => pad.t + (1 - (v - y0) / Math.max(1, y1 - y0)) * (height - pad.t - pad.b);
  const months = [];
  for (let d = new Date(new Date(x0).getFullYear(), new Date(x0).getMonth() + 1, 1); d.getTime() <= x1; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(d);
  const step = Math.ceil(months.length / Math.max(1, Math.floor((width - 120) / 70)));
  const onMove = e => {
    const rect = box.current.getBoundingClientRect();
    const t = x0 + ((e.clientX - rect.left - pad.l) / (width - pad.l - pad.r)) * (x1 - x0);
    const near = series.map(s => {
      const prior = s.points.filter(p => p.x.getTime() <= t);
      return prior.length ? { s, p: prior[prior.length - 1] } : null;
    }).filter(Boolean);
    if (!near.length) { setHover(null); return; }
    const snap = Math.max(...near.map(n => n.p.x.getTime()));
    setHover({ t: snap, rows: near });
  };
  return (
    <div className="viz viz-line" ref={box}>
      {series.length > 1 && <ul className="viz-legend viz-legend-top">{series.map(s => <li key={s.key}><i className="is-line" style={{ background: s.color }} />{s.label}</li>)}</ul>}
      <svg width={width} height={height} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={series.map(s => `${s.label}: ${s.points[0].y} → ${s.points[s.points.length - 1].y}`).join('; ')}>
        {ticks.map(v => <g key={v}><line x1={pad.l} x2={width - pad.r} y1={sy(v)} y2={sy(v)} className="viz-grid-line" /><text x={pad.l - 8} y={sy(v) + 4} textAnchor="end" className="viz-tick">{v}</text></g>)}
        {months.filter((_, i) => i % step === 0).map(d => <text key={d.getTime()} x={sx(d.getTime())} y={height - 6} textAnchor="middle" className="viz-tick">{monthLabel(d)}</text>)}
        {series.map(s => {
          const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x.getTime()).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
          const last = s.points[s.points.length - 1];
          return (
            <g key={s.key}>
              <path d={d} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={sx(last.x.getTime())} cy={sy(last.y)} r="4.5" fill={s.color} className="viz-ring" />
              <text x={sx(last.x.getTime()) + 9} y={sy(last.y) + 4} className="viz-end-label">{last.y}</text>
            </g>
          );
        })}
        {hover && <line x1={sx(hover.t)} x2={sx(hover.t)} y1={pad.t} y2={height - pad.b} className="viz-crosshair" />}
      </svg>
      {hover && (
        <div className="viz-tip" style={{ left: sx(hover.t), top: pad.t }}>
          <span>{hover.rows[0].p.x.toLocaleDateString(document.documentElement.lang || undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          {hover.rows.map(({ s, p }) => <div key={s.key} className="viz-tip-row"><i style={{ background: s.color }} /><b>{p.y}</b><span>{s.label}</span></div>)}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- stat tile */
export function StatTile({ label, value, sub }) {
  return (
    <div className="viz-stat">
      <span className="viz-stat-label">{label}</span>
      <b className="viz-stat-value">{value}</b>
      {sub && <span className="viz-stat-sub">{sub}</span>}
    </div>
  );
}
