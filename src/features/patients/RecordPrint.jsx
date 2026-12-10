import { ageOf } from '../../core/age.js';
import { DECL, MARKS } from '../../core/constants.js';
import { fmtS, inr, sum } from '../../core/format.js';
import { run, setUi } from '../../core/store.js';
import { caseStory, recordRows } from '../../shared/caseSheet.js';
// Print layouts. Rendered into #print (hidden on screen) and sent to the printer.

const Row = ({ a, b, c, d }) => <div className="pr"><div style={{ flex: 1 }}><span>{a}</span> {b}</div>{c && <div style={{ flex: 1 }}><span>{c}</span> {d}</div>}</div>;
const GREEN = '#2e7d4f';

// Print (or save as PDF) one patient's case sheet, and log it.
export const printCase = (db, p) => { setUi({ print: <RecordPrint db={db} p={p} /> }); run(() => ({ ok: true, msg: `Case sheet printed for ${p.name} (Reg. No. ${p.reg})` })); };

// The case sheet, with the same content as the screen. Page 1, on the clinic letterhead: patient details, medical history,
// what is not done yet, examination and treatment plan. Page 2 (the back): the treatment record table, with ruled lines to write on. Print it, or save it as PDF from the print window.
export function RecordPrint({ db, p }) {
  // blank ruled lines fill the rest of the back page; a tall entry (long notes) uses up more of them
  const ch = db.charts[p.id] || {}, { pending, plans, labs } = caseStory(db, p.id), rows = recordRows(db, p.id);
  const pal = (arr) => arr.map((n, i) => <span key={n}>{i > 0 && ' '}{ch[n] ? <b style={{ color: '#c2261a' }}>{String(n)[1]}</b> : String(n)[1]}</span>);
  const women = [p.preg && 'Pregnant', p.nurse && 'Nursing a child'].filter(Boolean).join(', ');
  return (
    <>
      <div className="rpage">
        <div className="rdoc lpage onhead">
          <img className="sheetbg" src="/letterhead.jpg" alt="" />
          <div className="lbody" style={{ fontSize: '1.55cqw', lineHeight: 1.45 }}>
            <h2 style={{ textAlign: 'center', margin: '0 0 .6em' }}>CASE SHEET</h2>
            <Row a="Reg. No." b={p.reg} c="Date" d={fmtS(p.created)} /><Row a={'Name: ' + p.title} b={p.name} c="Age / Sex" d={`${ageOf(p) ?? ''} / ${p.sex}`} />
            <Row a="Address" b={p.address} /><Row a="Mobile No." b={p.mobile} c="Emergency contact" d={p.emerg} />
            <Row a="Email" b={p.email} c="D.O.B. / Profession" d={`${p.dob ? fmtS(p.dob) : ''} ${p.prof || ''}`} /><Row a="Office Ph. No." b={p.office} c="Referred by" d={p.ref} />
            <Row a="Family physician" b={p.phys} c="Physician’s Ph. No." d={p.physPh} />
            <Row a="Medical history" b={[...(p.med || []), p.other].filter(Boolean).join(', ') || 'None'} c={women ? 'Women' : ''} d={women} />
            <Row a="Allergic to medicines" b={p.allergy || 'None'} /><Row a="Main complaint" b={p.complaint} />
            <p style={{ fontSize: '.85em', margin: '.6em 0' }}>{DECL}</p>
            <Row a="Patient signature" b={p.sigData ? <img src={p.sigData} alt="Signature" style={{ height: '2.4em', verticalAlign: 'middle' }} /> : p.typedSig ? <i>{p.typedSig} (typed)</i> : p.sig ? '(signed electronically)' : ''} c="Date" d={fmtS(p.created)} />
            {pending.some((x) => x.label.tone === 'todo') && <div style={{ border: '1.5px solid #c2261a', color: '#c2261a', fontWeight: 700, padding: '.3em .6em', marginTop: '.6em' }}>{pending.filter((x) => x.label.tone === 'todo').map((x) => <div key={x.caseId + x.id}>{x.label.text}</div>)}</div>}
            {pending.filter((x) => x.label.tone !== 'todo').map((x) => <div key={x.caseId + x.id} style={{ marginTop: '.3em' }}>{x.label.text}</div>)}
            <div style={{ borderTop: `1.5px solid ${GREEN}`, marginTop: '.8em', paddingTop: '.5em' }}>
              <b style={{ color: GREEN }}>On examination</b>
              <div className="palm" style={{ fontSize: '1.1em', margin: '.4em 0' }}>{pal([18, 17, 16, 15, 14, 13, 12, 11])} | {pal([21, 22, 23, 24, 25, 26, 27, 28])}<br />{pal([48, 47, 46, 45, 44, 43, 42, 41])} | {pal([31, 32, 33, 34, 35, 36, 37, 38])}</div>
              <p style={{ margin: 0 }}>{Object.entries(ch).map(([t, s]) => `${t}: ${MARKS[s]}`).join(' · ')}</p>
              <b style={{ color: GREEN }}>Treatment plan</b>
              {plans.map((c) => (
                <p key={c.id} style={{ margin: '.2em 0' }}>{c.title}{c.ortho ? ` · ${c.line}` : ': '}
                  {c.items.map((x, i) => <span key={x.id}>{i > 0 && '; '}{x.state === 'dropped' ? <><s>{x.text}</s> (dropped {fmtS(x.on)}{x.reason && `: ${x.reason}`})</> : x.label && x.label.tone !== 'todo' ? <>{x.label.text}</> : <>{x.text} ({x.state === 'done' ? `done ${fmtS(x.on)}` : `not done, planned ${fmtS(x.on)}`}){x.lab && ` · lab: ${x.lab}`}</>}</span>)}
                </p>
              ))}
              {labs.map((o) => <p key={o.id} style={{ margin: '.2em 0' }}>{o.text} (lab): {o.line}</p>)}
              {!plans.length && !labs.length && <p style={{ margin: '.2em 0' }}>–</p>}
            </div>
          </div>
        </div>
      </div>
      <div className="pg" style={{ breakBefore: 'page' }}>
        <b style={{ color: GREEN }}>Treatment record · {p.title} {p.name} · Reg. No. {p.reg}</b>
        <table className="pt" style={{ marginTop: '3mm' }}>
          <thead><tr><th style={{ width: '11%' }}>Date</th><th style={{ width: '8%' }}>Tooth</th><th style={{ width: '25%' }}>Treatment done</th><th>Notes / advice</th><th style={{ width: '9%' }}>Amount</th><th style={{ width: '9%' }}>Paid</th><th style={{ width: '9%' }}>Balance</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key}><td>{i === 0 || rows[i - 1].date !== r.date ? fmtS(r.date) : ''}</td><td>{r.tooth}</td>
                <td>{r.dropped ? <s>{r.treatment}</s> : r.treatment}{r.step && ` — ${r.step}`}{r.waiting && r.notes && ' (waiting at reception)'}</td><td style={{ whiteSpace: 'pre-line' }}>{r.notes}</td>
                <td>{r.amount ? inr(r.amount) : ''}</td><td>{r.paid ? inr(r.paid) : ''}</td><td>{r.balance != null ? inr(r.balance) : ''}</td></tr>
            ))}
            {Array.from({ length: Math.max(2, 22 - sum(rows, (r) => Math.ceil(Math.max(1, r.notes.length / 30, (r.treatment.length + r.step.length + 3) / 20)))) }, (_, i) => <tr key={'e' + i}><td /><td /><td /><td /><td /><td /><td /></tr>)}
          </tbody>
        </table>
      </div>
    </>
  );
}
