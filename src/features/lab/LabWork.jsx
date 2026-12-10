import { useState } from 'react';
import { addDays, fmtS, today } from '../../core/format.js';
import { go, run, setUi, useDb } from '../../core/store.js';
import { PatientName } from '../../shared/PatientBits.jsx';
import { contactItems } from '../../shared/contact.js';
import { P, findPatients } from '../../shared/patients.js';
import Menu from '../../shared/ui/Menu.jsx';
import Modal from '../../shared/ui/Modal.jsx';
import { Field } from '../../shared/ui/controls.jsx';
import { OrderFields } from './ImpressionForm.jsx';
import { LAB_STAGE, addLabItem, advanceLab, atLab, backLab, cancelLab, daysSince, fittingBooked, labItemErrors, labOverdue, labText, missedFixing, workText, labTrail, markArrived, markTold, setLabDetails } from './lab.js';

const dm = (d) => fmtS(d).slice(0, 5);

function Details({ db, o, onClose }) {
  const last = [...db.labOrders].reverse().find((x) => x.id !== o.id && x.svcId === o.svcId && x.cost && (!o.lab || x.lab === o.lab));
  const [f, setF] = useState({ lab: o.lab || '', work: o.work || '', workNote: o.workNote || '', shade: o.shade || '', expected: o.expected || '', urgent: !!o.urgent, sent: o.sent || [], notes: o.notes || '', cost: o.cost || (o.expenseId ? '' : last?.cost ?? '') }), set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal title={`${labText(o)} · ${P(db, o.pid).name}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (run((d) => setLabDetails(d, o.id, f.work ? f : { ...f, work: undefined })).ok) onClose(); }}>
        <OrderFields db={db} f={f} set={set} />
        <div className="fgrid">
          <Field label="Supplier’s charge (₹)" hint={o.expenseId ? 'Already added to expenses' : 'Optional. Added to expenses under Lab.'}><input type="number" min="0" step="1" inputMode="numeric" value={f.cost} disabled={!!o.expenseId} onChange={(e) => set('cost', e.target.value)} /></Field>
        </div>
        <button className="btn primary">Save</button>
      </form>
    </Modal>
  );
}

function AddItem({ db, onClose }) {
  const labs = [...new Set(db.labOrders.map((x) => x.lab).filter(Boolean))], made = db.services.filter((s) => s.lab && s.active);
  const [f, setF] = useState({ pid: '', svcId: made[0]?.id || '', teeth: '', measuredOn: today(), lab: labs.at(-1) || '', expected: addDays(today(), 7) });
  const [E, setE] = useState({}), [q, setQ] = useState('');
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setE((e) => ({ ...e, [k]: undefined })); };
  const hits = q.trim().length > 1 ? findPatients(db, q) : null, pts = [...(hits || db.patients)].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 200);
  const submit = (e) => { e.preventDefault(); const errs = labItemErrors(db, f); setE(errs); if (!Object.keys(errs).length && run((d) => addLabItem(d, f)).ok) onClose(); };
  return (
    <Modal title="Add a lab item" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <p className="sm muted" style={{ marginTop: 0 }}>For work the lab already has that the doctor did not record here. It starts at “With the lab”. Nothing is charged; billing stays with the visit.</p>
        <Field label="Find patient" hint={hits ? `${hits.length} match${hits.length === 1 ? '' : 'es'}` : undefined}><input type="search" data-autofocus placeholder="Name, mobile or Reg. No." value={q} onChange={(e) => { setQ(e.target.value); const h = findPatients(db, e.target.value); if (h.length === 1) set('pid', h[0].id); }} /></Field>
        <Field label="Patient" req error={E.pid}><select value={f.pid} onChange={(e) => set('pid', e.target.value)}><option value="">Choose a patient</option>{pts.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.reg}</option>)}</select></Field>
        <div className="fgrid">
          <Field label="What is being made" req error={E.svcId} hint="Mark more treatments as lab work in Clinic › Prices"><select value={f.svcId} onChange={(e) => set('svcId', e.target.value)}>{made.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Teeth" error={E.teeth}><input value={f.teeth} placeholder="e.g. 36" onChange={(e) => set('teeth', e.target.value)} /></Field>
          <Field label="Measurement taken on" req error={E.measuredOn}><input type="date" max={today()} value={f.measuredOn} onChange={(e) => set('measuredOn', e.target.value)} /></Field>
          <Field label="Expected back on" error={E.expected}><input type="date" value={f.expected} onChange={(e) => set('expected', e.target.value)} /></Field>
        </div>
        <Field label="Supplier (lab)"><input list="dl-labs2" value={f.lab} placeholder="e.g. Precision Dental Lab" onChange={(e) => set('lab', e.target.value)} /></Field>
        <datalist id="dl-labs2">{labs.map((x) => <option key={x} value={x} />)}</datalist>
        <button className="btn primary">Add to lab work</button>
      </form>
    </Modal>
  );
}

const NEXT = { new: 'Lab told', called: 'Picked up by lab', picked: 'Received back' };

// Work made by an outside lab, tracked step by step:
// measurement taken → lab told → picked up → back at the clinic → patient told → fitted.
export default function LabWork() {
  const db = useDb(), t = today();
  const [edit, setEdit] = useState(null), [showDone, setShowDone] = useState(false), [adding, setAdding] = useState(false);
  const late = new Set(labOverdue(db).map((o) => o.id));
  const by = (...st) => db.labOrders.filter((o) => st.includes(o.status) && P(db, o.pid));
  const send = by('new', 'called').sort((a, b) => a.measuredOn.localeCompare(b.measuredOn)), out = by('picked').sort((a, b) => (a.expected || '9').localeCompare(b.expected || '9'));
  const arrived = by('arrived'), fitted = by('fitted').sort((a, b) => b.fittedOn.localeCompare(a.fittedOn));
  const row = (o) => {
    const p = P(db, o.pid), appt = o.status !== 'fitted' && fittingBooked(db, o), told = !!o.calledOn, missed = missedFixing(db, o);
    const ready = `Hello ${p.name}, your ${o.name} has arrived at ${db.clinic.name}. ${appt ? 'Your fixing is already booked. If you would like to come earlier, please call' : 'Please call'} ${db.clinic.phone}${appt ? '.' : ' to choose a time for fixing.'} Thank you.`;
    return (
      <li className="fd" key={o.id} data-lab={o.status}>
        <span className={'tm' + (late.has(o.id) || missed ? ' lt' : '')}>{late.has(o.id) ? 'Overdue' : missed ? 'Missed fixing' : LAB_STAGE[o.status].split(',')[0]}<small>{o.status === 'picked' && o.expected ? 'due ' + dm(o.expected) : missed ? 'on ' + dm(missed.date) : o.status === 'arrived' ? dm(o.arrivedOn) : o.status === 'fitted' ? dm(o.fittedOn) : ''}</small></span>
        <span className="who2"><PatientName p={p} />{o.urgent && atLab(o) && <> <span className="badge bad">Urgent</span></>} <span className="rs">{labText(o)}{o.lab ? ' · ' + o.lab : ''}{workText(o) ? ' · ' + workText(o) : ''}{o.shade ? ' · shade ' + o.shade : ''}{atLab(o) && o.status !== 'picked' && o.expected ? ' · due ' + dm(o.expected) : ''}{o.byHand ? ' · added at the desk' : ''}{o.status === 'arrived' && daysSince(o.arrivedOn) > 0 ? ` · back ${daysSince(o.arrivedOn)} day${daysSince(o.arrivedOn) === 1 ? '' : 's'}` : ''}</span>
          <span className="labtrail" aria-label="Progress">{labTrail(db, o).map(([l, d, done]) => <span key={l} className={done ? 'done' : ''}>{done ? '✓ ' : ''}{l}{d ? ' ' + dm(d) : ''}</span>)}</span>
        </span>
        <span className="st" />
        <span className="acts">
          {NEXT[o.status] && <button type="button" className="btn sm primary" onClick={() => run((d) => advanceLab(d, o.id))}>{NEXT[o.status]}</button>}
          {o.status === 'arrived' && !told && <button type="button" className="btn sm primary" onClick={() => run((d) => markTold(d, o.id))}>Patient told</button>}
          {o.status === 'arrived' && <button type="button" className={'btn sm' + (told && !appt ? ' primary' : '')} onClick={() => setUi({ book: appt ? { resched: appt.id } : { pid: p.id, reason: `${labText(o)} fixing`, date: t } })}>{appt ? 'Move fixing' : 'Book fixing'}</button>}
          {o.status !== 'fitted' && <Menu label={`More actions for ${p.name}`} items={[
            ...(o.status === 'arrived' ? contactItems(p, ready) : []),
            { label: 'Supplier, due date and charge', onClick: () => setEdit(o.id) },
            ...(o.status !== 'new' ? [{ label: 'Undo the last step', onClick: () => run((d) => backLab(d, o.id)) }] : []),
            ...(atLab(o) && o.status !== 'picked' ? [{ label: 'Already back: mark as received', onClick: () => run((d) => markArrived(d, o.id)) }] : []),
            { label: 'Patient record', onClick: () => go('/patients/' + p.id) },
            { label: 'Cancel this lab item', onClick: () => { if (window.confirm(`Cancel ${labText(o)} for ${p.name}?`)) run((d) => cancelLab(d, o.id)); } }]} />}
        </span>
      </li>
    );
  };
  const section = (title, list, id, empty, style) => <><h2 className="grp" style={style}>{title} <span>{list.length}</span></h2><ul className="rows fdl lab" data-testid={id}>{list.map(row)}{!list.length && <li className="empty-line">{empty}</li>}</ul></>;
  const eo = edit && db.labOrders.find((o) => o.id === edit);
  return (
    <div className="calm fdesk">
      <div className="ch"><div><h1>Lab work</h1><p className="lede">Crowns, dentures and other work made by the lab, from the doctor’s measurement to the fixing.</p></div><button type="button" className="btn primary" onClick={() => setAdding(true)}>+ Lab item</button></div>
      <p className="flowline">Measurement taken → <b>Lab told</b> → <b>Picked up</b> → <b>Received back</b> → <b>Patient told</b> → Fixed. Press the button on a row when that step happens.</p>
      {section('To send to the lab', send, 'lab-send', 'Nothing waiting to be sent.')}
      {section('With the lab', out, 'lab-out', 'Nothing with the lab right now.', { marginTop: 28 })}
      {section('Back at the clinic, to be fixed', arrived, 'lab-arrived', 'Nothing waiting to be fixed.', { marginTop: 28 })}
      {fitted.length > 0 && <>
        <button type="button" className="linkbtn" style={{ margin: '14px 0 0' }} aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} fixed ({fitted.length})</button>
        {showDone && <ul className="rows fdl lab">{fitted.map(row)}</ul>}
      </>}
      {eo && <Details db={db} o={eo} onClose={() => setEdit(null)} />}
      {adding && <AddItem db={db} onClose={() => setAdding(false)} />}
    </div>
  );
}
