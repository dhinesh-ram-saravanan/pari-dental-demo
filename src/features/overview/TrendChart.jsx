import { useEffect, useRef, useState } from 'react';
import { Segmented } from '../../shared/ui/controls.jsx';
import { monthlySeries } from './kpi.js';

// "Treatments by month": stacked bars, last 12 months, top five pad services + Other. Plain SVG.
// Colours follow the service (slot by rank in the 12 months), so hiding one never repaints the rest.
const H = 260, L = 30, B = 30, T = 22, R = 4;
const mName = (ym, long) => new Date(ym + '-15T00:00:00').toLocaleString('en-IN', long ? { month: 'long', year: 'numeric' } : { month: 'short' }).slice(0, long ? 99 : 3);
// whole-number gridlines, about four of them: step 1, 2, 5, 10, 20, 50 …
const niceStep = (max) => { const raw = Math.max(1, max / 4), mag = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw); };

export default function TrendChart({ db }) {
  const box = useRef(null), [W, setW] = useState(720);
  const { months, series } = monthlySeries(db), [off, setOff] = useState(() => new Set()), [hover, setHover] = useState(null), [view, setView] = useState('chart');
  const color = (x) => (x.name === 'Other' ? 'var(--tr-other)' : `var(--tr${series.indexOf(x) + 1})`);
  const shown = series.filter((x) => !off.has(x.name)), tot = (i) => shown.reduce((a, x) => a + x.counts[i], 0);
  const max = Math.max(1, ...months.map((_, i) => tot(i))), step = niceStep(max), top = step * Math.ceil(max / step), y = (v) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L - R) / months.length, bw = Math.min(28, slot * 0.6), ticks = Array.from({ length: top / step + 1 }, (_, k) => k * step);
  const toggle = (n) => setOff((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; });
  const sum = (x) => x.counts.reduce((p, k) => p + k, 0), all = series.reduce((a, x) => a + sum(x), 0);
  useEffect(() => { const el = box.current; if (!el) return undefined; const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.round(e.contentRect.width)))); ro.observe(el); return () => ro.disconnect(); }, [view, all]); // drawn at the real width, so text stays readable on a phone
  const table = (
    <table className="tbl trend-tbl">
      <caption className="vh">Treatments by month, visits per service</caption>
      <thead><tr><th>Month</th>{series.map((x) => <th key={x.name} className="num">{x.name}</th>)}<th className="num">Total</th></tr></thead>
      <tbody>{months.map((m, i) => <tr key={m}><th scope="row">{mName(m, true)}</th>{series.map((x) => <td key={x.name} className="num">{x.counts[i]}</td>)}<td className="num">{series.reduce((a, x) => a + x.counts[i], 0)}</td></tr>)}</tbody>
    </table>
  );
  return (
    <section className="trend" aria-labelledby="trend-h">
      <div className="trend-head">
        <div><h2 id="trend-h">Treatments by month</h2><p className="sm muted">Visits per service · {mName(months[0], true)} – {mName(months.at(-1), true)} · {all} in all</p></div>
        <Segmented label="Show as" value={view} options={[['chart', 'Chart'], ['table', 'Table']]} onChange={setView} />
      </div>
      {!all ? <p className="muted">No treatments in the last 12 months.</p> : view === 'table' ? (
        <div className="trend-scroll" tabIndex={0} role="region" aria-label="Treatments by month, table">{table}</div>
      ) : (
        <>
          <div className="trend-legend" role="group" aria-label="Services shown. Tap one to hide or show it.">
            {series.map((x) => <button key={x.name} type="button" aria-pressed={!off.has(x.name)} onClick={() => toggle(x.name)}><i style={{ background: color(x) }} />{x.name}<em>{sum(x)}</em></button>)}
          </div>
          <div className="trend-plot" ref={box}>
              <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Stacked bars of visits per month from ${mName(months[0], true)} to ${mName(months.at(-1), true)}. Choose Table to read the numbers.`} onMouseLeave={() => setHover(null)}>
                {hover !== null && <rect className="band" x={L + slot * hover} width={slot} y={T - 18} height={H - T - B + 18} />}
                {ticks.map((v) => <g key={v} className={v ? 'ax' : 'ax base'}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text x={L - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
                {months.map((m, i) => {
                  const cx = L + slot * (i + 0.5); let acc = 0;
                  return (
                    <g key={m}>
                      {shown.map((x) => {
                        const v = x.counts[i]; if (!v) return null;
                        const y0 = y(acc), y1 = y(acc + v); acc += v;
                        return <rect key={x.name} x={cx - bw / 2} width={bw} y={y1} height={Math.max(1, y0 - y1 - (acc - v > 0 ? 2 : 0))} fill={color(x)} />;
                      })}
                      {tot(i) > 0 && <text className="tot" x={cx} y={y(tot(i)) - 6} textAnchor="middle">{tot(i)}</text>}
                      <text className="mo" x={cx} y={H - B + 16} textAnchor="middle">{mName(m)}</text>
                      {(i === 0 || m.endsWith('-01')) && <text className="yr" x={cx} y={H - 1} textAnchor="middle">{m.slice(0, 4)}</text>}
                      <rect className="hit" x={cx - slot / 2} width={slot} y={T} height={H - T} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
                    </g>
                  );
                })}
              </svg>
              {hover !== null && (
                <div className={'trend-tip' + (hover > 8 ? ' left' : '')} style={{ left: `${((L + slot * (hover + 0.5)) / W) * 100}%` }} aria-hidden="true">
                  <b>{mName(months[hover], true)}</b>
                  {[...shown].reverse().filter((x) => x.counts[hover]).map((x) => <span key={x.name}><i style={{ background: color(x) }} />{x.name}<em>{x.counts[hover]}</em></span>)}
                  <span className="tt"><i />Total<em>{tot(hover)}</em></span>
                </div>
              )}
          </div>
          <div className="vh">{table}</div>
        </>
      )}
    </section>
  );
}
