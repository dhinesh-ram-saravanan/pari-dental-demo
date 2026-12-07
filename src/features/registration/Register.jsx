import { fmtD, today } from '../../core/format.js';
import { getDb, go, run, useUi } from '../../core/store.js';
import { Head } from '../../shared/PatientBits.jsx';
import { P } from '../../shared/patients.js';
import { addToQueue } from '../front-desk/queue.js';
import RegForm from './RegForm.jsx';
import { emptyP, formFromPatient, savePatient } from './validation.js';
// Reception: register a new patient, or check a form the patient filled in.
export default function Register({ id }) {
  const db = getDb(), ui = useUi(), p = id && P(db, id);
  if (id && !p) return <Head title="Patient not found" />;
  const save = (r) => {
    if (p) { run((d) => ({ ok: true, msg: `Patient details saved: ${savePatient(d, r).name}` })); go(p.verified ? '/patients/' + p.id : '/front-desk'); return; }
    run((d) => addToQueue(d, savePatient(d, r).id, 'Walk-in'));
    go('/front-desk');
  };
  return (
    <>
      <Head title={p ? 'Check patient form' : 'New patient'} sub={p ? `Submitted by the patient · Reg. No. ${p.reg}` : `Reg. No. ${db.nextReg} · ${fmtD(today())}`}>
        <button type="button" className="btn ghost" onClick={() => window.history.back()}>Cancel</button>
      </Head>
      <RegForm initial={p ? formFromPatient(p) : { ...emptyP(), ...ui.regPrefill }} onSave={save} />
    </>
  );
}
