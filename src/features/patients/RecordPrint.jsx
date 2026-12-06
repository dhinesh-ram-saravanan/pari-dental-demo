import { ageOf } from '../../core/age.js';
import { DECL, MARKS, MED } from '../../core/constants.js';
import { fmtS, inr } from '../../core/format.js';
import { sheetRows } from '../billing/balance.js';
// Print layouts. Rendered into #print (hidden on screen) and sent to the printer.

const Row = ({ a, b, c, d }) => <div className="pr"><div style={{ flex: 1 }}><span>{a}</span> {b}</div>{c && <div style={{ flex: 1 }}><span>{c}</span> {d}</div>}</div>;
const GREEN = '#2e7d4f';
const planItems = (c) => c.items.filter((x, i, a) => x.name !== 'Monthly adjustment' || a.findIndex((y) => y.name === x.name) === i).map((x) => x.name + (x.teeth.length ? ` (${x.teeth.join(', ')})` : '')).join(', ');

// The clinic's green paper form: front (details, history, declaration, examination) and back (treatment record).
export function RecordPrint({ db, p }) {
  const ch = db.charts[p.id] || {}, rows = sheetRows(db, p.id);
  const pal = (arr) => arr.map((n, i) => <span key={n}>{i > 0 && ' '}{ch[n] ? <b style={{ color: '#c2261a' }}>{String(n)[1]}</b> : String(n)[1]}</span>);
  return (
    <>
      <div className="pg">
        <h1>PARI DENTAL HOSPITAL</h1>
        <div className="addr">{db.clinic.addr}<br />Clinic: {db.clinic.phone}{db.clinic.mobile ? ` · Mobile: ${db.clinic.mobile}` : ''} · e-mail: {db.clinic.email}</div>
        <Row a="Reg. No." b={p.reg} c="Date" d={fmtS(p.created)} /><Row a={'Name: ' + p.title} b={p.name} c="Age / Sex" d={`${ageOf(p) ?? ''} / ${p.sex}`} />
        <Row a="Address" b={p.address} /><Row a="Mobile No." b={p.mobile} c="Emergency Contact No. & Relation" d={p.emerg} />
        <Row a="email" b={p.email} c="D.O.B. / Profession" d={`${p.dob ? fmtS(p.dob) : ''} ${p.prof || ''}`} /><Row a="Office Ph. No." b={p.office} c="Referred by" d={p.ref} />
        <Row a="Family Physician" b={p.phys} c="Doctors Ph. No." d={p.physPh} />
        <p style={{ margin: '4mm 0 2mm' }}>Are you currently undergoing treatment for any of the following:</p>
        <p style={{ margin: 0 }}>{MED.map((m) => `${p.med.includes(m) ? '☑' : '☐'} ${m}`).join('    ')}</p>
        <Row a="Any other" b={p.other} />
        <p style={{ margin: '2mm 0' }}>Women: {p.preg ? '☑' : '☐'} Pregnant &nbsp; {p.nurse ? '☑' : '☐'} Nursing a child</p>
        <Row a="Allergic to any medicines" b={p.allergy} /><Row a="Your Main Complaint" b={p.complaint} />
        <p style={{ fontSize: '9.5pt' }}>{DECL}</p>
        <Row a="Patient Signature" b={p.sigData ? <img src={p.sigData} alt="Signature" style={{ height: '12mm', verticalAlign: 'middle' }} /> : p.typedSig ? <i>{p.typedSig} (typed)</i> : p.sig ? '(signed electronically)' : ''} c="Date" d={fmtS(p.created)} />
        <div style={{ borderTop: `1.5px solid ${GREEN}`, marginTop: '4mm', paddingTop: '3mm' }}>
          <b style={{ color: GREEN }}>On Examination</b>
          <div className="palm">{pal([18, 17, 16, 15, 14, 13, 12, 11])} | {pal([21, 22, 23, 24, 25, 26, 27, 28])}<br />{pal([48, 47, 46, 45, 44, 43, 42, 41])} | {pal([31, 32, 33, 34, 35, 36, 37, 38])}</div>
          <p style={{ margin: 0 }}>{Object.entries(ch).map(([t, s]) => `${t}: ${MARKS[s]}`).join(' · ')}</p>
          <b style={{ color: GREEN }}>Treatment Plan</b>
          {db.cases.filter((c) => c.pid === p.id).map((c) => <p key={c.id} style={{ margin: '1mm 0' }}>{c.title}: {planItems(c)}</p>)}
        </div>
      </div>
      <div className="pg">
        <table className="pt">
          <thead><tr><th style={{ width: '16%' }}>Date</th><th>Treatment Record</th><th style={{ width: '14%' }}>Payment</th><th style={{ width: '14%' }}>Balance</th></tr></thead>
          <tbody>
            {rows.map((r, i) => <tr key={i}><td>{fmtS(r.date)}</td><td>{r.text}{r.charge ? ` (${inr(r.charge)})` : ''}</td><td>{r.paid ? inr(r.paid) : ''}</td><td>{inr(r.balance)}</td></tr>)}
            {Array.from({ length: Math.max(4, 27 - rows.length) }, (_, i) => <tr key={'e' + i}><td /><td /><td /><td /></tr>)}
          </tbody>
        </table>
      </div>
    </>
  );
}
