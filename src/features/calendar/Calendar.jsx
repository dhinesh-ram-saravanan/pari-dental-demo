import { useState } from 'react';
import { addDays, fmtS, today } from '../../core/format.js';
import { go, run, setUi, useDb, useUi } from '../../core/store.js';
import { PatientName } from '../../shared/PatientBits.jsx';
import { contactItems, linkTarget, remind, waLink } from '../../shared/contact.js';
import { P } from '../../shared/patients.js';
import Menu from '../../shared/ui/Menu.jsx';
import { cancelAppt } from '../front-desk/FrontDesk.jsx';
import { addToQueue } from '../front-desk/queue.js';
import { markReminded } from './booking.js';
import { callEntries, entryCalled, entryClose } from './followups.js';

const ST = { 'checked-in': ['s-wt', 'Arrived'], visited: ['s-ok', 'Seen'] };

export default function Calendar() {
  const db = useDb(), ui = useUi(), t = today();
  const [ws, setWs] = useState(t);
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const day = ui.calDay || days[0]; // earlier days can be opened to see who did not come
  const strip = days.includes(day) ? days : [...Array(7)].map((_, i) => addDays(day, i));
  const appts = db.appointments.filter((a) => a.date === day && a.status !== 'cancelled').sort((a, b) => a.time.localeCompare(b.time));
  const { toCall: all, called } = callEntries(db), toCall = all.filter((e) => e.kind !== 'plan'), plan = all.filter((e) => e.kind === 'plan');
  const shift = (n) => { const s = addDays(strip[0], n); setWs(s); setUi({ calDay: s }); };
  // One row per patient to ring: lab work arrived, a missed booking, or a follow-up the doctor asked for.
  const fuRow = (e, isCalled) => {
    const p = P(db, e.pid), od = (e.kind === 'fu' || e.kind === 'missed') && e.due < t, dm = (d) => fmtS(d).slice(0, 5);
    const msg = e.kind === 'lab' ? `Hello ${p.name}, your ${e.book.replace(/ (fixing|fitting)$/, '')} has arrived at ${db.clinic.name}. ${e.apptId ? 'Your fixing is already booked. If you would like to come earlier, please call' : 'Please call'} ${db.clinic.phone}${e.apptId ? '.' : ' to choose a time for fixing.'} Thank you.` : remind(db, p, e.kind === 'fu' ? e.due : t, e.book);
    const closeIt = e.kind === 'lab' ? { label: 'Open lab work', onClick: () => go('/lab') } : { label: 'No visit needed', onClick: () => run((d) => entryClose(d, e)) };
    // a missed booking is moved to a new slot; the others get a fresh booking with the reason filled in
    const book = () => setUi({ book: e.kind === 'missed' ? { resched: e.id } : e.apptId ? { resched: e.apptId } : { pid: p.id, reason: e.book } });
    return (
      <li className="fd" key={e.key} data-kind={e.kind}>
        <span className={'tm' + (od && !isCalled ? ' lt' : '')}>{isCalled ? dm(e.calledOn) : e.kind === 'lab' ? 'Lab' : e.kind === 'missed' ? 'Missed' : e.kind === 'plan' ? 'To do' : od ? 'Overdue' : e.due === t ? 'Today' : dm(e.due)}{!isCalled && (od || e.kind === 'lab') && <small>{e.kind === 'lab' ? 'arrived' : dm(e.due)}</small>}{isCalled && <small>called</small>}</span>
        <span className="who2"><PatientName p={p} /> <span className="rs">{e.reason}</span></span><span />
        <span className="acts">
          <button type="button" className={'btn sm' + (isCalled || e.kind === 'lab' ? ' primary' : '')} onClick={book}>{e.apptId ? 'Move earlier' : e.kind === 'lab' ? 'Book fixing' : e.kind === 'missed' ? 'Rebook' : 'Book'}</button>
          <Menu label={`More actions for ${p.name}`} items={isCalled
            ? [...contactItems(p, msg, ' again'), { label: 'Move back to “To call”', onClick: () => run((d) => entryCalled(d, e, false)) }, closeIt]
            : [...contactItems(p, msg), { label: e.apptId ? 'Told, keeping the booked date' : 'Mark as called', onClick: () => run((d) => entryCalled(d, e)) }, closeIt]} />
        </span>
      </li>
    );
  };
  return (
    <div className="calm fdesk">
      <div className="ch"><div><h1>Appointments calendar</h1><p className="lede">Bookings and patients to call back.</p></div><div className="row-actions">{day !== t && <button type="button" className="btn ghost" onClick={() => { setWs(t); setUi({ calDay: t }); }}>Today</button>}<button type="button" className="btn primary" onClick={() => setUi({ book: { date: day } })}>+ Book appointment</button></div></div>
      <div className="twocol">
        <section aria-label="Bookings"><h2 className="grp">Bookings <span>{appts.length}</span></h2>
          <div className="week">
            <button type="button" className="wkarr" aria-label="Previous week" onClick={() => shift(-7)}>‹</button>
            {strip.map((d) => { const n = db.appointments.filter((a) => a.date === d && a.status === 'booked').length, x = new Date(d + 'T00:00:00'); return <button type="button" key={d} className={'wkd' + (d === day ? ' on' : '')} aria-pressed={d === day} onClick={() => setUi({ calDay: d })}><span>{d === t ? 'Today' : x.toLocaleDateString('en-IN', { weekday: 'short' })}</span><b>{x.getDate()}</b><small>{n || ''}</small></button>; })}
            <button type="button" className="wkarr" aria-label="Next week" onClick={() => shift(7)}>›</button>
          </div>
          <ul className="rows fdl" data-testid="bookings">
            {appts.map((a) => { const p = P(db, a.pid); return (
              <li className="fd" key={a.id}>
                <span className="tm">{a.time}</span><span className="who2"><PatientName p={p} /> <span className="rs">{a.reason || 'Appointment'}</span></span>
                <span>{ST[a.status] ? <span className={'st ' + ST[a.status][0]}>{ST[a.status][1]}</span> : a.date < t ? <span className="st s-lt">Did not come</span> : null}</span>
                <span className="acts">
                  {a.status === 'booked' && a.date === t && <button type="button" className="btn sm primary" onClick={() => run((d) => addToQueue(d, p.id, 'Appointment', a.id))}>Check in</button>}
                  {/* sending the reminder is recorded, so nobody is reminded twice or missed */}
                  {a.status === 'booked' && a.date > t && p.mobile && (a.remindedOn
                    ? <span className="sm muted">Reminded {fmtS(a.remindedOn).slice(0, 5)}</span>
                    : <a className="btn sm wa" href={waLink(p, remind(db, p, a.date, a.reason, a.time))} {...linkTarget(waLink(p, ''))} onClick={() => run((d) => markReminded(d, a.id))}>Remind</a>)}
                  {a.status === 'booked' && <Menu label={`More actions for ${p.name}`} items={[...contactItems(p, remind(db, p, a.date, a.reason, a.time)), { label: 'Reschedule', onClick: () => setUi({ book: { resched: a.id } }) }, { label: 'Cancel booking', onClick: () => cancelAppt(a.id) }]} />}
                </span>
              </li>
            ); })}
            {!appts.length && <li className="empty-line">No bookings on this day.</li>}
          </ul>
        </section>
        <section>
          <h2 className="grp">To call <span>{toCall.length}</span>{toCall.some((e) => e.due > t) && <small className="sm muted" style={{ fontWeight: 500, marginLeft: 8 }}>{toCall.filter((e) => e.due <= t).length} due now, the rest later this week</small>}</h2>
          <ul className="rows fdl" data-testid="to-call">{toCall.map((v) => fuRow(v, false))}{!toCall.length && <li className="empty-line">No one to call.</li>}</ul>
          <h2 className="grp" style={{ marginTop: 28 }}>Treatment still to do <span>{plan.length}</span><small className="sm muted" style={{ fontWeight: 500, marginLeft: 8 }}>planned over 2 weeks ago, not done</small></h2>
          <ul className="rows fdl" data-testid="plan-to-call">{plan.map((v) => fuRow(v, false))}{!plan.length && <li className="empty-line">Nothing waiting.</li>}</ul>
          <h2 className="grp" style={{ marginTop: 28 }}>Called, not booked yet <span>{called.length}</span></h2>
          <ul className="rows fdl" data-testid="called">{called.map((v) => fuRow(v, true))}{!called.length && <li className="empty-line">Nobody waiting to book.</li>}</ul>
        </section>
      </div>
    </div>
  );
}
