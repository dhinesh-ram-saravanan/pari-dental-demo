import { fmtD, fmtS, inr } from '../core/format.js';
// Pieces of the case sheet screen, also used by the pop-up card. The print has its own paper layout over the same data.

// At the top: treatment advised and still not done in a red box; work in progress or at the lab, calmly below it.
// `pending` items carry `label` from pendingLabel.
export function NotDoneBox({ pending }) {
  const todo = pending.filter((x) => x.label.tone === 'todo'), going = pending.filter((x) => x.label.tone !== 'todo');
  return (
    <>
      {todo.length > 0 && <div className="warnline" data-testid="not-done">{todo.map((x) => <div key={x.caseId + x.id}>{x.label.text}</div>)}</div>}
      {going.length > 0 && <div className="sm" data-testid="under-way" style={{ margin: '8px 0' }}>{going.map((x) => <div key={x.caseId + x.id}>{x.label.text}</div>)}</div>}
    </>
  );
}

// Every plan and item, with lab status. Dropped items are crossed out with their reason.
export function PlanList({ plans, labs }) {
  if (!plans.length && !labs.length) return <p className="sm muted">No treatment plan yet.</p>;
  return (
    <>
      {plans.map((c) => (
        <div className="row-item" key={c.id} style={{ display: 'block' }}>
          <div><b>{c.title}</b> <span className="sm muted">{c.line}</span> <span className={'pill ' + (c.open ? 'wait' : 'done')}>{c.open ? 'Ongoing' : 'Completed'}</span></div>
          {c.items.map((x) => (
            <div key={x.id} className="sm" style={{ marginTop: 4 }}>
              {x.state === 'dropped' ? <><s>{x.text}</s> <span className="muted">dropped {fmtS(x.on)}{x.reason && `: ${x.reason}`}</span></>
                : x.state === 'done' ? <>{x.text} <span className="muted">done {fmtS(x.on)}</span></>
                  : x.label && x.label.tone !== 'todo' ? <>{x.label.text}</>
                    : <>{x.text} <b style={{ color: 'var(--bad)' }}>not done yet</b> <span className="muted">advised {fmtS(x.on)}</span></>}
              {x.lab && x.label?.tone !== 'lab' && <div className="muted">Lab: {x.lab}</div>}
            </div>
          ))}
        </div>
      ))}
      {labs.map((o) => <div className="row-item sm" key={o.id}><span><b>{o.text}</b> (lab)</span><span className="muted">{o.line}</span></div>)}
    </>
  );
}

// Every visit, open, in date order (oldest first). `last` keeps only the most recent few.
export function Story({ entries, last }) {
  const list = last ? entries.slice(-last) : entries;
  if (!list.length) return <p className="sm muted">No visits yet.</p>;
  return (
    <ol className="tl" data-testid="story">
      {list.map((e) => (
        <li key={e.id}>
          <div className="tl-h"><b>{fmtD(e.date)}{e.waiting && <span className="pill wait" style={{ marginLeft: 8 }}>Waiting at reception</span>}</b><span className="sm">Balance <b style={e.balance > 0 ? { color: 'var(--bad)' } : undefined}>{inr(e.balance)}</b></span></div>
          {e.payment && <div>Payment towards balance: {inr(e.paid)} ({e.payment})</div>}
          {e.complaint && <div><span className="muted">Complaint:</span> {e.complaint}</div>}
          {e.notes && <div><span className="muted">Findings and notes:</span> {e.notes}</div>}
          {e.done.length > 0 && <div><span className="muted">Treatment done:</span> {e.done.map((d) => d.text + (d.tooth ? ` (tooth ${d.tooth})` : '')).join(', ')}</div>}
          {e.advice && <div><span className="muted">Advice:</span> {e.advice}</div>}
          {e.rx && <div className="rx">℞ {e.rx}</div>}
          {!e.payment && (e.bill > 0 || e.paid > 0) && <div className="sm muted">{e.waiting ? `Bill ${inr(e.bill)}, to be paid at reception` : `Charged ${inr(e.charge)} · Paid ${inr(e.paid)}`}</div>}
        </li>
      ))}
    </ol>
  );
}
