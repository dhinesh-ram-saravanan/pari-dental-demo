import { useState } from 'react';
import { PAY_MODES } from '../../core/constants.js';
import { inr } from '../../core/format.js';
import { go, run, setUi, useDb, useUi } from '../../core/store.js';
import { NotDoneBox, PlanList, Story } from '../../shared/CaseSheet.jsx';
import { caseStory } from '../../shared/caseSheet.js';
import { FormCard, Head, SheetTable } from '../../shared/PatientBits.jsx';
import { dueMsg, linkTarget, waLink } from '../../shared/contact.js';
import { P } from '../../shared/patients.js';
import ToothChart from '../../shared/ui/ToothChart.jsx';
import { bal } from '../billing/balance.js';
import { deletePayment, payDue } from '../billing/payments.js';
import { addToQueue, curQ } from '../front-desk/queue.js';
import { printCase } from './RecordPrint.jsx';

export default function PatientRecord({ id }) {
  const db = useDb(), rec = useUi().role === 'reception', p = P(db, id);
  const [amt, setAmt] = useState(null), [mode, setMode] = useState(db.clinic.lastMode || 'Cash');
  if (!p) return <Head title="Patient not found" />;
  const b = bal(db, p.id), amount = amt ?? String(b); // the balance is filled in; change it for a part payment
  const story = caseStory(db, p.id), chair = !rec && curQ(db), inChair = chair && P(db, chair.pid);
  return (
    <>
      <Head title={`${p.title} ${p.name}`} sub={`Case sheet · Reg. No. ${p.reg} · ${p.cat === 'o' ? 'Orthodontics' : 'General'}`}>
        {inChair && <button type="button" className="btn primary" onClick={() => go('/doctor')}>Back to {inChair.id === p.id ? 'patient' : inChair.name} in chair</button>}
        <button type="button" className="btn ghost" onClick={() => printCase(db, p)}>Print case sheet</button>
        {!rec && <button type="button" className="btn primary" onClick={() => { setUi({ repPid: p.id }); go('/reports/new'); }}>Write report</button>}
        {rec && <>
          <button type="button" className="btn ghost" onClick={() => go('/register/' + p.id)}>Edit form</button>
          <button type="button" className="btn ghost" onClick={() => setUi({ book: { pid: p.id } })}>Book</button>
          <button type="button" className="btn primary" onClick={() => { if (run((d) => addToQueue(d, p.id, 'Walk-in')).ok) go('/front-desk'); }}>Add to today</button>
        </>}
      </Head>
      <FormCard p={p} />
      <NotDoneBox pending={story.pending} />
      <div className="sec">Visits</div>
      <div className="panel"><Story entries={story.entries} /></div>
      <div className="sec">Treatment plan</div>
      <div className="panel"><PlanList plans={story.plans} labs={story.labs} /></div>
      <div className="sec">Balance</div>
      <div className="panel">
        <div className="due tot"><span>Balance</span><span data-testid="balance" style={b > 0 ? { color: 'var(--bad)' } : undefined}>{inr(b)}</span></div>
        {rec && b > 0 && (
          <div className="row-actions" style={{ marginTop: 8 }}>
            <input type="number" min="1" placeholder="₹ amount" aria-label="Amount to collect" style={{ width: 120 }} step="1" inputMode="numeric" value={amount} onChange={(e) => setAmt(e.target.value)} />
            <select aria-label="Payment mode" style={{ width: 'auto' }} value={mode} onChange={(e) => setMode(e.target.value)}>{PAY_MODES.map((m) => <option key={m}>{m}</option>)}</select>
            <button type="button" className="btn sm primary" onClick={() => { if (run((d) => payDue(d, p.id, amount, mode)).ok) setAmt(null); }}>Collect</button>
            {p.mobile && <a className="btn sm wa" href={waLink(p, dueMsg(db, p))} {...linkTarget(waLink(p, ''))}>Remind</a>}
          </div>
        )}
        {rec && <details className="more"><summary>Payment list (to remove a wrong entry)</summary>
          <SheetTable db={db} pid={p.id} onRemovePayment={(r) => { if (window.confirm(`Remove this payment of ${inr(r.paid)}? Use this only for a wrong entry.`)) run((d) => deletePayment(d, r.id)); }} />
        </details>}
      </div>
      <div className="sec">Tooth chart</div>
      <ToothChart chart={db.charts[p.id]} k={0.7} />
    </>
  );
}
