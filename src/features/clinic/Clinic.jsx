import { useState } from 'react';
import { EXP_CATS, MARKS, catKey, catName, svcCats } from '../../core/constants.js';
import { fmtD, fmtS, inr, sum, today, uid } from '../../core/format.js';
import { go, resetDb, run, setUi, toast, useDb } from '../../core/store.js';
import { Head } from '../../shared/PatientBits.jsx';
import { remind } from '../../shared/contact.js';
import { P } from '../../shared/patients.js';
import { Segmented, Switch } from '../../shared/ui/controls.jsx';
import Modal from '../../shared/ui/Modal.jsx';
import { decideApproval, pendingAppr } from '../billing/payments.js';
import { TeamTable } from './Team.jsx';

// The stock a treatment takes each time it is done; it comes off the shelf when the doctor hands over.
function StockUsed({ db, s, edit, onClose }) {
  const [f, setF] = useState({ itemId: '', qty: '1' }), uses = s.uses || [], item = (id) => db.inventory.find((i) => i.id === id);
  const label = (u) => `${u.qty} × ${item(u.itemId)?.name || 'item no longer in stock'}`;
  const save = (next, msg) => edit(s.id, { uses: next }, msg);
  const add = (e) => {
    e.preventDefault(); const q = +f.qty;
    if (!f.itemId) return toast('Choose the stock item');
    if (!(Number.isInteger(q) && q > 0)) return toast('Quantity must be a whole number above 0');
    save([...uses.filter((u) => u.itemId !== f.itemId), { itemId: f.itemId, qty: q }], `${s.name} now uses ${q} × ${item(f.itemId).name}`); setF({ itemId: '', qty: '1' });
  };
  return (
    <Modal title={`Stock used · ${s.name}`} onClose={onClose}>
      <p className="sm muted">Taken from stock each time the doctor records this treatment as done.</p>
      <div className="list">
        {uses.map((u) => (
          <div className="li" key={u.itemId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{label(u)} <span className="muted">{item(u.itemId)?.unit}</span></span>
            <button type="button" className="btn sm ghost" onClick={() => save(uses.filter((x) => x !== u), `${s.name} no longer uses ${item(u.itemId)?.name || 'that item'}`)}>Remove</button>
          </div>
        ))}
        {!uses.length && <div className="empty"><p>No stock used yet.</p></div>}
      </div>
      <form className="bar" style={{ marginTop: 14 }} onSubmit={add}>
        <select aria-label="Stock item" value={f.itemId} onChange={(e) => setF({ ...f, itemId: e.target.value })}><option value="">Choose stock item</option>{db.inventory.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}</select>
        <input type="number" min="1" step="1" aria-label="Quantity each time" style={{ flex: '0 0 90px', minWidth: 0 }} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
        <button className="btn primary">Add</button>
      </form>
    </Modal>
  );
}

const stockText = (s) => (s.uses?.length ? `Uses ${s.uses.length} stock item${s.uses.length === 1 ? '' : 's'}` : 'No stock used');
function Prices({ db }) {
  const [f, setF] = useState({ name: '', price: '', cat: 'General' }), [stockFor, setStockFor] = useState(null), cats = svcCats(db.services);
  const edit = (id, patch, msg) => run((d) => { Object.assign(d.services.find((s) => s.id === id), patch); return { ok: true, msg }; });
  const taken = (name, id) => db.services.some((s) => s.id !== id && s.name.toLowerCase() === name.toLowerCase());
  // a new name follows the service into open plans, lab work and pending price changes; past visits keep the name they had
  const rename = (s, el) => {
    const n = el.value.trim();
    if (!n || n === s.name) { el.value = s.name; return; }
    if (taken(n, s.id)) { el.value = s.name; return toast(`“${n}” is already in the list`); }
    run((d) => {
      d.services.find((x) => x.id === s.id).name = n;
      d.cases.forEach((c) => c.items.forEach((x) => { if (x.svcId === s.id && !x.done) x.name = n; }));
      [...d.labOrders, ...d.approvals.filter((a) => a.status === 'pending')].forEach((x) => { if (x.svcId === s.id) x.name = n; });
      return { ok: true, msg: `${s.name} renamed to ${n}` };
    });
  };
  const setCat = (s, el) => { const c = catKey(el.value); if (!c) { el.value = catName(s.cat); return; } if (c !== s.cat) edit(s.id, { cat: c }, `${s.name} moved to ${catName(c)}`); };
  const add = (e) => {
    e.preventDefault(); const name = f.name.trim(), cat = catKey(f.cat) || 'g';
    if (!name || f.price === '') return toast('Enter the service name and rate');
    if (taken(name)) return toast(`“${name}” is already in the list`);
    run((d) => { d.services.push({ id: 's' + uid(), cat, name, price: +f.price, marks: '', note: '', active: true }); return { ok: true, msg: `Service added: ${name}, ${inr(+f.price)} (${catName(cat)})` }; });
    setF({ ...f, name: '', price: '' });
  };
  return (
    <>
      <p className="sm muted">The services on the prescription pad. Change a name, rate or category by typing over it.</p>
      <datalist id="dl-svc-cat">{cats.map((c) => <option key={c} value={catName(c)} />)}</datalist>
      {cats.filter((c) => db.services.some((s) => s.cat === c)).map((c) => (
        <div key={c}><div className="sec">{catName(c)}</div>
          <div className="list">{db.services.filter((s) => s.cat === c).map((s) => s.other ? (
            <div className="li price" key={s.id}>
              <div><b>Other</b> <span className="sm muted">· the doctor or reception types the name each time</span></div><span /><span />
              <Switch on={s.active} label="Other is offered" onChange={(v) => edit(s.id, { active: v }, 'Other' + (v ? ' is offered' : ' is hidden from the list'))} />
            </div>
          ) : (
            <div className="li price" key={s.id}>
              <div className="svc">
                <input className="cellin svcname" aria-label={`Name of ${s.name}`} defaultValue={s.name} key={s.name} onBlur={(e) => rename(s, e.target)} />
                <div className="svcmeta">
                  <input className="cellin svccat" list="dl-svc-cat" aria-label={`Category of ${s.name}`} defaultValue={catName(s.cat)} key={s.cat} onBlur={(e) => setCat(s, e.target)} />
                  {s.byDoctor && <span className="badge pri">added in treatment</span>}
                  <button type="button" className={'pill lab' + (s.lab ? ' on' : '')} aria-pressed={!!s.lab} title="Made by an outside supplier: measurement first, fixing when it arrives" onClick={() => edit(s.id, { lab: !s.lab }, s.name + (s.lab ? ' no longer needs lab work' : ' is now lab work: measurement, then fixing'))}>{s.lab ? 'Lab work' : 'Not lab work'}</button>
                  <button type="button" className={'pill' + (s.uses?.length ? ' on' : '')} aria-label={`${stockText(s)}: ${s.name}`} onClick={() => setStockFor(s.id)}>{stockText(s)}</button>
                </div>
              </div>
              <input type="number" min="0" defaultValue={s.price} key={s.price} aria-label={`Price of ${s.name}`} onBlur={(e) => { if (e.target.value === '' || !(+e.target.value >= 0)) { e.target.value = s.price; return; } if (+e.target.value !== s.price) edit(s.id, { price: +e.target.value }, `Price of ${s.name} changed from ${inr(s.price)} to ${inr(+e.target.value)}`); }} />
              <select aria-label={`${s.name} marks tooth as`} value={s.marks} onChange={(e) => edit(s.id, { marks: e.target.value }, e.target.value ? `${s.name} now marks the tooth chart as “${MARKS[e.target.value]}”` : `${s.name} no longer marks the tooth chart`)}><option value="">No chart mark</option>{Object.entries(MARKS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <Switch on={s.active} label={`${s.name} is offered`} onChange={(v) => edit(s.id, { active: v }, s.name + (v ? ' is offered' : ' is hidden from the list'))} />
            </div>
          ))}</div>
        </div>
      ))}
      <form className="bar" style={{ marginTop: 14 }} onSubmit={add}>
        <input placeholder="New service" aria-label="New service name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input type="number" min="0" placeholder="₹" aria-label="Price" style={{ flex: '0 0 110px', minWidth: 0 }} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
        <input list="dl-svc-cat" placeholder="Category" aria-label="Category" style={{ flex: '0 0 170px', minWidth: 0 }} value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })} />
        <button className="btn primary">Add</button>
      </form>
      <p className="sm muted">Choose a category, or type a new one.</p>
      {stockFor && <StockUsed db={db} s={db.services.find((x) => x.id === stockFor)} edit={edit} onClose={() => setStockFor(null)} />}
    </>
  );
}

