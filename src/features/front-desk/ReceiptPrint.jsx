import { fmtS, inr, sum } from '../../core/format.js';
import { P } from '../../shared/patients.js';
import { sheetRows } from '../billing/balance.js';
// The stored step stays 'Measurement taken' (other code reads it); the clinic says "impression taken".
export const stepText = (step) => (step === 'Measurement taken' ? 'impression taken' : step.toLowerCase());
// Receipt for one visit: what was charged, what was paid, what is carried forward.
export function ReceiptPrint({ db, visit }) {
  const p = P(db, visit.pid), paid = sum(db.payments.filter((x) => x.visitId === visit.id), (x) => x.amount), pays = db.payments.filter((x) => x.visitId === visit.id);
  const before = sheetRows(db, p.id).find((r) => r.id === visit.id), prev = before ? before.balance - visit.total + paid : 0;
  return (
    // On the clinic letterhead, like the case sheet and reports: the text sits between its printed header and footer.
    <div className="rpage">
      <div className="rdoc lpage onhead">
        <img className="sheetbg" src="/letterhead.jpg" alt="" />
        <div className="lbody">
          <h2 style={{ textAlign: 'center' }}>RECEIPT</h2>
          <div className="pr"><div style={{ flex: 1 }}><span>Name</span> {p.title} {p.name}</div><div><span>Reg. No.</span> {p.reg}</div><div><span>Date</span> {fmtS(visit.date)}</div></div>
          <table className="pt" style={{ marginTop: '1em' }}>
            <thead><tr><th>Treatment</th><th style={{ width: '28%' }}>Amount</th></tr></thead>
            <tbody>
              {visit.services.map((s, i) => <tr key={i}><td>{s.name}{s.teeth?.length ? ` (${s.teeth.join(', ')})` : ''}{s.step ? ` – ${stepText(s.step)}` : ''}</td><td>{inr(s.price)}</td></tr>)}
              <tr><td>Previous balance</td><td>{inr(prev)}</td></tr>
              <tr><td><b>Total due</b></td><td><b>{inr(prev + visit.total)}</b></td></tr>
              <tr><td>Received{pays.length ? ` (${pays.map((x) => x.mode).join(', ')})` : ''}</td><td>{inr(paid)}</td></tr>
              <tr><td><b>Balance</b></td><td><b>{inr(prev + visit.total - paid)}</b></td></tr>
            </tbody>
          </table>
          <p className="sign" style={{ textAlign: 'right' }}>For {db.clinic.name}</p>
        </div>
      </div>
    </div>
  );
}
