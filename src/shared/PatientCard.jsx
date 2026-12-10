import { inr } from '../core/format.js';
import { go, run, setUi, useUi } from '../core/store.js';
import { bal } from '../features/billing/balance.js';
import { addToQueue, tq } from '../features/front-desk/queue.js';
import { NotDoneBox, RecordTable } from './CaseSheet.jsx';
import { FormCard } from './PatientBits.jsx';
import { caseStory, recordRows } from './caseSheet.js';
import { dueMsg, linkTarget, waLink } from './contact.js';
import { P } from './patients.js';
import Modal from './ui/Modal.jsx';
import ToothChart from './ui/ToothChart.jsx';

// The case sheet as a pop-up: what is not done yet, the form, the treatment record of the last few visits, chart.
// Same pieces as the full case sheet screen, which is one tap away. Also used by the front-desk search.
export function Peek({ db, pid, onClose }) {
  const p = P(db, pid), rec = useUi().role === 'reception';
  if (!p) return null; // removed on another screen
  const b = bal(db, pid), story = caseStory(db, pid), rows = recordRows(db, pid), days = new Set(rows.map((r) => r.date)).size, queued = tq(db).some((x) => x.pid === pid && x.status !== 'done');
  return (
    <Modal title={`Case sheet · ${p.title} ${p.name}`} onClose={onClose} maxWidth={760}>
      <div className="row-actions" style={{ margin: '-4px 0 12px' }}>
        <button type="button" className="btn sm" onClick={() => { onClose(); go('/patients/' + p.id); }}>Open full case sheet</button>
        {rec && <button type="button" className="btn sm" onClick={() => setUi({ peek: null, book: { pid: p.id } })}>Book</button>}
        {rec && !queued && <button type="button" className="btn sm primary" onClick={() => { if (run((x) => addToQueue(x, p.id, 'Walk-in')).ok) onClose(); }}>Add to today</button>}
        {rec && b > 0 && p.mobile && <a className="btn sm wa" href={waLink(p, dueMsg(db, p))} {...linkTarget(waLink(p, ''))}>Remind about {inr(b)} due</a>}
        {p.mobile && <a className="btn sm ghost" href={'tel:+91' + p.mobile}>Call {p.mobile}</a>}
      </div>
      <NotDoneBox pending={story.pending} />
      <FormCard p={p} />
      <div className="sec">Treatment record, last visits{days > 3 && <> · <button type="button" className="linkbtn" onClick={() => { onClose(); go('/patients/' + p.id); }}>see all {days} days</button></>}</div>
      <RecordTable rows={rows} money={rec} lastDays={3} />
      <details className="more"><summary>Tooth chart</summary><ToothChart chart={db.charts[pid]} k={0.6} /></details>
    </Modal>
  );
}
