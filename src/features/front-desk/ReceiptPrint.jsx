import { fmtS, inr, sum } from '../../core/format.js';
import { P } from '../../shared/patients.js';
import { sheetRows } from '../billing/balance.js';
// Receipt for one visit: what was charged, what was paid, what is carried forward.
export function ReceiptPrint({ db, visit }) {
  const p = P(db, visit.pid), paid = sum(db.payments.filter((x) => x.visitId === visit.id), (x) => x.amount), pays = db.payments.filter((x) => x.visitId === visit.id);
  const before = sheetRows(db, p.id).find((r) => r.id === visit.id), prev = before ? before.balance - visit.total + paid : 0;
  return (
    <div className="pg">
      <h1>PARI DENTAL HOSPITAL</h1>
      <div className="addr">{db.clinic.addr}<br />Clinic: {db.clinic.phone}{db.clinic.mobile ? ` · Mobile: ${db.clinic.mobile}` : ''}</div>
      <p style={{ textAlign: 'center', fontWeight: 700, margin: '4mm 0' }}>RECEIPT</p>
      <div className="pr"><div style={{ flex: 1 }}><span>Name</span> {p.title} {p.name}</div><div><span>Reg. No.</span> {p.reg}</div><div><span>Date</span> {fmtS(visit.date)}</div></div>
      <table className="pt" style={{ marginTop: '4mm' }}>
        <thead><tr><th>Treatment</th><th style={{ width: '28%' }}>Amount</th></tr></thead>
        <tbody>
          {visit.services.map((s, i) => <tr key={i}><td>{s.name}{s.teeth?.length ? ` (${s.teeth.join(', ')})` : ''}{s.step ? ` – ${s.step.toLowerCase()}` : ''}</td><td>{inr(s.price)}</td></tr>)}
          <tr><td>Previous balance</td><td>{inr(prev)}</td></tr>
          <tr><td><b>Total due</b></td><td><b>{inr(prev + visit.total)}</b></td></tr>
          <tr><td>Received{pays.length ? ` (${pays.map((x) => x.mode).join(', ')})` : ''}</td><td>{inr(paid)}</td></tr>
          <tr><td><b>Balance</b></td><td><b>{inr(prev + visit.total - paid)}</b></td></tr>
        </tbody>
      </table>
      <p style={{ marginTop: '20mm', textAlign: 'right' }}>For {db.clinic.name}</p>
    </div>
  );
}
