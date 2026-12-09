import { useEffect, useState } from 'react';
import { fmtD, today } from '../../core/format.js';
import { go, toast, update, useDb } from '../../core/store.js';
import { linkTarget, waUrl } from '../../shared/contact.js';
import { tq } from '../front-desk/queue.js';
import RegForm from './RegForm.jsx';
import { DESK, packForm } from './handoff.js';
import { MOBILE, checkInSelf, emptyP, mobileDigits, savePatient } from './validation.js';

// Patient-facing: the tablet at the desk (#/tablet) and the phone form behind the QR code (#/form).
export default function Kiosk({ qr }) {
  const db = useDb();
  const [k, setK] = useState({ step: qr ? 'form' : 'start', mobile: '', complaint: '' });
  // On the patient's own phone the data stays in that phone, so the form goes to the desk on WhatsApp instead.
  const [desk] = useState(() => { try { return !qr || sessionStorage.getItem(DESK) === '1'; } catch { return false; } });
  // The phone form behind the QR code has no way into the staff screens.
  const [pin, setPin] = useState(null); // null = not asked yet
  // Staff type the PIN from Clinic › Settings to leave the tablet screen.
  const exit = qr ? null : pin === null
    ? <button type="button" className="kexit" onClick={() => setPin('')}>Staff: exit tablet mode</button>
    : <label className="kexit" style={{ textDecoration: 'none' }}>Staff PIN <input type="password" inputMode="numeric" autoComplete="off" aria-label="Staff PIN" autoFocus value={pin} style={{ width: 110, display: 'inline-block', marginLeft: 8 }}
        onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); if (v === (db.clinic.pin || '1234')) go('/front-desk'); else { setPin(v); if (v.length === 4) { toast('Wrong PIN'); setPin(''); } } }} /></label>;
  const restart = () => setK({ step: 'start', mobile: '', complaint: '' });
  // The desk tablet goes back to the welcome screen for the next patient.
  useEffect(() => { if (qr || k.step !== 'done') return; const t = setTimeout(restart, 20000); return () => clearTimeout(t); }, [qr, k.step]);
  const queue = (pid, name, isNew) => {
    const r = update((d) => checkInSelf(d, pid, qr, isNew, k.complaint));
    const token = r.token || tq(db).find((x) => x.pid === pid && x.status !== 'done')?.token || '–';
    setK({ step: 'done', token, name: name.split(' ')[0], already: !r.ok });
    window.scrollTo(0, 0);
  };
  if (k.step === 'start') return (
    <div className="kiosk"><h1>{db.clinic.name}</h1><p className="sub">Welcome. Please tell us who you are.</p>
      <div className="kbig"><button type="button" className="kbtn" onClick={() => setK({ step: 'form', mobile: '', complaint: '' })}>This is my first visit</button><button type="button" className="kbtn" onClick={() => setK({ ...k, step: 'old' })}>I have visited before</button></div>{exit}
    </div>
  );
  if (k.step === 'old') return (
    <div className="kiosk"><h1>Welcome back</h1><p className="sub">Enter your mobile number</p>
      <form noValidate style={{ marginTop: 20 }} onSubmit={(e) => {
        e.preventDefault();
        if (!MOBILE.test(k.mobile)) return toast('Enter your 10-digit mobile number');
        const fam = db.patients.filter((x) => x.mobile === k.mobile);
        if (fam.length > 1) setK({ ...k, step: 'who' }); // a family sharing one number
        else if (fam[0]) queue(fam[0].id, fam[0].name); else { toast('We could not find that number. Please fill the form.'); setK({ ...k, step: 'form' }); }
      }}>
        <label>Mobile number<span className="telwrap"><span aria-hidden="true">+91</span><input type="tel" inputMode="numeric" placeholder="10 digits" autoComplete="tel-national" value={k.mobile} onChange={(e) => setK({ ...k, mobile: mobileDigits(e.target.value) })} /></span></label>
        <label style={{ marginTop: 14 }}>What brings you in today? <span className="muted">(optional)</span><input value={k.complaint} maxLength={200} autoComplete="off" placeholder="e.g. Tooth pain" onChange={(e) => setK({ ...k, complaint: e.target.value })} /></label>
        <div className="row-actions"><button className="btn primary lg">Continue</button><button type="button" className="btn ghost lg" onClick={restart}>Back</button></div>
      </form>{exit}
    </div>
  );
  if (k.step === 'who') return (
    <div className="kiosk"><h1>Who is visiting today?</h1><p className="sub">More than one person uses this number.</p>
      <div className="kbig">{db.patients.filter((x) => x.mobile === k.mobile).map((p) => <button type="button" className="kbtn" key={p.id} onClick={() => queue(p.id, p.name)}>{p.name}</button>)}
        <button type="button" className="kbtn" onClick={() => setK({ ...k, step: 'form' })}>Someone new</button></div>{exit}
    </div>
  );
  if (k.step === 'form') return (
    <div className="kiosk" style={{ maxWidth: 760 }}><h1>Patient form</h1><p className="sub">{db.clinic.name} · {fmtD(today())}</p>
      <RegForm kiosk self={qr} initial={{ ...emptyP(), mobile: k.mobile }} onSave={(r) => { if (!desk) { setK({ step: 'send', name: r.name.trim().split(' ')[0], link: location.href.split('#')[0] + '#/form-in/' + packForm(r) }); window.scrollTo(0, 0); return; } const { p, isNew } = update((d) => { const n = d.patients.length, p = savePatient(d, r, { verified: false }); return { p, isNew: d.patients.length > n }; }); queue(p.id, p.name, isNew); }} />{exit}
    </div>
  );
  if (k.step === 'send') return (
    <div className="kiosk kdone"><h1 style={{ fontSize: 28 }}>One last step, {k.name}</h1>
      <p className="sub">Send your form to the clinic on WhatsApp. Reception will add you to today’s list when you arrive.</p>
      <a className="btn wa lg" style={{ marginTop: 18 }} href={waUrl(db.clinic.mobile || db.clinic.phone, `Patient form from ${k.name}: ${k.link}`)} {...linkTarget('wa.me')}>Send my form on WhatsApp</a>
      <p className="sm muted" style={{ marginTop: 14 }}>After sending, you can close this page.</p>
    </div>
  );
  return (
    <div className="kiosk kdone"><p className="sub">Your token number</p><div className="ktok" data-testid="token">{k.token}</div>
      <h1 style={{ fontSize: 28 }}>{k.already ? `You are already checked in, ${k.name}` : `Please take a seat, ${k.name}`}</h1><p className="sub">{k.already ? 'This is your token. ' : ''}The doctor will call you in turn.{qr ? ' You can close this page now.' : ''}</p>
      {!qr && <button type="button" className="btn lg" style={{ marginTop: 18 }} onClick={restart}>Next patient</button>}
{exit}
    </div>
  );
}
