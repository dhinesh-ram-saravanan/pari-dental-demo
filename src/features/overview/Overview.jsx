import { useState } from 'react';
import { fmtS, inr, longDay, sum, today } from '../../core/format.js';
import { go, run, useDb } from '../../core/store.js';
import { doctorNotices, noteVisible } from '../../shared/notices.js';
import { P } from '../../shared/patients.js';
import Modal from '../../shared/ui/Modal.jsx';
import Notices from '../../shared/ui/Notices.jsx';
import { Segmented } from '../../shared/ui/controls.jsx';
import { bal, owing } from '../billing/balance.js';
import { decideApproval } from '../billing/payments.js';
import { PERIODS, caseMix, inPeriod, kpiNumbers, kpis, patientSplit, periodRange, prevRange } from './kpi.js';
import TrendChart from './TrendChart.jsx';

const link = (db, pid) => { const p = P(db, pid); return p ? <a href={'#/patients/' + pid}>{p.name}</a> : ''; };

// The list behind each money card, for the period: [column headings, rows of cells]
function kpiLog(db, k, per) {
  const name = (pid) => link(db, pid);
  switch (k) {
    case 'col': return [['Date', 'Patient', 'Mode', 'Amount'], db.payments.filter((x) => inPeriod(x.date, per)).sort((a, b) => b.date.localeCompare(a.date)).map((x) => [fmtS(x.date), name(x.pid), x.mode, inr(x.amount)])];
    case 'exp': return [['Date', 'Item', 'Category', 'Amount'], db.expenses.filter((e) => inPeriod(e.date, per)).sort((a, b) => b.date.localeCompare(a.date)).map((e) => [fmtS(e.date), e.item, e.category, inr(e.amount)])];
    default: return [['Reg No.', 'Patient', 'Category', 'Balance'], owing(db).sort((a, b) => bal(db, b.id) - bal(db, a.id)).map((p) => [p.reg, name(p.id), p.cat === 'o' ? 'Ortho' : 'General', inr(bal(db, p.id))])];
  }
}

function ListPopup({ title, region, cols, rows, onClose }) {
  return (
    <Modal title={title} onClose={onClose} maxWidth={780}>
      <div style={{ maxHeight: '62vh', overflow: 'auto' }} tabIndex={0} role="region" aria-label={region}>
        <table className="tbl" style={{ fontSize: 13 }}>
          <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j === r.length - 1 && /^[₹−\d]/.test(String(c)) ? 'num' : undefined}>{c}</td>)}</tr>)}{!rows.length && <tr><td colSpan={cols.length} className="muted">Nothing yet.</td></tr>}</tbody>
        </table>
      </div>
    </Modal>
  );
}

// The list behind one card, in a pop-up. Reception opens the 'dues' one from its notices too.
export function KpiLog({ k, onClose, period = periodRange('month') }) {
  const db = useDb(), sel = kpis(db, period).find((x) => x.k === k), [cols, rows] = kpiLog(db, k, period);
  return <ListPopup title={`${sel.l} · ${sel.v}`} region={sel.l + ' log'} cols={cols} rows={rows} onClose={onClose} />;
}

// The patients behind one line of "What the clinic sees most".
function MixLog({ row, per, onClose }) {
  const db = useDb(), mine = (v, x) => v.pid === x && inPeriod(v.date, per);
  const rows = row.pids.map((pid) => {
    const vs = db.visits.filter((v) => mine(v, pid)), lines = vs.flatMap((v) => v.services.filter((s) => (row.name === 'Other' ? !db.services.some((y) => y.name === s.name && !y.other && !y.byDoctor) : s.name === row.name)).map((s) => ({ ...s, date: v.date })));
    return { pid, n: lines.length, billed: sum(lines, (s) => s.price), last: lines.reduce((m, s) => (s.date > m ? s.date : m), ''), what: [...new Set(lines.map((s) => s.name))].join(', ') };
  }).sort((a, b) => b.n - a.n || b.last.localeCompare(a.last));
  const cols = row.name === 'Other' ? ['Patient', 'Treatment', 'Visits', 'Last visit', 'Billed'] : ['Patient', 'Visits', 'Last visit', 'Billed'];
  return <ListPopup title={`${row.name} · ${per.label}`} region={`Patients for ${row.name}`} cols={cols} rows={rows.map((r) => [link(db, r.pid), ...(row.name === 'Other' ? [r.what] : []), r.n, fmtS(r.last), inr(r.billed)])} onClose={onClose} />;
}

