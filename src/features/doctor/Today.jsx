import { useEffect, useState } from 'react';
import { ageOf } from '../../core/age.js';
import { fmtD, minsAgo, nowT, sortBy, today } from '../../core/format.js';
import { go, run, setUi, useDb, useUi } from '../../core/store.js';
import { SheetTable } from '../../shared/PatientBits.jsx';
import { P, alertsOf, findPatients, openCases, procOf } from '../../shared/patients.js';
import { pendingAppr } from '../billing/payments.js';
import { curQ, sendIn, todayRows, tq } from '../front-desk/queue.js';
import { Consult } from './Consult.jsx';
import { fmtMins, newDraft } from './draft.js';
import { takeBack } from './visit.js';

function PCard({ db, r, first }) {
  const p = P(db, r.pid), late = r.st === 'notyet' && r.time < nowT();
  return (
    <button type="button" className={'pcard sm' + (first ? ' next' : '')} onClick={() => setUi({ peek: p.id })}>
      <div className="top"><span>{r.k === 'q' ? `Token ${r.token} · arrived ${r.time}` : r.time + (late ? ' · late' : '')}</span>{p.cat === 'o' && <span className="badge cat-o">Ortho</span>}</div>
      <div className="nm">{p.name}</div><div className="pr">{r.reason}</div>{first && <div className="sm" style={{ color: 'var(--brass-deep, var(--ink))', fontWeight: 700 }}>Next in line</div>}
    </button>
  );
}

// Nobody on today's list matches: search every patient in the clinic.
function AllPatients({ db, text }) {
  const found = findPatients(db, text).slice(0, 20);
  return (
    <div style={{ marginBottom: 16 }}>
      <h2 className="grp">Other patients <span>{found.length}</span></h2>
      {found.length ? <ul className="rows">{found.map((p) => <li key={p.id}><a className="rowbtn" href={'#/patients/' + p.id}><span className="tm">{p.reg}</span><span className="pwho"><b>{p.name}</b><span className="rs">{p.mobile}</span></span><span className="meta">Open</span></a></li>)}</ul> : <p className="empty-line">No patient found with that name, number or Reg. No.</p>}
    </div>
  );
}

const FILTERS = [['all', 'All'], ['waiting', 'Waiting'], ['notyet', 'To come'], ['o', 'Ortho'], ['alert', 'Alerts']];

