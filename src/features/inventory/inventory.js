import { addDays, sum, today, uid } from '../../core/format.js';
import { addLog } from '../../core/logs.js';
export const invQty = (i) => sum(i.batches, (b) => b.qty);
export const nearExp = (i) => i.batches.filter((b) => b.qty > 0 && b.expiry).map((b) => b.expiry).sort()[0] || '';
// → [tone, label]
export function invStatus(i) {
  const q = invQty(i), e = nearExp(i), t = today();
  if (e && e < t) return ['bad', 'Expired'];
  if (q === 0) return ['bad', 'Out of stock'];
  if (q <= i.min) return ['pay', 'Low stock'];
  if (e && e <= addDays(t, 30)) return ['late', 'Expires soon'];
  return ['done', 'OK'];
}
export const invAlerts = (db) => (db.inventory || []).filter((i) => invStatus(i)[1] !== 'OK');

// Takes stock from the earliest expiry first. Returns { ok, msg, item, low } or { ok:false, msg }.
export function takeStock(db, itemId, qty, note) {
  const it = db.inventory.find((i) => i.id === itemId);
  let q = +qty;
  if (!(Number.isInteger(q) && q > 0)) return { ok: false, msg: 'Quantity must be a whole number above 0' };
  if (q > invQty(it)) return { ok: false, msg: `Only ${invQty(it)} in stock` };
  [...it.batches].filter((b) => b.qty > 0).sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'))
    .forEach((b) => { const k = Math.min(b.qty, q); b.qty -= k; q -= k; });
  db.invLog.push({ id: uid(), date: today(), itemId, type: 'out', qty: +qty, note: note || 'Used' });
  const left = invQty(it), low = left <= it.min;
  // the "Low stock: … is down to" wording is what the e2e journey checks
  const msg = `Stock used: ${qty} × ${it.name} (${it.unit}) — ${left} left` + (low ? ` · Low stock: ${it.name} is down to ${left}. Time to reorder.` : '');
  return { ok: true, msg, item: it, low };
}

// Adds a purchase batch and books its cost as an expense.
export function stockIn(db, f) {
  let it = db.inventory.find((i) => i.id === f.itemId);
  if (!it) { it = { id: 'i' + uid(), name: f.name.trim(), cat: f.cat, unit: (f.unit || '').trim() || 'unit', min: 0, batches: [] }; db.inventory.push(it); }
  const qty = +f.qty, cost = +f.cost, date = f.date || today(), vendor = (f.vendor || '').trim();
  it.min = +f.min || 0;
  it.batches.push({ id: uid(), qty, expiry: f.expiry || '', cost, date, vendor });
  db.invLog.push({ id: uid(), date, itemId: it.id, type: 'in', qty, note: 'Purchase' + (vendor ? ' · ' + vendor : '') });
  if (cost > 0) db.expenses.push({ id: uid(), date, category: it.cat === 'Instruments' ? 'Equipment' : 'Consumables', item: `${it.name} × ${qty}`, amount: cost, vendor });
  return it;
}

// → { field: message }
export function stockInErrors(f) {
  const E = {}, qty = +f.qty;
  if (!f.itemId && !(f.name || '').trim()) E.name = 'Enter the item name';
  if (!(Number.isInteger(qty) && qty > 0) || f.qty === '') E.qty = 'Quantity must be a whole number above 0';
  if (f.cost === '' || !(+f.cost >= 0)) E.cost = 'Enter the total cost (0 if free)';
  if (f.date && f.date > today()) E.date = 'The purchase date cannot be in the future';
  if (f.expiry && f.expiry < today()) E.expiry = 'That expiry date has already passed';
  if (f.min === '' || !(+f.min >= 0)) E.min = 'Enter the stock level to be alerted at';
  return E;
}
export const validateStockIn = (f) => Object.values(stockInErrors(f))[0] || '';

// Stock each treatment done today uses (service.uses: [{ itemId, qty }]). Never blocks a hand-over:
// takes what is there, and the low-stock alert speaks for the rest. Returns [{ itemId, qty }] actually taken.
export function deductForVisit(db, services, who) {
  const used = [];
  services.forEach((x) => {
    const s = db.services.find((y) => y.name === x.name);
    (s?.uses || []).forEach((u) => {
      const it = db.inventory.find((i) => i.id === u.itemId), q = it ? Math.min(u.qty, invQty(it)) : 0;
      if (q > 0 && takeStock(db, it.id, q, `Used in treatment: ${x.name}${x.teeth?.length ? ' ' + x.teeth.join(', ') : ''} for ${who}`).ok) used.push({ itemId: it.id, qty: q });
    });
  });
  if (used.length) addLog(db, 'Inventory', `Stock used for ${who}: ` + used.map((u) => { const it = db.inventory.find((i) => i.id === u.itemId); return `${u.qty} × ${it.name} (${it.unit})`; }).join(', '), 'doctor');
  return used;
}

// The visit was taken back: what it used goes back on the shelf, into the batch that expires first.
export function restoreForVisit(db, used = []) {
  // called by takeBack while the visit is still in db.visits, so it can be found by its own stockUsed list
  const v = used.length && db.visits.find((x) => x.stockUsed === used), who = v && db.patients.find((x) => x.id === v.pid)?.name;
  const put = [];
  used.forEach(({ itemId, qty }) => {
    const it = db.inventory.find((i) => i.id === itemId);
    if (!it?.batches.length) return;
    const t = today(), b = [...it.batches].sort((a, c) => ((a.expiry && a.expiry < t) - (c.expiry && c.expiry < t)) || (a.expiry || '9999').localeCompare(c.expiry || '9999'))[0];
    b.qty += qty;
    db.invLog.push({ id: uid(), date: t, itemId, type: 'in', qty, note: 'Put back: visit taken back' });
    put.push(`${qty} × ${it.name} (${it.unit})`);
  });
  if (put.length) addLog(db, 'Inventory', `Stock put back${who ? ' for ' + who : ''} (visit taken back): ${put.join(', ')}`, 'doctor');
}