// Patients seen in the period: who is still under treatment, and who is new. Each count opens its patients.
function PatientsPop({ per, onClose }) {
  const db = useDb(), sp = patientSplit(db, per), [list, setList] = useState(null);
  if (list) {
    const last = (pid) => db.visits.reduce((m, v) => (v.pid === pid && v.date > m ? v.date : m), '');
    return <ListPopup title={`${list.t} · ${list.pids.length}`} region={list.t} cols={['Reg No.', 'Patient', 'Last visit', 'Due']} rows={list.pids.map((pid) => [P(db, pid)?.reg, link(db, pid), last(pid) ? fmtS(last(pid)) : '–', inr(bal(db, pid))])} onClose={() => setList(null)} />;
  }
  const n = (t, pids) => <button type="button" className="cnt" onClick={() => setList({ t, pids })}>{pids.length}</button>;
  return (
    <Modal title={`Patients · ${per.label} · ${sp.seen.length} seen`} onClose={onClose} maxWidth={560}>
      <table className="tbl pats">
        <thead><tr><th>Patients seen</th><th className="num">Under treatment now</th><th className="num">Not under treatment</th></tr></thead>
        <tbody>
          <tr><th scope="row">Ortho</th><td className="num">{n('Ortho · under treatment now', sp.ortho.now)}</td><td className="num">{n('Ortho · finished or stopped', sp.ortho.not)}</td></tr>
          <tr><th scope="row">General</th><td className="num">{n('General · treatment still to do', sp.general.now)}</td><td className="num">{n('General · nothing left to do', sp.general.not)}</td></tr>
        </tbody>
        <tfoot><tr><th scope="row">New patients</th><td className="num">{n(`New patients · ${per.label}`, sp.newp)}</td><td /></tr></tfoot>
      </table>
      <p className="sm muted">Ortho “not under treatment” means braces finished or stopped. General “under treatment” means planned work is not done yet, including sittings under way. Tap a number to see the patients.</p>
    </Modal>
  );
}

function Card({ kpi, onOpen }) {
  return (
    <button type="button" className={'kpi' + (kpi.tone ? ' k-' + kpi.tone : '')} onClick={() => onOpen(kpi.k)}>
      <span className="kl">{kpi.l}</span><span className="kv">{kpi.v}</span>{kpi.s.map((x) => <span key={x} className="ks">{x}</span>)}
    </button>
  );
}

const pl = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
// ▲ 20% / ▼ 15% against the period before; "new" when there was none then.
function Change({ pct, now }) {
  if (pct === null) return <span className="chg muted">{now ? 'new' : '–'}</span>;
  if (pct === 0) return <span className="chg muted">no change</span>;
  const up = pct > 0;
  return <span className={'chg ' + (up ? 'up' : 'down')}><span aria-hidden="true">{up ? '▲' : '▼'}</span><span className="vh">{up ? 'up' : 'down'}</span> {Math.abs(pct)}%</span>;
}