function Approvals({ db }) {
  const pend = pendingAppr(db), hist = db.approvals.filter((a) => a.status !== 'pending');
  return (
    <>
      {pend.map((x) => (
        <div className="approve" key={x.id}>
          <span>Reception charged <b>{inr(x.price)}</b> for <b>{x.name}</b> ({P(db, x.pid)?.name}, {fmtD(x.date)}). Your list price is {inr(x.old)}. Make {inr(x.price)} the default?</span>
          <span className="row-actions"><button type="button" className="btn sm primary" onClick={() => run((d) => decideApproval(d, x.id, true))}>Set {inr(x.price)} as default</button><button type="button" className="btn sm ghost" onClick={() => run((d) => decideApproval(d, x.id, false))}>Keep {inr(x.old)}</button></span>
        </div>
      ))}
      {!pend.length && <p className="muted">Nothing to approve.</p>}
      <div className="sec">History</div>
      {hist.map((a) => <div className="row-item" key={a.id}><span>{a.name}: {inr(a.old)} → {inr(a.price)}</span><span className={'pill ' + (a.status === 'approved' ? 'done' : '')}>{a.status === 'approved' ? 'New default' : 'Kept old'}</span></div>)}
      {!hist.length && <p className="sm muted">None yet.</p>}
    </>
  );
}

