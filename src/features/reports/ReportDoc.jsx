import { DOCTOR } from '../../core/constants.js';
import { longDate, sum } from '../../core/format.js';
import { P } from '../../shared/patients.js';
// Dental treatment report, in the clinic's letter format.
export function ReportDoc({ db, r }) {
  const p = P(db, r.pid), tot = sum(r.lines, (l) => l.amount);
  const rs = (n) => '- Rs ' + Number(n || 0).toLocaleString('en-IN');
  return (
    // On unless switched off: the page is the clinic's own letterhead, with the letter set in its blank area.
    <div className={'rdoc' + (r.letterhead !== false ? ' lpage onhead' : '')}>
      {r.letterhead !== false && <img className="sheetbg" src="/letterhead.jpg" alt="" />}
      <div className="lbody">
      <div className="rd-date">{longDate(r.date)}</div>
      <h2>DENTAL TREATMENT REPORT</h2>
      <p className="c">To whomsoever it may concern</p><p className="c">(Reg.no: {p.reg})</p>
      <p className="body">{r.body}</p>
      {r.lines.length > 0 && (
        <>
          <p className="c">Cost of the treatment as follows</p>
          <table><tbody>
            {r.lines.map((l, i) => <tr key={i}><td>{l.name}</td><td>{rs(l.amount)}</td></tr>)}
            <tr className="tot"><td style={{ textAlign: 'center' }}>TOTAL</td><td>{rs(tot)}</td></tr>
          </tbody></table>
        </>
      )}
      <div className="sign">{r.sig ? <img src={r.sig} alt="Signature" /> : <div style={{ height: 60 }} />}{db.clinic.doctorLine || DOCTOR}<br />For {db.clinic.name}</div>
      </div>
    </div>
  );
}