function CaseMix({ db, per, onOpen }) {
  const m = caseMix(db, per), prev = prevRange(per);
  return (
    <section className="mix" aria-labelledby="mix-h">
      <h2 id="mix-h">What the clinic sees most <span className="muted">· {per.label}</span></h2>
      <p className="sm muted">Treatments done, by the services on the prescription pad. Each sitting counts as a visit. Change is against {prev.label}. Tap a service to see its patients.</p>
      {m.list.length ? (
        <>
          <div className="mix-scroll" tabIndex={0} role="region" aria-label="What the clinic sees most, table">
            <table className="mixt">
              <thead><tr><th>Service</th><th className="num">Visits</th><th className="num">Patients</th><th>Share</th><th className="num">Billed</th><th className="num">vs before</th></tr></thead>
              <tbody>{m.list.map((r) => (
                <tr key={r.name} onClick={() => onOpen(r)}>
                  <th scope="row"><button type="button" onClick={(e) => { e.stopPropagation(); onOpen(r); }}>{r.name}</button></th>
                  <td className="num">{r.visits}</td><td className="num">{r.patients}</td>
                  <td><span className="share"><span className="bar"><i style={{ width: Math.max(2, r.share) + '%' }} /></span><span className="num">{r.share}%</span></span></td>
                  <td className="num">{inr(r.billed)}</td><td className="num"><Change pct={r.change} now={r.visits} /></td>
                </tr>
              ))}</tbody>
              <tfoot><tr><th scope="row">Total</th><td className="num">{m.total}</td><td className="num">{m.patients}</td><td><span className="share"><span className="bar" /><span className="num">100%</span></span></td><td className="num">{inr(m.billed)}</td><td className="num"><Change pct={m.change} now={m.total} /></td></tr></tfoot>
            </table>
          </div>
          <p className="split">General {m.general}% · Orthodontics {m.ortho}% · {pl(m.total, 'visit')} in all</p>
        </>
      ) : <p className="muted">No treatments in this period.</p>}
    </section>
  );
}

const Bell = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>;

export default function Overview() {
  const db = useDb();
  const [open, setOpen] = useState(null), [mix, setMix] = useState(null), [bell, setBell] = useState(false);
  const [f, setF] = useState({ key: 'month', from: '', to: '' }), per = periodRange(f.key, today(), f.from, f.to);
  const fu = kpiNumbers(db, per).followUpsDue;
  const notes = [...doctorNotices(db), ...(fu ? [{ k: `dfu:${today()}:${fu}`, tone: 'info', text: `${fu} follow-up${fu === 1 ? '' : 's'} due today`, act: { label: 'Call list', do: 'go', arg: '/calendar' } }] : [])], count = notes.filter((n) => n.nodismiss || noteVisible(db, n.k)).length;
  const onAct = (a) => ({ approve: () => run((d) => decideApproval(d, a.arg, true)), keep: () => run((d) => decideApproval(d, a.arg, false)), go: () => go(a.arg), kpi: () => { setBell(false); setOpen(a.arg); } }[a.do]());
  const pick = (key) => setF((x) => ({ key, from: x.from || per.from, to: x.to || per.to }));
  return (
    <>
      <div className="calm" style={{ maxWidth: 1080 }}>
        <div className="ch">
          <div><h1>Overview</h1><p className="lede">{longDay()}. Tap a number to see the details.</p></div>
          <button type="button" className="bell" aria-label={`Notifications, ${count}`} onClick={() => setBell(true)}><Bell />{count > 0 && <b>{count}</b>}</button>
        </div>
        <div className="ov-filter">
          <Segmented label="Period" value={f.key} options={PERIODS} onChange={pick} />
          {f.key === 'custom' && <span className="ov-dates">
            <label>From <input type="date" value={per.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
            <label>To <input type="date" value={per.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
          </span>}
        </div>
        <div className="kgrid">{kpis(db, per).map((x) => <Card key={x.k} kpi={x} onOpen={setOpen} />)}</div>
        <TrendChart db={db} />
        <CaseMix db={db} per={per} onOpen={setMix} />
      </div>
      {open === 'pat' ? <PatientsPop per={per} onClose={() => setOpen(null)} /> : open && <KpiLog k={open} period={per} onClose={() => setOpen(null)} />}
      {mix && <MixLog row={mix} per={per} onClose={() => setMix(null)} />}
      {bell && <Modal title="Notifications" onClose={() => setBell(false)} maxWidth={720}>
        {notes.length ? <Notices list={notes} title="Alerts" onAct={onAct} /> : <p className="muted">Nothing needs your attention.</p>}
      </Modal>}
    </>
  );
}