function Expenses({ db }) {
  const [f, setF] = useState({ date: today(), category: EXP_CATS[0], item: '', amount: '', vendor: '' }), set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  // Typing an item entered before fills in its category, vendor and last amount.
  const past = (name) => [...db.expenses].reverse().find((e) => e.item.toLowerCase() === name.trim().toLowerCase());
  const setItem = (v) => { const e = past(v); setF((x) => ({ ...x, item: v, ...(e ? { category: e.category, vendor: e.vendor || x.vendor, amount: x.amount || String(e.amount) } : {}) })); };
  const del = (e) => { if (window.confirm(`Delete “${e.item}” (${inr(e.amount)})?`)) { run((d) => { d.expenses = d.expenses.filter((x) => x.id !== e.id); return { ok: true, msg: `Expense deleted: ${inr(e.amount)} for ${e.item} (${fmtD(e.date)})` }; }); } };
  const uniq = (k) => [...new Set(db.expenses.map((e) => e[k]).filter(Boolean))];
  const ex = db.expenses.filter((e) => e.date.startsWith(today().slice(0, 7))).sort((a, b) => b.date.localeCompare(a.date));
  const add = (e) => { e.preventDefault(); if (!f.item.trim() || !(+f.amount > 0)) return toast('Enter the item and an amount above 0'); run((d) => { d.expenses.push({ id: uid(), ...f, item: f.item.trim(), amount: +f.amount }); return { ok: true, msg: `Expense added: ${inr(+f.amount)} for ${f.item.trim()}${f.vendor.trim() ? ' from ' + f.vendor.trim() : ''}` }; }); setF({ ...f, item: '', amount: '', vendor: '' }); }; // date and category stay for the next entry
  return (
    <>
      <form className="bar" onSubmit={add}>
        <input type="date" aria-label="Date" style={{ flex: '0 0 auto', width: 'auto', minWidth: 0 }} value={f.date} max={today()} onChange={(e) => set('date', e.target.value)} />
        <select style={{ width: 'auto' }} aria-label="Category" value={f.category} onChange={(e) => set('category', e.target.value)}>{EXP_CATS.map((c) => <option key={c}>{c}</option>)}</select>
        <input placeholder="Item" aria-label="Item" list="dl-exp-item" value={f.item} onChange={(e) => setItem(e.target.value)} />
        <input placeholder="Vendor (optional)" aria-label="Vendor" list="dl-exp-vendor" value={f.vendor} onChange={(e) => set('vendor', e.target.value)} />
        <datalist id="dl-exp-item">{uniq('item').map((x) => <option key={x} value={x} />)}</datalist><datalist id="dl-exp-vendor">{[...new Set([...uniq('vendor'), ...db.inventory.flatMap((i) => i.batches.map((b) => b.vendor)).filter(Boolean)])].map((x) => <option key={x} value={x} />)}</datalist>
        <input type="number" min="1" placeholder="₹" aria-label="Amount" style={{ flex: '0 0 110px', minWidth: 0 }} value={f.amount} onChange={(e) => set('amount', e.target.value)} />
        <button className="btn primary">Add</button>
      </form>
      <div className="sec">This month · {inr(sum(ex, (e) => e.amount))}</div>
      <div className="list">{ex.map((e) => <div className="li" key={e.id}><div className="when">{fmtS(e.date).slice(0, 5)}</div><div><b>{e.item}</b><div className="what">{e.category}{e.vendor ? ' · ' + e.vendor : ''}</div></div><span className="row-actions">{inr(e.amount)}<button type="button" className="icon" aria-label={`Delete ${e.item}`} onClick={() => del(e)}>×</button></span></div>)}</div>
    </>
  );
}

