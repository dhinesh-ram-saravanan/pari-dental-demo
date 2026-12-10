import { useState } from 'react';
import { MARKS, NEXTS, RX, catName, svcCats } from '../../core/constants.js';
import { fmtD, inr, sum, today } from '../../core/format.js';
import { go, run, setUi, toast, update } from '../../core/store.js';
import { FormCard, Head, VisitsList } from '../../shared/PatientBits.jsx';
import { pendingLabel } from '../../shared/caseSheet.js';
import { P, SV, itemText, openCases, pendingPlan, procOf } from '../../shared/patients.js';
import Modal from '../../shared/ui/Modal.jsx';
import ToothChart from '../../shared/ui/ToothChart.jsx';
import { Segmented } from '../../shared/ui/controls.jsx';
import { labFor, labText } from '../lab/lab.js';
import { RxPrint } from './RxPrint.jsx';
import { agoText, blankRec, nextReasonFor, noteFor, recFromItem, rxAdd, rxClash, rxNeedsCheck, setChart, stepFor } from './draft.js';
import { dropItem, handOver } from './visit.js';

// Patient in the chair: form card, chart, today's treatment record, hand over.
export function Consult({ db, cur, d }) {
  const p = P(db, cur.pid), set = (patch) => setUi({ doc: { ...d, ...patch } });
  const cs = openCases(db, p.id), c = db.cases.find((x) => x.id === d.caseId), items = c ? c.items : [];
  const used = new Set(d.recs.map((r) => r.planItemId).filter(Boolean)), pending = items.filter((x) => !x.done && !x.dropped && !used.has(x.id));
  const notDone = pendingPlan(db, p.id).filter((x) => !used.has(x.id)); // every open plan, oldest first
  // only work never started goes in the red box; sittings under way and lab work are shown calmly
  const todo = notDone.filter((x) => pendingLabel(db, x).tone === 'todo'), underWay = notDone.filter((x) => !todo.includes(x));
  // A plan stays open while anything is still planned or a next visit is asked for.
  const measuring = d.recs.some((r) => r.name && r.when === 'measure'), orders = labFor(db, p.id);
  const closeIt = d.close ?? (pending.length === 0 && !d.nextIn && !d.recs.some((r) => r.name && ['later', 'measure', 'sitting'].includes(r.when)));
  const sitNo = (r) => (items.find((x) => x.id === r.planItemId)?.sittings || 0) + 1;
  const nextReason = d.reasonTouched ? d.nextReason : nextReasonFor(d.recs, notDone, p.cat);
  // Clinical notes start from each treatment's usual note; the doctor can change every word.
  const notes = d.notesTouched ? d.notes : [...new Set(d.recs.map((r) => noteFor(db, r, sitNo(r))).filter(Boolean))].join(' ');
  const lastRx = db.visits.filter((v) => v.pid === p.id && v.rx).sort((a, b) => b.date.localeCompare(a.date))[0]?.rx;
  const addRx = (text) => {
    const r = rxAdd(d.rx, text), c = r.added && rxClash(p, r.added);
    if (!r.added) return toast('Already in the prescription');
    if (!c) return set({ rx: r.rx, rxOk: r.rx });
    setAsk({ msg: `${p.name} has an allergy noted: ${c.allergy}. Add “${c.line}” anyway?`, yes: 'Add anyway', onYes: () => set({ rx: r.rx, rxOk: r.rx }),
      // Cancel on "Repeat last prescription": the other medicines still go in, only the clashing ones are left out
      onNo: () => { const rest = r.added.split('\n').filter((l) => !c.lines.includes(l)).join('\n'); if (rest) { const x = rxAdd(d.rx, rest).rx; set({ rx: x, rxOk: x }); } } });
  };
  const filled = d.recs.filter((r) => r.name && r.when !== 'later'), later = d.recs.filter((r) => r.name && r.when === 'later').length, noPrice = filled.filter((r) => r.price === '').length, tot = sum(filled, (r) => +r.price || 0);
  const setRec = (i, patch) => set({ recs: d.recs.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const pickSvc = (i, v) => {
    const s = v && v !== 'other' ? SV(db, v) : null, r = d.recs[i];
    // choosing something that is already planned picks up its teeth and price, and ticks the plan
    const plan = s && items.find((x) => !x.done && !used.has(x.id) && x.name === s.name);
    const when = r.when === 'later' ? 'later' : plan?.sittings ? 'sitting' : stepFor(db, p.id, s);
    setRec(i, { svcId: v, planItemId: plan?.id || null, name: s ? s.name : '', when, teeth: r.teeth || (plan ? plan.teeth.join(', ') : ''), price: when === 'fit' || plan?.sittings ? '0' : plan?.price ? String(plan.price) : s ? (s.price ? String(s.price) : '') : r.price });
  };
  const opts = (cat) => db.services.filter((x) => x.cat === cat && x.active && !x.other).map((x) => <option key={x.id} value={x.id}>{x.name}{x.price ? ' · ' + inr(x.price) : ''}</option>);
  // Marking keeps the teeth selected, so the same teeth can go straight into a treatment row.
  const mark = (m) => {
    const was = { ...(d.marked || {}) }; d.teeth.forEach((n) => { if (!(n in was)) was[n] = db.charts[p.id]?.[n] || ''; }); // remembered so a wrong mark can be undone
    update((x) => setChart(x, p.id, Object.fromEntries(d.teeth.map((n) => [n, m]))));
    set({ marked: was });
  };
  // Pressing a tooth marked during this visit again takes the mark back off.
  const pressTooth = (n) => {
    if (d.teeth.includes(n) && d.marked && n in d.marked && (db.charts[p.id]?.[n] || '') !== d.marked[n]) {
      const back = d.marked[n], rest = { ...d.marked }; delete rest[n];
      update((x) => setChart(x, p.id, { [n]: back }, true));
      set({ teeth: d.teeth.filter((x) => x !== n), marked: rest }); toast(`Mark on tooth ${n} removed`);
      return;
    }
    set({ teeth: d.teeth.includes(n) ? d.teeth.filter((x) => x !== n) : [...d.teeth, n] });
  };
  // Selected teeth go to the first row that has a treatment but no teeth yet, else to a new row. Nothing is overwritten.
  const teethToRec = () => {
    const tt = [...d.teeth].sort().join(', '), k = d.recs.findIndex((r) => !r.teeth && (!r.svcId || SV(db, r.svcId)?.marks || r.svcId === 'other'));
    set({ recs: k >= 0 ? d.recs.map((r, j) => (j === k ? { ...r, teeth: tt } : r)) : [...d.recs, blankRec(tt)], teeth: [] });
  };
  // Typed medicines are checked too: once, when printing or handing over, and not again for the same text.
  const rxOkay = (then) => { const c = rxNeedsCheck(p, d); if (!c) return then(); setAsk({ msg: `${p.name} has an allergy noted: ${c.allergy}. The prescription has “${c.line}”. Continue anyway?`, yes: 'Continue', onYes: () => { set({ rxOk: d.rx }); then(); } }); };
  const fromPlan = (it) => {
    const r = recFromItem(db, it, p.id), other = it.caseId && it.caseId !== d.caseId, recs = other ? d.recs.map((x) => ({ ...x, planItemId: null })) : d.recs, e = recs.findIndex((x) => !x.name);
    set({ recs: e >= 0 ? recs.map((x, j) => (j === e ? r : x)) : [...recs, r], ...(other ? { caseId: it.caseId, close: null } : {}) });
  };
  const [dropping, setDropping] = useState(null); // { x, why }: the planned item being dropped and the reason typed so far
  const drop = (x) => setDropping({ x, why: '' }); // blank saves as "Not needed"
  const [ask, setAsk] = useState(null); // allergy question: { msg, yes, onYes, onNo }
  const complaint = cur.complaint ? ["Today's complaint", cur.complaint] : p.complaint ? [p.created ? `Complaint noted ${fmtD(p.created)}` : 'Complaint', p.complaint] : null;
  const save = () => rxOkay(() => { if (run((x) => handOver(x, { ...d, nextReason, notes, close: closeIt })).ok) setUi({ doc: null }); });
  return (
    <>
      <div className="inchair" data-testid="in-chair"><i />In your chair since {cur.inTime || cur.time} · token {cur.token} · {cur.byDoctor ? 'called in by you' : 'sent in by reception'}</div>
      <Head title={`${p.title} ${p.name}`} sub={`${cur.source} · ${procOf(db, p.id)}`}><button type="button" className="btn ghost" onClick={() => setUi({ peek: p.id })}>Case sheet</button>
        {/* the doctor usually hands these over himself, before the patient goes back to reception */}
        <button type="button" className="btn ghost" onClick={() => (d.rx.trim() ? rxOkay(() => setUi({ print: <RxPrint db={db} visit={{ pid: p.id, date: today(), rx: d.rx }} /> })) : toast('Add the medicines under Prescription first'))}>Print prescription</button>
        <button type="button" className="btn ghost" onClick={() => { setUi({ repPid: p.id }); go('/reports/new'); }}>Write report</button></Head>
      <FormCard p={p} />
      {complaint && <p className="sm" style={{ margin: '10px 0' }}><b>{complaint[0]}:</b> {complaint[1]}</p>}
      {todo.length > 0 && (
        <div className="labnote" data-testid="not-done"><b>Not done yet:</b>
          {todo.map((x) => <div key={x.id} style={{ marginTop: 4 }}><button type="button" className="linkbtn" onClick={() => fromPlan(x)}>{itemText(x)}</button> · advised {fmtD(x.since)} ({agoText(x.since, today())}) · <button type="button" className="linkbtn" aria-label={`Drop ${itemText(x)}`} onClick={() => drop(x)}>Drop</button></div>)}
          <div className="sm muted" style={{ marginTop: 4 }}>Tap a treatment to add it to today's record.</div>
        </div>
      )}
      {underWay.map((x) => <p key={x.id} className="sm" data-testid="under-way" style={{ margin: '6px 0' }}><button type="button" className="linkbtn" onClick={() => fromPlan(x)}>{pendingLabel(db, x).text}</button></p>)}
      {orders.map((o) => <p key={o.id} className={'labnote' + (o.status === 'arrived' ? ' in' : '')}><b>{labText(o)}</b> {o.status === 'arrived' ? `has arrived from the lab (${fmtD(o.arrivedOn)}). Ready to fit.` : o.status === 'picked' ? `is with the lab${o.lab ? ', ' + o.lab : ''}${o.expected ? ', due back ' + fmtD(o.expected) : ''}.` : `was measured on ${fmtD(o.measuredOn)} and has not been collected by the lab yet.`}</p>)}
      <div className="panel">
        <div className="ph"><h2>Examination</h2>
          {cs.length > 0 && <select style={{ width: 'auto' }} aria-label="Treatment plan" value={d.caseId} onChange={(e) => set({ caseId: e.target.value, close: null, reasonTouched: false, recs: d.recs.map((r) => ({ ...r, planItemId: null })) })}>{cs.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}<option value="new">+ New plan</option></select>}
        </div>
        <Segmented label="Teeth shown" value={d.milk ? 'milk' : 'adult'} options={[['adult', 'Adult teeth'], ['milk', 'Milk teeth']]} onChange={(v) => set({ milk: v === 'milk', teeth: [] })} />
        <ToothChart chart={db.charts[p.id]} selected={d.teeth} k={d.milk ? 0.7 : 0.55} milk={d.milk} onToggle={pressTooth} />
        <p className="swipe-hint sm muted">Swipe the chart for {d.milk ? '61–65 and 71–75' : '21–28 and 31–38'} →</p>
        {d.teeth.length > 0 && (
          <div className="marks"><span className="sm muted">{d.teeth.join(', ')}:</span>
            {Object.entries(MARKS).map(([k, l]) => <button type="button" className="mk" key={k} onClick={() => mark(k)}><i style={{ background: `var(--t-${k})` }} />{l}</button>)}
            <button type="button" className="mk" onClick={() => mark('')}>Healthy</button><button type="button" className="mk" onClick={teethToRec}>Use for treatment</button>
          </div>
        )}
        <div className="sec" style={{ display: 'flex', justifyContent: 'space-between' }}><span>Treatment record · today</span><span className="sm muted" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>Price is optional. Leave it blank and reception will enter it.</span></div>
        <div className="rechd"><span>Treatment</span><span>Teeth</span><span>Price (₹)</span><span /></div>
        {d.recs.map((r, i) => (
          <div className="recrow" key={r.key}>
            <div>
              <select aria-label={`Treatment ${i + 1}`} value={r.svcId} onChange={(e) => pickSvc(i, e.target.value)}>
                <option value="">Choose treatment…</option>{svcCats(db.services).map((c) => <optgroup key={c} label={catName(c)}>{opts(c)}</optgroup>)}<option value="other">Other (type it)</option>
              </select>
              {r.svcId === 'other' && <input value={r.name} placeholder="Type the treatment" aria-label={`Treatment ${i + 1} name`} style={{ marginTop: 6 }} onChange={(e) => setRec(i, { name: e.target.value })} />}
              {r.name && <select className="stepsel" aria-label={`Step for treatment ${i + 1}`} value={r.when || 'done'} onChange={(e) => setRec(i, { when: e.target.value, price: e.target.value === 'fit' && r.price === String(SV(db, r.svcId)?.price) ? '0' : r.price })}>
                {SV(db, r.svcId)?.lab ? <><option value="measure">Measurement taken today (goes to the supplier)</option><option value="fit">Fixed today</option></>
                  : <><option value="done">{sitNo(r) > 1 ? `Sitting ${sitNo(r)} today, treatment completed` : 'Completed today'}</option><option value="sitting">Sitting {sitNo(r)} today, more sittings needed</option></>}
                <option value="later">Planned for a later visit</option>
              </select>}
            </div>
            <input value={r.teeth} placeholder="Teeth" aria-label={`Teeth for treatment ${i + 1}`} onChange={(e) => setRec(i, { teeth: e.target.value })} />
            <input type="number" min="0" value={r.price} placeholder="Reception" aria-label={`Price for treatment ${i + 1} (optional)`} onChange={(e) => setRec(i, { price: e.target.value })} />
            <button type="button" className="icon" aria-label={`Remove treatment ${i + 1}`} onClick={() => set({ recs: d.recs.length > 1 ? d.recs.filter((_, j) => j !== i) : [blankRec()] })}>×</button>
          </div>
        ))}
        <button type="button" className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => set({ recs: [...d.recs, blankRec([...d.teeth].sort().join(', '))], teeth: [] })}>+ Add treatment</button>
        <label style={{ marginTop: 12 }}>Clinical notes<textarea rows="2" value={notes} placeholder="Findings and what was done. Filled in from the treatments you choose." onChange={(e) => set({ notes: e.target.value, notesTouched: true })} /></label>
        <label>Remarks for the register (optional)<input value={d.remarks} placeholder="Shown in the patient register" onChange={(e) => set({ remarks: e.target.value })} /></label>
        <div className="sec">Next visit</div>
        {measuring && <p className="sm muted" style={{ margin: '-4px 0 8px' }}>Lab work goes to the supplier. Reception books the fixing at checkout, allowing the lab 5 working days.</p>}
        <div className="chips" role="group" aria-label="Next visit">{NEXTS.map(([v, l]) => <button type="button" key={v} className={'chip' + (d.nextIn === v ? ' on' : '')} aria-pressed={d.nextIn === v} onClick={() => set({ nextIn: v })}>{l}</button>)}</div>
        {d.nextIn && <input value={nextReason} aria-label="Reason for next visit" placeholder="Reason, e.g. Review" style={{ marginBottom: 8 }} onChange={(e) => set({ nextReason: e.target.value, reasonTouched: true })} />}
        <div className="lbl" style={{ marginTop: 12 }}>This treatment plan is</div><Segmented label="This treatment plan is" value={closeIt ? 'done' : 'open'} options={[['open', 'Ongoing'], ['done', 'Completed']]} onChange={(v) => set({ close: v === 'done' })} />
        <details className="more" open={!!d.rx}><summary>Prescription{d.rx ? ' ✓' : ''}</summary>
          {p.allergy && <p className="warnline">Allergic to {p.allergy}</p>}
          <div className="quick">{lastRx && <button type="button" className="rxchip" onClick={() => addRx(lastRx)}>+ Repeat last prescription</button>}{(db.clinic.rx || RX).map((r) => <button type="button" className="rxchip" key={r} onClick={() => addRx(r)}>+ {r.split(',')[0]}</button>)}</div>
          <textarea rows="3" aria-label="Prescription" value={d.rx} onChange={(e) => set({ rx: e.target.value })} />
        </details>
        <details className="more"><summary>Previous visits</summary><VisitsList db={db} pid={p.id} n={5} /></details>
      </div>
      <div className="savebar">
        <div><b>{filled.length ? filled.map((r) => r.name).join(', ') : 'Choose what you did today'}</b>
          <span>{filled.length ? (tot ? inr(tot) : '') + (noPrice ? `${tot ? ' + ' : ''}${noPrice} price${noPrice > 1 ? 's' : ''} for reception` : '') : ''}{later ? ` · ${later} planned for later` : ''}{d.nextIn ? ' · next in ' + NEXTS.find((n) => n[0] === d.nextIn)[1] : ''}</span></div>
        <button type="button" className="btn primary lg" onClick={save}>Hand over to reception</button>
      </div>
      {dropping && (
        <Modal title={`Drop ${itemText(dropping.x)}?`} onClose={() => setDropping(null)} maxWidth={460}>
          <label>Why is it no longer needed?<input data-autofocus value={dropping.why} placeholder="Not needed (or e.g. RCT instead)" onChange={(e) => setDropping({ ...dropping, why: e.target.value })} /></label>
          <p className="sm muted">It stays on the case sheet, crossed out, with this reason.</p>
          <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn ghost" onClick={() => setDropping(null)}>Cancel</button>
            <button type="button" className="btn primary" onClick={() => { run((dd) => dropItem(dd, dropping.x.caseId, dropping.x.id, dropping.why.trim() || 'Not needed')); setDropping(null); }}>Drop it</button>
          </div>
        </Modal>
      )}
      {ask && (
        <Modal title="Allergy" onClose={() => { setAsk(null); ask.onNo?.(); }} maxWidth={460}>
          <p className="warnline" style={{ margin: 0 }}>{ask.msg}</p>
          <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn ghost" data-autofocus onClick={() => { setAsk(null); ask.onNo?.(); }}>Cancel</button>
            <button type="button" className="btn primary" onClick={() => { setAsk(null); ask.onYes(); }}>{ask.yes}</button>
          </div>
        </Modal>
      )}
    </>
  );
}
