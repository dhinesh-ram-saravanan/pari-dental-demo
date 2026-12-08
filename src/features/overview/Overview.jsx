import { useState } from 'react';
import { fmtS, inr, longDay, today } from '../../core/format.js';
import { go, run, useDb } from '../../core/store.js';
import { doctorNotices } from '../../shared/notices.js';
import { P, caseLine } from '../../shared/patients.js';
import Modal from '../../shared/ui/Modal.jsx';
import Notices from '../../shared/ui/Notices.jsx';
import { KpiTile } from '../../shared/ui/controls.jsx';
import { bal, owing } from '../billing/balance.js';
import { decideApproval } from '../billing/payments.js';
import { callsDue } from '../calendar/followups.js';
import { tq } from '../front-desk/queue.js';
import { invAlerts, invQty, invStatus, nearExp } from '../inventory/inventory.js';
import { LONG_STAY, chairMins, hm, kpis } from './kpi.js';

// The log behind each tile: [column headings, rows of cells]
function kpiLog(db, k) {
  const t = today(), m = t.slice(0, 7), name = (pid) => { const p = P(db, pid); return p ? <a href={'#/patients/' + pid}>{p.name}</a> : ''; };
  const pay = (x) => [fmtS(x.date), name(x.pid), x.mode, inr(x.amount)];
  switch (k) {
    case 'today': return [['Token', 'Patient', 'Arrived', 'In–Out', 'Treatment', 'Status'], tq(db).map((x) => { const v = db.visits.find((y) => y.id === x.visitId); return [x.token, name(x.pid), x.time, x.inTime ? `${x.inTime}–${x.outTime || 'now'}` : 'not yet', (v || db.visits.find((y) => y.pid === x.pid && y.date === t && x.status === 'done'))?.services.map((s) => s.name).join(', ') || '–', { waiting: 'Waiting', in: 'With you', checkout: 'At checkout', done: 'Done' }[x.status]]; })];
    case 'coltoday': return [['Date', 'Patient', 'Mode', 'Amount'], db.payments.filter((x) => x.date === t).map(pay)];
    case 'colmonth': return [['Date', 'Patient', 'Mode', 'Amount'], db.payments.filter((x) => x.date.startsWith(m) && x.date <= t).sort((a, b) => b.date.localeCompare(a.date)).map(pay)];
    case 'dues': return [['Reg No.', 'Patient', 'Category', 'Balance'], owing(db).sort((a, b) => bal(db, b.id) - bal(db, a.id)).map((p) => [p.reg, name(p.id), p.cat === 'o' ? 'Ortho' : 'General', inr(bal(db, p.id))])];
    case 'chair': return [['Patient', 'In', 'Out', 'Duration'], db.visits.filter((v) => v.date === t && v.inTime && v.outTime).map((v) => [name(v.pid), v.inTime, v.outTime, hm(chairMins(v)) + (chairMins(v) > LONG_STAY ? ' (left out of the average)' : '')])];
    case 'ortho': return [['Patient', 'Case', 'Due'], db.cases.filter((c) => c.status === 'open' && c.ortho).map((c) => [name(c.pid), caseLine(c), inr(bal(db, c.pid))])];
    case 'fu': return [['Patient', 'Why', 'Since', 'Status'], callsDue(db).map((e) => [name(e.pid), e.reason, fmtS(e.due), 'To call'])];
    case 'newp': return [['Reg No.', 'Patient', 'Registered', 'Complaint'], db.patients.filter((p) => (p.created || '').startsWith(m) && !p.imported).map((p) => [p.reg, name(p.id), fmtS(p.created), p.complaint || ''])];
    case 'exp': return [['Date', 'Item', 'Category', 'Amount'], db.expenses.filter((e) => e.date.startsWith(m) && e.date <= t).map((e) => [fmtS(e.date), e.item, e.category, inr(e.amount)])];
    default: return [['Item', 'In stock', 'Expiry', 'Status'], invAlerts(db).map((i) => [i.name, `${invQty(i)} ${i.unit}`, nearExp(i) ? fmtS(nearExp(i)) : '–', invStatus(i)[1]])];
  }
}

// The list behind one tile, in a pop-up. Reception opens the 'dues' one from its notices too.
export function KpiLog({ k, onClose }) {
  const db = useDb(), sel = kpis(db).find((x) => x.k === k), [cols, rows] = kpiLog(db, k);
  return (
    <Modal title={`${sel.l} · ${sel.v}`} onClose={onClose} maxWidth={780}>
      <div style={{ maxHeight: '62vh', overflow: 'auto' }} tabIndex={0} role="region" aria-label={sel.l + ' log'}>
        <table className="tbl" style={{ fontSize: 13 }}>
          <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j === r.length - 1 && /^[₹−\d]/.test(String(c)) ? 'num' : undefined}>{c}</td>)}</tr>)}{!rows.length && <tr><td colSpan={cols.length} className="muted">Nothing yet.</td></tr>}</tbody>
        </table>
      </div>
    </Modal>
  );
}

export default function Overview() {
  const db = useDb();
  const [open, setOpen] = useState(null);
  const onAct = (a) => ({ approve: () => run((d) => decideApproval(d, a.arg, true)), keep: () => run((d) => decideApproval(d, a.arg, false)), go: () => go(a.arg), kpi: () => setOpen(a.arg) }[a.do]());
  return (
    <>
      <div className="calm" style={{ maxWidth: 1080 }}>
        <div className="ch"><div><h1>Overview</h1><p className="lede">{longDay()}. Tap a number to see the details.</p></div></div>
        <Notices list={doctorNotices(db)} title="Alerts" onAct={onAct} />
        <div className="kgrid">{kpis(db).map((x) => <KpiTile key={x.k} kpi={x} onOpen={setOpen} />)}</div>
      </div>
      {open && <KpiLog k={open} onClose={() => setOpen(null)} />}
    </>
  );
}
