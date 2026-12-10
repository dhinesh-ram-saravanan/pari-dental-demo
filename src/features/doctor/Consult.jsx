import { useState } from 'react';
import { MARKS, NEXTS, RX, catName, svcCats } from '../../core/constants.js';
import { fmtD, today } from '../../core/format.js';
import { go, run, setUi, toast, update } from '../../core/store.js';
import { FormCard, Head } from '../../shared/PatientBits.jsx';
import { pendingLabel } from '../../shared/caseSheet.js';
import { P, SV, itemText, pendingPlan, procOf } from '../../shared/patients.js';
import Modal from '../../shared/ui/Modal.jsx';
import ToothChart from '../../shared/ui/ToothChart.jsx';
import { Segmented } from '../../shared/ui/controls.jsx';
import ImpressionForm from '../lab/ImpressionForm.jsx';
import { labDue, labFor, labText } from '../lab/lab.js';
import { printCase } from '../patients/RecordPrint.jsx';
import { RxPrint } from './RxPrint.jsx';
import { blankRec, nextFor, nextReasonOf, noteFor, recFromItem, rxAdd, rxClash, rxNeedsCheck, setChart, stepFor } from './draft.js';
import { planHistory } from './history.js';
import { dropItem, handOver } from './visit.js';

// Patient in the chair. Like the paper record: one line per treatment (tooth · treatment · step · note),
// then the next sitting suggested. No rates here: prices come from the price list and reception takes the money.
export function Consult({ db, cur, d }) {
  const p = P(db, cur.pid), set = (patch) => setUi({ doc: { ...d, ...patch } });
  const c = db.cases.find((x) => x.id === d.caseId), items = c ? c.items : [];
  const used = new Set(d.recs.map((r) => r.planItemId).filter(Boolean)), pending = items.filter((x) => !x.done && !x.dropped && !used.has(x.id));
  const notDone = pendingPlan(db, p.id).filter((x) => !used.has(x.id)); // every open plan, oldest first
  // only work never started goes in the "Not done yet" box; sittings under way and lab work are shown calmly
  const todo = notDone.filter((x) => pendingLabel(db, x).tone === 'todo'), underWay = notDone.filter((x) => !todo.includes(x));
  const orders = labFor(db, p.id);
  const sitNo = (r) => (items.find((x) => x.id === r.planItemId)?.sittings || 0) + 1;
  // each line's note starts as the treatment's usual note for its step; the doctor can change every word
  const noteOf = (r) => (r.noteTouched ? r.note : noteFor(db, r, sitNo(r)));
  const open = pendingPlan(db, p.id), hist = (r) => { const x = r.planItemId && open.find((y) => y.id === r.planItemId); return x && !x.inProgress && !x.atLab ? planHistory(db, x) : null; };
  const recs = d.recs.map((r) => ({ ...r, note: noteOf(r) }));
  const notes = [...new Set(recs.filter((r) => r.name && r.when !== 'later').map((r) => r.note).filter(Boolean))].join(' ');
  const next = d.next || nextFor(d.recs, notDone), nextReason = nextReasonOf(next, p.cat);
  // "When" starts at 1 month for braces and at the lab's due date after an impression; otherwise None (reception still gets the reason)
  const imp = d.recs.find((r) => r.name && r.when === 'measure'), due = imp && (imp.lab?.expected || labDue(today()));
  const labIn = due && String(Math.round((new Date(due + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 864e5));
  const whens = labIn && !NEXTS.some(([v]) => v === labIn) ? [...NEXTS, [labIn, `Lab due ${fmtD(due)}`]] : NEXTS;
  const nextIn = d.nextIn ?? (p.cat === 'o' || SV(db, next.svcId)?.cat === 'o' ? '30' : labIn || '');
  // Today's work goes into the open plan only when a line belongs to it; anything else starts a new plan.
  const caseId = c && d.recs.some((r) => r.name && (r.planItemId || items.some((x) => !x.done && !x.dropped && x.name === r.name))) ? d.caseId : 'new';
  // the plan stays open while anything is still planned or a next sitting is suggested
  const closeIt = d.close ?? ((caseId === 'new' || pending.length === 0) && !next.name && !nextIn && !d.recs.some((r) => r.name && ['later', 'measure', 'sitting'].includes(r.when)));
  const lastRx = db.visits.filter((v) => v.pid === p.id && v.rx).sort((a, b) => b.date.localeCompare(a.date))[0]?.rx;
  const addRx = (text) => {
    const r = rxAdd(d.rx, text), c = r.added && rxClash(p, r.added);
    if (!r.added) return toast('Already in the prescription');
    if (!c) return set({ rx: r.rx, rxOk: r.rx });
    setAsk({ msg: `${p.name} has an allergy noted: ${c.allergy}. Add “${c.line}” anyway?`, yes: 'Add anyway', onYes: () => set({ rx: r.rx, rxOk: r.rx }),
      // Cancel on "Repeat last prescription": the other medicines still go in, only the clashing ones are left out
      onNo: () => { const rest = r.added.split('\n').filter((l) => !c.lines.includes(l)).join('\n'); if (rest) { const x = rxAdd(d.rx, rest).rx; set({ rx: x, rxOk: x }); } } });
  };
  const filled = d.recs.filter((r) => r.name && r.when !== 'later'), later = d.recs.filter((r) => r.name && r.when === 'later').length;
  const setRec = (i, patch) => set({ recs: d.recs.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const setNext = (patch) => set({ next: { ...next, ...patch } });
  // The price is still worked out here (from the plan or the price list) but never shown: reception sees it at checkout.
  const pickSvc = (i, v) => {
    const s = v && v !== 'other' ? SV(db, v) : null, r = d.recs[i];
    // choosing something that is already planned picks up its teeth and price, and ticks the plan
    const plan = s && items.find((x) => !x.done && !x.dropped && !used.has(x.id) && x.name === s.name);
    const when = r.when === 'later' ? 'later' : plan?.sittings ? 'sitting' : stepFor(db, p.id, s);
    setRec(i, { svcId: v, planItemId: plan?.id || null, name: s ? s.name : '', when, noteTouched: false, teeth: r.teeth || (plan ? plan.teeth.join(', ') : ''), price: when === 'fit' || plan?.sittings ? '0' : plan?.price ? String(plan.price) : s?.price ? String(s.price) : '' });
  };
  const [impress, setImpress] = useState(null); // index of the treatment line whose impression form is open
  const setStep = (i, when) => { const r = d.recs[i]; if (when === 'measure') setImpress(i); setRec(i, { when, noteTouched: false, price: when === 'fit' && r.price === String(SV(db, r.svcId)?.price) ? '0' : r.price }); };
  const steps = (r) => {
    const s = SV(db, r.svcId), n = sitNo(r);
    if (s?.lab) return [['measure', 'Impression taken'], ['fit', 'Fixed today'], ['later', 'Plan for later']];
    return [['done', n > 1 ? `Done today (sitting ${n}, completed)` : 'Done today'], ['sitting', `Sitting ${n}`], ['later', 'Plan for later']];
  };
  const svcOpts = <><option value="">Choose treatment…</option>{svcCats(db.services).map((k) => <optgroup key={k} label={catName(k)}>{db.services.filter((x) => x.cat === k && x.active && !x.other).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}<option value="other">Other (type it)</option></>;
  // Marking keeps the teeth selected, so the same teeth can go straight into a treatment line.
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
  // Selected teeth go to the first line that has no teeth yet, else to a new line. Nothing is overwritten.
  const teethToRec = () => {
    const tt = [...d.teeth].sort().join(', '), k = d.recs.findIndex((r) => !r.teeth);
    set({ recs: k >= 0 ? d.recs.map((r, j) => (j === k ? { ...r, teeth: tt } : r)) : [...d.recs, blankRec(tt)], teeth: [] });
  };
  // Typed medicines are checked too: once, when printing or handing over, and not again for the same text.
  const rxOkay = (then) => { const c = rxNeedsCheck(p, d); if (!c) return then(); setAsk({ msg: `${p.name} has an allergy noted: ${c.allergy}. The prescription has “${c.line}”. Continue anyway?`, yes: 'Continue', onYes: () => { set({ rxOk: d.rx }); then(); } }); };
  const fromPlan = (it) => {
    const r = recFromItem(db, it, p.id), other = it.caseId && it.caseId !== d.caseId, rs = other ? d.recs.map((x) => ({ ...x, planItemId: null })) : d.recs, e = rs.findIndex((x) => !x.name);
    set({ recs: e >= 0 ? rs.map((x, j) => (j === e ? r : x)) : [...rs, r], ...(other ? { caseId: it.caseId, close: null } : {}) });
  };
  const [dropping, setDropping] = useState(null); // { x, why }: the planned item being dropped and the reason typed so far
  const drop = (x) => setDropping({ x, why: '' }); // blank saves as "Not needed"
  const [ask, setAsk] = useState(null); // allergy question: { msg, yes, onYes, onNo }
  const complaint = cur.complaint ? ["Today's complaint", cur.complaint] : null; // the form's complaint is on the form card
  const save = () => rxOkay(() => { if (run((x) => handOver(x, { ...d, nextIn, caseId, recs, notes, next: next.name ? next : null, nextReason, close: closeIt })).ok) setUi({ doc: null }); });
  const field = { display: 'block', fontSize: 12, color: 'var(--muted)', fontWeight: 500, margin: 0 };
  return (
    <>
      <div className="inchair" data-testid="in-chair"><i />In your chair since {cur.inTime || cur.time} · token {cur.token} · {cur.byDoctor ? 'called in by you' : 'sent in by reception'}</div>
      <Head title={`${p.title} ${p.name}`} sub={`${cur.source} · ${procOf(db, p.id)}`}>
        <button type="button" className="btn ghost" onClick={() => printCase(db, p)}>Case sheet: print or save PDF</button>
        <button type="button" className="btn ghost" onClick={() => setUi({ peek: p.id })}>Case sheet</button>
        {/* the doctor usually hands these over himself, before the patient goes back to reception */}
        <button type="button" className="btn ghost" onClick={() => (d.rx.trim() ? rxOkay(() => setUi({ print: <RxPrint db={db} visit={{ pid: p.id, date: today(), rx: d.rx }} /> })) : toast('Add the medicines under Prescription first'))}>Print prescription</button>
        <button type="button" className="btn ghost" onClick={() => { setUi({ repPid: p.id }); go('/reports/new'); }}>Write report</button></Head>
      <FormCard p={p} />
      {complaint && <p className="sm" style={{ margin: '10px 0' }}><b>{complaint[0]}:</b> {complaint[1]}</p>}
      {todo.length > 0 && (
        <div className="labnote" data-testid="not-done"><b>Not done yet</b>
          {todo.map((x) => { const h = planHistory(db, x); return (
            <div key={x.id} style={{ marginTop: 8 }}>
              <button type="button" className="linkbtn" style={{ fontWeight: 600 }} onClick={() => fromPlan(x)}>{h.what}</button> <span className="muted">— {h.planned}</span>
              {h.note && <div>{h.note}</div>}
              {h.missed && <div style={{ color: 'var(--bad)', fontWeight: 600 }}>{h.missed}</div>}
              <button type="button" className="linkbtn sm" aria-label={`Drop ${itemText(x)}`} onClick={() => drop(x)}>Drop</button>
            </div>); })}
          <div className="sm muted" style={{ marginTop: 8 }}>Tap a treatment to add it to today's record.</div>
        </div>
      )}
      {underWay.map((x) => <p key={x.id} className="sm" data-testid="under-way" style={{ margin: '6px 0' }}><button type="button" className="linkbtn" onClick={() => fromPlan(x)}>{pendingLabel(db, x).text}</button></p>)}
      {orders.filter((o) => !underWay.some((x) => x.labOrder?.id === o.id)).map((o) => <p key={o.id} className={'labnote' + (o.status === 'arrived' ? ' in' : '')}><b>{labText(o)}</b> {o.status === 'arrived' ? `has arrived from the lab (${fmtD(o.arrivedOn)}). Ready for fixing.` : o.status === 'picked' ? `is with the lab${o.lab ? ', ' + o.lab : ''}${o.expected ? ', due back ' + fmtD(o.expected) : ''}.` : `impression taken on ${fmtD(o.measuredOn)}; the lab has not collected it yet.`}</p>)}
      <div className="panel">
        <div className="ph"><h2>Treatment record · today</h2></div>
        {recs.map((r, i) => (
          <div key={r.key} data-testid="tx-line" style={{ padding: '10px 0', borderTop: i ? '1px solid var(--line)' : 0 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '96px minmax(0,1fr) 36px', gap: 10, alignItems: 'end' }}>
              <label style={field}>Tooth<input value={r.teeth} placeholder="e.g. 36" inputMode="numeric" aria-label={`Teeth for treatment ${i + 1}`} style={{ margin: '4px 0 0' }} onChange={(e) => setRec(i, { teeth: e.target.value })} /></label>
              <label style={field}>Treatment<select aria-label={`Treatment ${i + 1}`} value={r.svcId} style={{ margin: '4px 0 0' }} onChange={(e) => pickSvc(i, e.target.value)}>{svcOpts}</select></label>
              <button type="button" className="icon" aria-label={`Remove treatment ${i + 1}`} onClick={() => set({ recs: d.recs.length > 1 ? d.recs.filter((_, j) => j !== i) : [blankRec()] })}>×</button>
            </div>
            {r.svcId === 'other' && <input value={r.name} placeholder="Type the treatment" aria-label={`Treatment ${i + 1} name`} style={{ margin: '8px 0 0' }} onChange={(e) => setRec(i, { name: e.target.value })} />}
            {r.name && <>
              <div className="chips" role="group" aria-label={`Step for treatment ${i + 1}`} style={{ margin: '10px 0 0' }}>
                {steps(r).map(([v, l]) => <button type="button" key={v} className={'chip' + ((r.when || 'done') === v ? ' on' : '')} aria-pressed={(r.when || 'done') === v} onClick={() => setStep(i, v)}>{l}</button>)}
              </div>
              {r.when === 'measure' && <p className="sm muted" style={{ margin: '6px 0 0' }}>{r.lab ? `To ${r.lab.lab} · ${r.lab.work}${r.lab.shade ? ' · shade ' + r.lab.shade : ''} · due ${fmtD(r.lab.expected)}${r.lab.urgent ? ' · urgent' : ''}. ` : 'Goes to the lab. '}<button type="button" className="linkbtn" onClick={() => setImpress(i)}>{r.lab ? 'Change lab details' : 'Add lab details'}</button> · Reception books the fixing at checkout.</p>}
              {hist(r) && <p className="sm muted" data-testid="row-history" style={{ margin: '6px 0 0' }}>{hist(r).planned}{hist(r).note && ' · ' + hist(r).note}{hist(r).missed && <b style={{ color: 'var(--bad)' }}> · {hist(r).missed}</b>}</p>}
              <input value={r.note} placeholder="Note (what was found or done)" aria-label={`Note for treatment ${i + 1}`} style={{ margin: '8px 0 0' }} onChange={(e) => setRec(i, { note: e.target.value, noteTouched: true })} />
            </>}
          </div>
        ))}
        <p className="sm muted" style={{ margin: '8px 0 0' }}>Plan for later = still to be done. Next sitting = what the next appointment is for.</p>
        <button type="button" className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => set({ recs: [...d.recs, blankRec([...d.teeth].sort().join(', '))], teeth: [] })}>+ Add another treatment</button>

        <div className="sec">Next sitting suggested</div>
        <div style={{ display: 'grid', gridTemplateColumns: '96px minmax(0,1fr)', gap: 10, alignItems: 'end' }}>
          <label style={field}>Tooth<input value={next.teeth} placeholder="e.g. 36" inputMode="numeric" aria-label="Tooth for next sitting" style={{ margin: '4px 0 0' }} onChange={(e) => setNext({ teeth: e.target.value })} /></label>
          <label style={field}>Treatment<select aria-label="Treatment for next sitting" value={next.svcId || (next.name ? 'other' : '')} style={{ margin: '4px 0 0' }} onChange={(e) => { const s = SV(db, e.target.value); setNext({ svcId: e.target.value, name: s ? s.name : '' }); }}>{svcOpts}</select></label>
        </div>
        {next.svcId === 'other' && <input value={next.name} placeholder="Type the treatment" aria-label="Next sitting treatment name" style={{ margin: '8px 0 0' }} onChange={(e) => setNext({ name: e.target.value })} />}
        <input value={next.note} placeholder="Note, e.g. obturation; check pain" aria-label="Note for next sitting" style={{ margin: '8px 0' }} onChange={(e) => setNext({ note: e.target.value })} />
        <div className="chips" role="group" aria-label="Next visit">{whens.map(([v, l]) => <button type="button" key={v} className={'chip' + (nextIn === v ? ' on' : '')} aria-pressed={nextIn === v} onClick={() => set({ nextIn: v })}>{l}</button>)}</div>
        {next.name && <p className="sm muted" style={{ margin: 0 }}>Reception books: <b style={{ color: 'var(--ink)' }}>{nextReason}</b></p>}

        <details className="more" open={!!d.rx}><summary>Prescription{d.rx ? ' ✓' : ''}</summary>
          {p.allergy && <p className="warnline">Allergic to {p.allergy}</p>}
          <div className="quick">{lastRx && <button type="button" className="rxchip" onClick={() => addRx(lastRx)}>+ Repeat last prescription</button>}{(db.clinic.rx || RX).map((r) => <button type="button" className="rxchip" key={r} onClick={() => addRx(r)}>+ {r.split(',')[0]}</button>)}</div>
          <textarea rows="3" aria-label="Prescription" value={d.rx} onChange={(e) => set({ rx: e.target.value })} />
        </details>
        <details className="more"><summary>Tooth chart (optional)</summary>
          <Segmented label="Teeth shown" value={d.milk ? 'milk' : 'adult'} options={[['adult', 'Adult teeth'], ['milk', 'Milk teeth']]} onChange={(v) => set({ milk: v === 'milk', teeth: [] })} />
          <ToothChart chart={db.charts[p.id]} selected={d.teeth} k={d.milk ? 0.7 : 0.55} milk={d.milk} onToggle={pressTooth} />
          <p className="swipe-hint sm muted">Swipe the chart for {d.milk ? '61–65 and 71–75' : '21–28 and 31–38'} →</p>
          {d.teeth.length > 0 && (
            <div className="marks"><span className="sm muted">{d.teeth.join(', ')}:</span>
              {Object.entries(MARKS).map(([k, l]) => <button type="button" className="mk" key={k} onClick={() => mark(k)}><i style={{ background: `var(--t-${k})` }} />{l}</button>)}
              <button type="button" className="mk" onClick={() => mark('')}>Healthy</button><button type="button" className="mk" onClick={teethToRec}>Use for treatment</button>
            </div>
          )}
          <p className="sm muted" style={{ margin: '6px 0 0' }}>Teeth typed on the treatment lines are marked on the chart when you hand over.</p>
        </details>
        <label style={{ marginTop: 12 }}>Remarks for the register (optional)<input value={d.remarks} placeholder="Shown in the patient register" onChange={(e) => set({ remarks: e.target.value })} /></label>
      </div>
      <div className="savebar">
        <div><b>{filled.length ? filled.map((r) => r.name + (r.teeth ? ' ' + r.teeth : '')).join(', ') : 'Choose what you did today'}</b>
          <span>{[later && `${later} planned for later`, next.name && 'Next: ' + nextReason, nextIn && 'in ' + whens.find((n) => n[0] === nextIn)[1]].filter(Boolean).join(' · ')}</span></div>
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
      {impress !== null && d.recs[impress] && (
        <ImpressionForm db={db} pid={p.id} svc={SV(db, d.recs[impress].svcId)} teeth={d.recs[impress].teeth.split(/[ ,]+/).filter(Boolean)}
          onSave={(lab) => { setRec(impress, { lab }); setImpress(null); }} onClose={() => setImpress(null)} />
      )}
    </>
  );
}
