import { fmtS, inr } from '../core/format.js';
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

// The treatment record as on the back of the paper case sheet, newest at the bottom.
// money: show Amount, Paid and Balance (reception and print; the doctor reads it without rates).
// lastDays: keep only the most recent few visit dates (the pop-up).
export function RecordTable({ rows, money, lastDays }) {
  const days = [...new Set(rows.map((r) => r.date))], keep = lastDays ? new Set(days.slice(-lastDays)) : null;
  const list = keep ? rows.filter((r) => keep.has(r.date)) : rows;
  if (!list.length) return <p className="sm muted">No visits yet.</p>;
  return (
    <div className="tw" tabIndex={0} role="region" aria-label="Treatment record">
      <table className="sheet" data-testid="record">
        <thead><tr><th>Date</th><th>Tooth</th><th>Treatment done</th><th>Notes / advice</th>{money && <><th className="num">Amount</th><th className="num">Paid</th><th className="num">Balance</th></>}</tr></thead>
        <tbody>
          {list.map((r, i) => (
            <tr key={r.key} className={r.planned || r.dropped ? 'muted' : undefined}>
              <td className="sm">{i === 0 || list[i - 1].date !== r.date ? fmtS(r.date) : ''}</td>
              <td>{r.tooth || '–'}</td>
              <td>{r.dropped ? <s>{r.treatment}</s> : r.treatment}{r.step && <span className="sm muted"> · {r.step}</span>}{r.waiting && r.notes !== undefined && i === list.findIndex((x) => x.visitId === r.visitId) && <span className="pill wait" style={{ marginLeft: 6 }}>Waiting at reception</span>}</td>
              <td className="sm" style={{ whiteSpace: 'pre-line' }}>{r.notes}</td>
              {money && <><td className="num">{r.amount ? inr(r.amount) : ''}</td><td className="num">{r.paid ? inr(r.paid) : ''}</td><td className="num" style={r.balance > 0 ? { color: 'var(--bad)' } : undefined}>{r.balance != null ? inr(r.balance) : ''}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
