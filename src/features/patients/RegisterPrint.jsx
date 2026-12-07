import { fmtD, inr } from '../../core/format.js';
import { registerTable } from './register.js';
// The same table as the CSV and Excel downloads; print it or save it as PDF from the print window.
export function RegisterPrint({ rows, from, to }) {
  const [head, ...body] = registerTable(rows);
  return (
    <div className="rpage wide" style={{ padding: '8mm' }}>
      <h2 style={{ font: '700 14pt Arial', margin: '0 0 4mm' }}>Pari Dental Hospital · Patient register · {fmtD(from)} to {fmtD(to)}</h2>
      <table className="pt" style={{ fontSize: '8.5pt' }}>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {body.map((r, i) => <tr key={rows[i].key}>{r.map((v, j) => <td key={j}>{j === 12 ? (v ? inr(v) : '') : j === 13 ? inr(v) : v}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
