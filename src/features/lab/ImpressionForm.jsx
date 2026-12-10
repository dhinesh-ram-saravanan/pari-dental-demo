import { useState } from 'react';
import { P } from '../../shared/patients.js';
import Modal from '../../shared/ui/Modal.jsx';
import { Field, Pills, Segmented } from '../../shared/ui/controls.jsx';
import { SENT_WITH, WORK_TYPES, impressionDefaults, labNames, labOrderErrors } from './lab.js';

// The key details of the lab's paper order form. Shared by "Impression taken" and reception's details window.
export function OrderFields({ db, f, set, E = {}, teeth }) {
  const sent = f.sent || [];
  return (
    <>
      <Field label="Lab"><input data-autofocus list="dl-labs" value={f.lab} placeholder="e.g. Precision Dental Lab" onChange={(e) => set('lab', e.target.value)} /></Field>
      <datalist id="dl-labs">{labNames(db).map((x) => <option key={x} value={x} />)}</datalist>
      <div className="lbl">Work type</div>
      <Segmented label="Work type" value={f.work} options={WORK_TYPES.map((w) => [w, w])} onChange={(v) => set('work', v)} />
      <div className="fgrid" style={{ marginTop: 12 }}>
        <Field label="Detail" hint="Optional, e.g. Economic, MLS, Cast partial denture"><input value={f.workNote} onChange={(e) => set('workNote', e.target.value)} /></Field>
        {teeth && <Field label="Teeth" error={E.teeth}><input value={f.teeth} placeholder="e.g. 36" onChange={(e) => set('teeth', e.target.value)} /></Field>}
        <Field label="Shade" hint="Optional, e.g. A2"><input value={f.shade} onChange={(e) => set('shade', e.target.value)} /></Field>
        <Field label="Due back on" error={E.expected}><input type="date" value={f.expected} onChange={(e) => set('expected', e.target.value)} /></Field>
      </div>
      <div className="lbl">Urgent case</div>
      <Segmented label="Urgent case" value={f.urgent ? 'yes' : 'no'} options={[['no', 'No'], ['yes', 'Urgent (lab may charge extra)']]} onChange={(v) => set('urgent', v === 'yes')} />
      <div className="lbl" style={{ marginTop: 12 }}>Sent with</div>
      <Pills options={SENT_WITH.map((x) => [x, x, sent.includes(x)])} onToggle={(x) => set('sent', sent.includes(x) ? sent.filter((y) => y !== x) : SENT_WITH.filter((y) => y === x || sent.includes(y)))} />
      <Field label="Instructions" hint="Optional" style={{ marginTop: 12 }}><textarea rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
    </>
  );
}

// "Impression taken": the doctor records the order. onSave(details) gets
// { lab, work, workNote, teeth: '36, 37', shade, expected: 'YYYY-MM-DD', urgent: bool, sent: [...], notes },
// ready for createLabOrder(db, { …, details }). Save works with the defaults alone.
export default function ImpressionForm({ db, pid, svc, teeth, onSave, onClose }) {
  const [f, setF] = useState(() => impressionDefaults(db, { svc, teeth })), [E, setE] = useState({});
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setE((e) => ({ ...e, [k]: undefined })); };
  const submit = (e) => { e.preventDefault(); const errs = labOrderErrors(f); setE(errs); if (!Object.keys(errs).length) onSave(f); };
  return (
    <Modal title={`Impression taken · ${svc?.name || 'Lab work'} · ${P(db, pid)?.name || ''}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <p className="sm muted" style={{ marginTop: 0 }}>Fill the lab’s paper form as usual. Only these key details are kept here.</p>
        <OrderFields db={db} f={f} set={set} E={E} teeth />
        <button className="btn primary">Save</button>
      </form>
    </Modal>
  );
}
