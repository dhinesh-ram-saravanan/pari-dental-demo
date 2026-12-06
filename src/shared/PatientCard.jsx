import { inr } from '../core/format.js';
import { go, run, setUi, useUi } from '../core/store.js';
import { bal } from '../features/billing/balance.js';
import { addToQueue, tq } from '../features/front-desk/queue.js';
import { FormCard, SheetTable } from './PatientBits.jsx';
import { dueMsg, linkTarget, waLink } from './contact.js';
import { P, openCases, procOf } from './patients.js';
import Modal from './ui/Modal.jsx';
import ToothChart from './ui/ToothChart.jsx';

// The patient card as a sheet: form, record sheet, open plan, chart. Also used by the front-desk search.
export function Peek({ db, pid, onClose }) {
  const p = P(db, pid), rec = useUi().role === 'reception';
  if (!p) return null; // removed on another screen
  const b = bal(db, pid), queued = tq(db).some((x) => x.pid === pid && x.status !== 'done');
  return (
    <Modal title={`${p.title} ${p.name}`} onClose={onClose} maxWidth={760}>
      <div className="row-actions" style={{ margin: '-4px 0 12px' }}>
        <button type="button" className="btn sm" onClick={() => { onClose(); go('/patients/' + p.id); }}>Open full record</button>
        {rec && <button type="button" className="btn sm" onClick={() => setUi({ peek: null, book: { pid: p.id } })}>Book</button>}
        {rec && !queued && <button type="button" className="btn sm primary" onClick={() => { if (run((x) => addToQueue(x, p.id, 'Walk-in')).ok) onClose(); }}>Add to today</button>}
        {rec && b > 0 && p.mobile && <a className="btn sm wa" href={waLink(p, dueMsg(db, p))} {...linkTarget(waLink(p, ''))}>Remind about {inr(b)} due</a>}
        {p.mobile && <a className="btn sm ghost" href={'tel:+91' + p.mobile}>Call {p.mobile}</a>}
      </div>
      <FormCard p={p} />
      <div className="sec">Date · Treatment record · Payment · Balance</div><SheetTable db={db} pid={pid} />
      <div className="sec">Treatment plan</div>
      {openCases(db, pid).map((c) => <div className="row-item" key={c.id}><span><b>{c.title}</b> <span className="sm muted">next: {procOf(db, pid)}</span></span><span className="sm muted">{c.items.filter((x) => x.done).length} of {c.items.length} done</span></div>)}
      {!openCases(db, pid).length && <p className="sm muted">No open plan.</p>}
      <details className="more"><summary>Tooth chart</summary><ToothChart chart={db.charts[pid]} k={0.6} /></details>
    </Modal>
  );
}
