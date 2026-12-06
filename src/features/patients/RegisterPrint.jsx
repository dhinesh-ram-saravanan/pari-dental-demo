import { fmtD, fmtS, inr } from '../../core/format.js';
export function RegisterPrint({ rows, from, to }) {
  return (
    <div className="rpage wide" style={{ padding: '8mm' }}>
      <h2 style={{ font: '700 14pt Arial', margin: '0 0 4mm' }}>Pari Dental Hospital · Patient register · {fmtD(from)} to {fmtD(to)}</h2>
      <table className="pt" style={{ fontSize: '8.5pt' }}>
        <thead><tr>{['Date', 'ID No.', 'Patient name', 'Age', 'Sex', 'Category', 'Treatment procedure', 'Appointment', 'In', 'Out', 'Duration', 'Remarks', 'Payment', 'Balance', 'Consulted by', 'Mobile no.'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.key}><td>{fmtS(r.date)}</td><td>{r.reg}</td><td>{r.name}</td><td>{r.age}</td><td>{r.sex}</td><td>{r.cat === 'o' ? 'Ortho' : 'General'}</td><td>{r.proc}{r.planned ? ' (planned)' : ''}</td><td>{r.walkin ? 'Walk-in' : r.appt}</td><td>{r.inT}</td><td>{r.outT}</td><td>{r.dur != null ? r.dur + ' min' : ''}</td><td>{r.remarks}</td><td>{r.pay ? inr(r.pay) : ''}</td><td>{inr(r.bal)}</td><td>{r.doc}</td><td>{r.mobile}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}