export default function Doctor() {
  const db = useDb(), ui = useUi(), cur = curQ(db);
  const [q, setQ] = useState(''), [filter, setFilter] = useState('all'), [sort, setSort] = useState({ k: 'time', dir: 1 }), [sel, setSel] = useState(null);
  const d = cur && ui.doc?.qid === cur.id ? ui.doc : null;
  useEffect(() => { if (cur && !d) setUi({ doc: newDraft(db, cur) }); }, [cur, d, db]);
  const rows = todayRows(db), wait = rows.filter((r) => r.st === 'waiting').sort((a, b) => a.token - b.token), come = rows.filter((r) => r.st === 'notyet');
  const seen = tq(db).filter((x) => x.status === 'done' || x.status === 'checkout').length;

  if (cur) return (
    <>
      <div className="dgrid">
        <div>{d && <Consult db={db} cur={cur} d={d} />}</div>
        <aside aria-label="Queue">
          <div className="sec" style={{ marginTop: 0 }}>Waiting · {wait.length}</div>{wait.map((r, i) => <PCard key={r.id} db={db} r={r} first={i === 0} />)}{!wait.length && <p className="sm muted">No one waiting.</p>}
          <div className="sec">Still to come · {come.length}</div>{come.map((r) => <PCard key={r.id} db={db} r={r} />)}{!come.length && <p className="sm muted">No more bookings.</p>}
          <p className="sm muted">Seen today: {seen}</p>
        </aside>
      </div>
    </>
  );

  // Chair free: one calm column.
  const s = q.trim().toLowerCase(), ap = pendingAppr(db).length;
  let list = rows.filter((r) => r.st === 'waiting' || r.st === 'notyet');
  if (s) list = list.filter((r) => { const p = P(db, r.pid); return p.name.toLowerCase().includes(s) || String(p.reg).includes(s) || r.reason.toLowerCase().includes(s); });
  if (filter === 'waiting' || filter === 'notyet') list = list.filter((r) => r.st === filter); else if (filter === 'o') list = list.filter((r) => P(db, r.pid).cat === 'o'); else if (filter === 'alert') list = list.filter((r) => alertsOf(P(db, r.pid)).length);
  list = sortBy(list, sort, { time: (r) => r.time, name: (r) => P(db, r.pid).name.toLowerCase(), wait: (r) => (r.st === 'waiting' ? -minsAgo(r.time) : 9999) });
  const li = (r) => {
    const p = P(db, r.pid), open = sel === p.id, nx = wait[0]?.id === r.id, wm = minsAgo(r.time), al = alertsOf(p);
    const meta = r.st === 'waiting' ? fmtMins(wm) : r.time < nowT() ? 'Late' : '';
    return (
      <li key={r.k + r.id} className={(nx ? 'next ' : '') + (open ? 'open' : '')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" className="rowbtn" style={{ flex: 1, minWidth: 0 }} aria-expanded={open} onClick={() => setSel(open ? null : p.id)}>
          <span className="tm">{r.time}</span>
          <span className="pwho"><b>{p.name}</b><span className="rs">{r.reason}{p.cat === 'o' ? ', ortho' : ''}</span>{al.length > 0 && <span className="al">{al.join(', ')}</span>}</span>
          <span className={'meta' + ((r.st === 'waiting' && wm > 30) || meta === 'Late' ? ' warn' : '')}>{nx && <b>Next</b>}{meta}</span>
        </button>
        {/* the doctor working alone calls the next patient in without reception */}
        {r.st === 'waiting' && r.k === 'q' && <button type="button" className={'btn sm' + (nx ? ' primary' : '')} aria-label={`Call in ${p.name}`} onClick={() => run((dd) => { const x = sendIn(dd, r.id); if (!x.ok) return x; dd.queue.find((q) => q.id === r.id).byDoctor = true; return { ...x, msg: `Called in ${p.name} by the doctor` }; })}>Call in</button>}
        </div>
        {open && (
          <div className="rowsheet">
            <div className="kv">{[['Age / Sex', `${ageOf(p) ?? '–'} / ${p.sex || '–'}`], ['Reg. No.', p.reg], ['Mobile', p.mobile], ['Profession', p.prof], ['Referred by', p.ref], ['Form', p.sig ? 'Signed' : 'Not signed']].map(([l, v]) => <div key={l}><span>{l}</span>{v || '–'}</div>)}</div>
            <div className="cmpl"><span>Complaint</span>{r.complaint || p.complaint || '–'}</div>
            {db.visits.some((v) => v.pid === p.id) ? <SheetTable db={db} pid={p.id} /> : <p className="sm muted" style={{ margin: 0 }}>First visit. No treatment yet.</p>}
            {openCases(db, p.id)[0] && <p className="sm" style={{ margin: '12px 0 0' }}>Open plan: <b>{openCases(db, p.id)[0].title}</b>, next {procOf(db, p.id)}</p>}
            <p className="sm" style={{ margin: '10px 0 0' }}><a href={'#/patients/' + p.id}>Open full record</a></p>
          </div>
        )}
      </li>
    );
  };
  const group = (title, st, empty) => { const g = list.filter((r) => r.st === st); return <><h2 className="grp">{title} <span>{g.length}</span></h2>{g.length ? <ul className="rows">{g.map(li)}</ul> : <p className="empty-line">{empty}</p>}</>; };
  return (
    <div className="calm">
      <div className="ch">
        <div><h1>Today</h1><p className="lede" data-testid="chair-status"><b>Chair free.</b> {wait.length} waiting, {come.length} still to come, {seen} seen. <span className="sm muted">{fmtD(today())}</span></p></div>
        {ap > 0 && <button type="button" className="appr" onClick={() => go('/overview')}>{ap} price change{ap > 1 ? 's' : ''} to approve</button>}
      </div>
      <div className="tools">
        <input type="search" placeholder="Find a patient or treatment" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" aria-label="Find a patient or treatment" />
        <div className="chipset" role="group" aria-label="Filter">{FILTERS.map(([k, l]) => <button type="button" key={k} className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div>
        <div className="sortctl">
          <select aria-label="Sort by" value={sort.k} onChange={(e) => setSort({ ...sort, k: e.target.value })}><option value="time">Time</option><option value="name">Name</option><option value="wait">Time waited</option></select>
          <button type="button" aria-label={sort.dir > 0 ? 'Ascending, tap for descending' : 'Descending, tap for ascending'} onClick={() => setSort({ ...sort, dir: -sort.dir })}>{sort.dir > 0 ? '↑' : '↓'}</button>
        </div>
      </div>
      {tq(db).filter((x) => x.status === 'checkout').map((x) => (
        <p key={x.id} className="sm muted" style={{ margin: '0 0 6px' }}>Handed over to reception: <b style={{ color: 'var(--ink)' }}>{P(db, x.pid).name}</b>. <button type="button" className="linkbtn" onClick={() => { const r = run((dd) => takeBack(dd, x.id)); if (r.ok) setUi({ doc: r.draft }); }}>Take back to correct</button></p>
      ))}
      {s && !list.length && <AllPatients db={db} text={q} />}
      {group('Waiting', 'waiting', 'No one is waiting.')}{group('Still to come', 'notyet', 'No more appointments today.')}
    </div>
  );
}
