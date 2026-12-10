import { ageOf } from '../../core/age.js';
import { fmtS } from '../../core/format.js';
import { P } from '../../shared/patients.js';
// Prescription, printed on the clinic's own prescription pad image; the text sits in the pad's blank areas.
export function RxPrint({ db, visit }) {
  const p = P(db, visit.pid);
  return (
    <div className="rxpage">
      {/* a real image, not a CSS background: it prints even when the browser's "Background graphics" box is off */}
      <img className="sheetbg" src="/rx-pad.jpg" alt="" />
      <span className="rxname">{p.title} {p.name}</span>
      <span className="rxdate">{fmtS(visit.date)}</span>
      <span className="rxsub">{ageOf(p) ?? '–'} / {p.sex} · Reg. {p.reg}{p.allergy && <b> · Allergic to: {p.allergy}</b>}</span>
      <p className="rxtext">{(visit.rx || '').split('\n').filter((l) => l.trim()).map((l, i) => <span key={i} className="rxline">{l}</span>)}{/\b[01]-[01]-[01]\b/.test(visit.rx) && <small style={{ display: 'block', fontSize: '0.75em', color: '#555' }}>1-0-1 = morning and night (morning – afternoon – night)</small>}</p>
      <p className="rxsign">{db.clinic.sig && <><img src={db.clinic.sig} alt="Signature" /><br /></>}{db.clinic.doctorLine}</p>
    </div>
  );
}
