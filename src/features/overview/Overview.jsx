import { useState } from 'react';
import { fmtS, inr, longDay, sum, today } from '../../core/format.js';
import { go, run, useDb } from '../../core/store.js';
import { doctorNotices, noteVisible } from '../../shared/notices.js';
import { P, caseLine } from '../../shared/patients.js';
import Modal from '../../shared/ui/Modal.jsx';
import Notices from '../../shared/ui/Notices.jsx';
import { Segmented } from '../../shared/ui/controls.jsx';
import { bal, owing } from '../billing/balance.js';
import { decideApproval } from '../billing/payments.js';
import { tq } from '../front-desk/queue.js';
import { invAlerts, invQty, invStatus, nearExp } from '../inventory/inventory.js';
import { PERIODS, caseMix, inPeriod, kpis, orthoCases, periodRange } from './kpi.js';

const link = (db, pid) => { const p = P(db, pid); return p ? <a href={'#/patients/' + pid}>{p.name}</a> : ''; };

// The list behind each card, for the period: [column headings, rows of cells]
function kpiLog(db, k, per) {
  const t = today(), name = (pid) => link(db, pid);
  const pay = (x) => [fmtS(x.date), name(x.pid), x.mode, inr(x.amount)];
  switch (k) {
    case 'today': return [['Token', 'Patient', 'In–Out', 'Treatment', 'Status', 'Paid'], tq(db).map((x) => { const v = db.visits.find((y) => y.id === x.visitId) || db.visits.find((y) => y.pid === x.pid && y.date === t && x.status === 'done'); return [x.token, name(x.pid), x.inTime ? `${x.inTime}–${x.outTime || 'now'}` : 'not yet', v?.services.map((s) => s.name).join(', ') || '–', { waiting: 'Waiting', in: 'With you', checkout: 'At checkout', done: 'Done' }[x.status], inr(sum(db.payments.filter((p) => p.date === t && p.pid === x.pid), (p) => p.amount))]; })];
    case 'col': return [['Date', 'Patient', 'Mode', 'Amount'], db.payments.filter((x) => inPeriod(x.date, per)).sort((a, b) => b.date.localeCompare(a.date)).map(pay)];
    case 'exp': return [['Date', 'Item', 'Category', 'Amount'], db.expenses.filter((e) => inPeriod(e.date, per)).sort((a, b) => b.date.localeCompare(a.date)).map((e) => [fmtS(e.date), e.item, e.category, inr(e.amount)])];
    case 'dues': return [['Reg No.', 'Patient', 'Category', 'Balance'], owing(db).sort((a, b) => bal(db, b.id) - bal(db, a.id)).map((p) => [p.reg, name(p.id), p.cat === 'o' ? 'Ortho' : 'General', inr(bal(db, p.id))])];
    case 'newp': return [['Reg No.', 'Patient', 'Registered', 'Complaint'], db.patients.filter((p) => inPeriod(p.created, per) && !p.imported).map((p) => [p.reg, name(p.id), fmtS(p.created), p.complaint || ''])];
    case 'ortho': {
      const o = orthoCases(db, per), state = (c) => [o.finished.includes(c) && `Finished · ${per.label}`, o.started.includes(c) && `Started · ${per.label}`, c.status === 'open' && 'Under treatment'].filter(Boolean).join(' · ');
      return [['Patient', 'Case', 'Status', 'Due'], [...new Set([...o.active, ...o.started, ...o.finished])].map((c) => [name(c.pid), caseLine(c), state(c), inr(bal(db, c.pid))])];
    }
    default: return [['Item', 'In stock', 'Expiry', 'Status'], invAlerts(db).map((i) => [i.name, `${invQty(i)} ${i.unit}`, nearExp(i) ? fmtS(nearExp(i)) : '–', invStatus(i)[1]])];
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

function Card({ kpi, onOpen }) {
  return (
    <button type="button" className={'kpi' + (kpi.tone ? ' k-' + kpi.tone : '')} onClick={() => onOpen(kpi.k)}>
      <span className="kl">{kpi.l}</span><span className="kv">{kpi.v}</span>{kpi.s.map((x) => <span key={x} className="ks">{x}</span>)}
    </button>
  );
}

function CaseMix({ db, per, onOpen }) {
  const m = caseMix(db, per), top = m.list[0]?.visits || 1, pl = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  return (
    <section className="mix" aria-labelledby="mix-h">
      <h2 id="mix-h">What the clinic sees most <span className="muted">· {per.label}</span></h2>
      <p className="sm muted">Treatments done, by the services on the prescription pad. Tap one to see its patients.</p>
      {m.list.length ? (
        <>
          <ul>{m.list.map((r) => (
            <li key={r.name}><button type="button" onClick={() => onOpen(r)}>
              <span className="nm">{r.name}</span>
              <span className="bar"><i style={{ width: Math.max(2, (r.visits * 100) / top) + '%' }} /></span>
              <span className="num"><b>{r.share}%</b> {pl(r.visits, 'visit')} · {pl(r.patients, 'patient')} · {inr(r.billed)}</span>
            </button></li>
          ))}</ul>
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
  const notes = doctorNotices(db), count = notes.filter((n) => n.nodismiss || noteVisible(db, n.k)).length;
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
        <CaseMix db={db} per={per} onOpen={setMix} />
      </div>
      {open && <KpiLog k={open} period={per} onClose={() => setOpen(null)} />}
      {mix && <MixLog row={mix} per={per} onClose={() => setMix(null)} />}
      {bell && <Modal title="Notifications" onClose={() => setBell(false)} maxWidth={720}>
        {notes.length ? <Notices list={notes} title="Alerts" onAct={onAct} /> : <p className="muted">Nothing needs your attention.</p>}
      </Modal>}
    </>
  );
}
