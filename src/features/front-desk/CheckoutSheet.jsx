import { useState } from 'react';
import { NEXTS, PAY_MODES, slotsFor } from '../../core/constants.js';
import { inr, sum, today, uid } from '../../core/format.js';
import { getDb, run, setUi, toast, useDb, useUi } from '../../core/store.js';
import { linkTarget, remind, waLink } from '../../shared/contact.js';
import { P, caseLine, svByName, treaters } from '../../shared/patients.js';
import Modal from '../../shared/ui/Modal.jsx';
import { balBefore } from '../billing/balance.js';
import { SLOT_TAKEN, firstFree } from '../calendar/booking.js';
import { RxPrint } from '../doctor/RxPrint.jsx';
import { ReceiptPrint, stepText } from './ReceiptPrint.jsx';
import { checkout } from './checkout.js';

// Reception's checkout, as a sheet over the front desk. Draft lives in ui.co.
export default function CheckoutSheet() {
  const db = useDb(), ui = useUi(), { co } = ui;
  const [staff, setStaff] = useState(null); // inline "+ Add" for Handled by
  const x = db.queue.find((y) => y.id === co.qid), v = x && db.visits.find((y) => y.id === x.visitId);
  if (!v || x.status !== 'checkout') return null; // finished in another tab
  const p = P(db, x.pid), c = db.cases.find((y) => y.id === v.caseId);
  // every change is kept as a draft for this patient, so closing the sheet by mistake loses nothing
  const set = (patch) => { const n = { ...co, ...patch }; setUi({ co: n, coDrafts: { ...ui.coDrafts, [co.qid]: n } }); };
  const taken = SLOT_TAKEN(db, co.date);
  const save = () => {
    const over = (+co.paid || 0) - due;
    if (over > 0 && !window.confirm(`${inr(+co.paid)} is ${inr(over)} more than the total due. Keep ${inr(over)} as an advance?`)) return;
    if (!run((d) => checkout(d, { ...co, paid: co.paid === '' ? '0' : co.paid })).ok) return; // an empty box is saved as nothing paid, as the button says
    const rest = { ...ui.coDrafts }, now = getDb(); delete rest[co.qid];
    // the receipt prints straight away (the clinic asked for this); the button says so
    setUi({ co: null, coDrafts: rest, print: <ReceiptPrint db={now} visit={now.visits.find((y) => y.id === v.id)} /> });
  };
  const charge = sum(co.lines, (l) => l.price), prev = balBefore(db, p.id, v.id), due = prev + charge, paid = +co.paid || 0, nb = due - paid;
  const chip = (on, label, onClick) => <button key={label} type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>{label}</button>;
  return (
    <Modal title={`${p.name} · checkout`} onClose={() => setUi({ co: null })}>
      {co.lines.map((l, i) => {
        const s = svByName(db, l.name), diff = s && !l.step && l.price !== null && s.price !== l.price;
        return (
          <div className="due" key={i}>
            <span>{l.name}{l.teeth.length ? ' · ' + l.teeth.join(', ') : ''}{l.step ? <span className="sm muted"> · {stepText(l.step)}</span> : null}{l.price === null ? <> <span className="badge warn">enter price</span></> : diff ? <> <span className="badge warn">list {inr(s.price)}</span></> : null}</span>
            <input type="number" min="0" step="1" inputMode="numeric" value={l.price ?? ''} placeholder={s?.price ? String(s.price) : '₹'} style={{ width: 100, textAlign: 'right' }} aria-label={`Price for ${l.name}`}
              onChange={(e) => set({ lines: co.lines.map((y, j) => (j === i ? { ...y, price: e.target.value === '' ? null : +e.target.value } : y)) })} />
          </div>
        );
      })}
      <div className="due muted"><span>Previous balance</span><span>{inr(prev)}</span></div>
      <div className="due tot"><span>Total due</span><span data-testid="total-due">{inr(due)}</span></div>
      <div className="sec">Payment</div>
      <div className="amt">₹<input type="number" min="0" step="1" inputMode="numeric" data-autofocus value={co.paid} aria-label="Amount received" onChange={(e) => set({ paid: e.target.value })} /></div>
      <div className="chips" style={{ marginTop: 8 }} role="group" aria-label="Amount">
        {chip(co.paid !== '' && paid === due, `Full ${inr(Math.max(due, 0))}`, () => set({ paid: String(Math.max(due, 0)) }))}{chip(co.paid === '0', 'Nothing today', () => set({ paid: '0' }))}
      </div>
      <div className="chips paymode" role="group" aria-label="Paid by"><span className="sm muted">Paid by</span>
        {PAY_MODES.map((m) => chip(co.mode === m, m, () => set({ mode: m })))}
      </div>
      <div className={'bal' + (nb <= 0 ? ' zero' : '')}><span>{nb < 0 ? 'Advance' : 'Balance carried forward'}</span><b data-testid="carried">{inr(Math.abs(nb))}</b></div>
      <div className="sec">Handled by</div>
      <div className="chips">
        {treaters(db).map((s) => chip(co.handled === s.name, s.name + (s.role === 'Junior doctor' ? ' (junior)' : ''), () => set({ handled: s.name })))}
        <button type="button" className="chip" onClick={() => setStaff({ name: '', role: 'Junior doctor' })}>+ Add</button>
      </div>
      {staff && (
        <div className="row-actions" style={{ marginBottom: 8 }}>
          <input placeholder="Name, e.g. Dr. Keerthana" aria-label="New team member name" style={{ flex: 1 }} value={staff.name} onChange={(e) => setStaff({ ...staff, name: e.target.value })} />
          <select aria-label="Role" style={{ width: 'auto' }} value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value })}><option>Junior doctor</option><option>Doctor</option></select>
          <button type="button" className="btn sm primary" onClick={() => {
            const n = staff.name.trim(); if (!n) return toast('Enter a name');
            run((d) => { d.staff.push({ id: uid(), name: n, role: staff.role, phone: '', active: true }); return { ok: true, msg: `${n} added to the team (${staff.role.toLowerCase()}) at ${p.name}’s checkout` }; });
            set({ handled: n }); setStaff(null);
          }}>Add</button>
        </div>
      )}
      {v.rx && <><div className="sec">Prescription</div><div className="row-actions"><div className="rx" style={{ flex: 1 }}>{v.rx}</div><button type="button" className="btn sm" onClick={() => setUi({ print: <RxPrint db={db} visit={v} /> })}>Print</button></div></>}
      <div className="sec">Next visit {(v.suggest || v.nextReason) && <span style={{ textTransform: 'none', fontWeight: 500 }}>· doctor suggests {v.nextReason || 'review'}{v.suggest ? ` in ${NEXTS.find((n) => n[0] === v.suggest)?.[1] || v.suggest + ' days'}` : ''}</span>}</div>
      {co.lines.some((l) => l.step === 'Measurement taken') && <p className="labnote">Lab work: book the fixing now. The date allows the lab 5 working days (Monday to Friday); change it if needed. If it arrives sooner, the patient shows on the call list to be offered an earlier slot.</p>}
      <div className="chips">{[['book', 'Book now'], ['remind', 'Remind later'], ['none', 'Not needed']].map(([k, l]) => chip(co.nextMode === k, l, () => set({ nextMode: k })))}</div>
      {co.nextMode !== 'none' && (
        <div className="fgrid3">
          <label>Reason<input value={co.reason} onChange={(e) => set({ reason: e.target.value })} /></label>
          <label>Date<input type="date" value={co.date} min={today()} onChange={(e) => set({ date: e.target.value, time: e.target.value ? firstFree(db, e.target.value) : co.time })} /></label>
          {co.nextMode === 'book' ? <label>Time<select className="slots" value={co.time} onChange={(e) => set({ time: e.target.value })}>{slotsFor(co.date).map((s) => <option key={s} value={s} disabled={taken.has(s)}>{s}{taken.has(s) ? ` · ${taken.get(s)}` : ''}</option>)}</select></label> : <span />}
        </div>
      )}
      <p className="sm muted" style={{ margin: '0 0 12px' }}>Plan: {c ? (c.status === 'closed' ? 'completed' : 'ongoing, ' + caseLine(c)) : '–'}</p>
      <div className="row-actions" style={{ justifyContent: 'space-between' }}>
        <span><b>{inr(paid)}</b> received · {nb < 0 ? 'advance ' + inr(-nb) : 'balance ' + inr(nb)}</span>
        <span className="row-actions">
          {co.nextMode !== 'none' && p.mobile && <a className="btn wa" href={waLink(p, remind(db, p, co.date, co.reason, co.nextMode === 'book' ? co.time : ''))} {...linkTarget(waLink(p, ''))}>WhatsApp</a>}
          <button type="button" className="btn primary lg" onClick={save}>{co.paid === '' ? 'Save and print receipt — nothing paid today' : 'Save and print receipt'}</button>
        </span>
      </div>
    </Modal>
  );
}