function Settings({ db }) {
  const [f, setF] = useState({ name: db.clinic.name, phone: db.clinic.phone, addr: db.clinic.addr, email: db.clinic.email, template: db.clinic.template, pin: db.clinic.pin || '', rxText: (db.clinic.rx || []).join('\n') });
  const [sure, setSure] = useState(false);
  const sample = db.patients[0], unknown = (f.template.match(/\{\w+\}/g) || []).filter((t) => !['{name}', '{clinic}', '{reason}', '{date}', '{phone}'].includes(t));
  return (
    <>
    <form onSubmit={(e) => { e.preventDefault(); if (!/^\d{4}$/.test(f.pin)) return toast('The tablet PIN must be 4 digits'); const { rxText, ...rest } = f; run((d) => { const pinChanged = (d.clinic.pin || '') !== f.pin; Object.assign(d.clinic, rest, { rx: rxText.split('\n').map((x) => x.trim()).filter(Boolean) }); return { ok: true, msg: 'Clinic details saved' + (pinChanged ? '. Tablet exit PIN changed.' : '') }; }); }}>
      <div className="fgrid"><label>Clinic name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label><label>Phone<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label>Address (printed on forms)<input value={f.addr} onChange={(e) => setF({ ...f, addr: e.target.value })} /></label><label>Email<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label></div>
      <label>Reminder message<textarea rows="3" value={f.template} onChange={(e) => setF({ ...f, template: e.target.value })} /></label>
      <p className="sm muted">Use {'{name}'}, {'{clinic}'}, {'{reason}'}, {'{date}'} and {'{phone}'}.</p>
      {unknown.length > 0 && <p className="warnline">{unknown.join(', ')} will not be filled in. Check the spelling.</p>}
      <p className="sm" style={{ background: 'var(--sunk)', padding: '10px 12px', borderRadius: 10 }}><span className="muted">Preview: </span>{remind({ clinic: f }, sample, today(), 'Review', '10:30')}</p>
      <label>Prescription quick picks (one per line)<textarea rows="6" value={f.rxText} onChange={(e) => setF({ ...f, rxText: e.target.value })} /></label>
      <label style={{ maxWidth: 260 }}>Tablet exit PIN (4 digits)<input inputMode="numeric" value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>
      <p className="sm muted">Staff type this to leave the patient tablet screen. Demo only: it is stored in this browser, not secret.</p>
      <button className="btn primary">Save</button>
    </form>
    <div className="danger"><p className="sm muted" style={{ margin: '0 0 8px' }}>Demo only: puts back the sample clinic and removes everything entered.</p>
      <button type="button" className="btn ghost" onClick={() => setSure(true)}>Reset demo data</button></div>
    {sure && (
      <Modal title="Reset demo data?" onClose={() => setSure(false)} maxWidth={460}>
        <p>Are you sure? This removes everything entered and puts back the sample clinic. It cannot be undone.</p>
        <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn ghost" data-autofocus onClick={() => setSure(false)}>Cancel</button>
          <button type="button" className="btn primary" onClick={() => { resetDb(); setUi({ doc: null, co: null }); run(() => ({ ok: true, msg: 'Demo data reset' })); go('/doctor'); }}>Yes, remove everything</button>
        </div>
      </Modal>
    )}
    </>
  );
}

// Doctor's settings: prices, price approvals, expenses, team, reminder template.
export default function Clinic() {
  const db = useDb(), n = pendingAppr(db).length;
  const [tab, setTab] = useState('prices');
  return (
    <>
      <Head title="Clinic" />
      <div className="bar"><Segmented label="Section" value={tab} onChange={setTab} options={[['prices', 'Prices'], ['appr', 'Approvals' + (n ? ' ' + n : '')], ['exp', 'Expenses'], ['team', 'Team'], ['set', 'Settings']]} /></div>
      {tab === 'prices' && <Prices db={db} />}{tab === 'appr' && <Approvals db={db} />}{tab === 'exp' && <Expenses db={db} />}{tab === 'team' && <TeamTable />}{tab === 'set' && <Settings db={db} />}
    </>
  );
}
