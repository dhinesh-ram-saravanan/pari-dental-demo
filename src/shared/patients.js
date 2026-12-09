// Read-only views over the database. Every function takes the db first.

export const P = (db, id) => db.patients.find((p) => p.id === id);
export const SV = (db, id) => db.services.find((s) => s.id === id);
export const svByName = (db, n) => db.services.find((s) => s.name === n);
export const alertsOf = (p) => [...(p.med || []), ...(p.allergy ? ['Allergy: ' + p.allergy] : []), ...(p.preg ? ['Pregnant'] : []), ...(p.nurse ? ['Nursing'] : []), ...(p.other ? [p.other] : [])];
export const openCases = (db, pid) => db.cases.filter((c) => c.pid === pid && c.status === 'open');
// Treatment planned but not done yet (not dropped), with the date it was planned. Ortho packages are monthly, so they are left out.
// A plan item may carry plannedOn (date added) and dropped: { on, reason } (no longer needed).
// Each item also says whether it is under way: inProgress (sittings started; sittingOn = last sitting date)
// and atLab (a lab order for it is not fixed or cancelled; labOrder is that order).
const NOT_TREATMENT = /^(Consultation|IOPA X-ray|OPG|Review)$/; // check-ups and X-rays are not work left to do
export const pendingPlan = (db, pid) => db.cases.filter((c) => c.status === 'open' && !c.ortho && (!pid || c.pid === pid))
  .flatMap((c) => c.items.filter((x) => !x.done && !x.dropped && !NOT_TREATMENT.test(x.name)).map((x) => {
    const labOrder = (db.labOrders || []).find((o) => o.itemId === x.id && o.status !== 'fitted' && o.status !== 'cancelled') || null;
    const sittingOn = (db.visits || []).filter((v) => v.pid === c.pid && v.services.some((s) => s.name === x.name && /^Sitting/.test(s.step || '') && (s.teeth || []).join() === x.teeth.join())).reduce((m, v) => (v.date > m ? v.date : m), '');
    return { ...x, pid: c.pid, caseId: c.id, caseTitle: c.title, since: x.plannedOn || c.opened, inProgress: x.sittings > 0, sittingOn, atLab: !!labOrder, labOrder };
  }))
  .sort((a, b) => a.since.localeCompare(b.since));
// "3 of 4 done" or, for braces, "month 11"
export const caseProgress = (c) => (c.ortho ? 'month ' + Math.max(1, c.items.filter((x) => x.done && x.name === 'Monthly adjustment').length + 1) : `${c.items.filter((x) => x.done).length} of ${c.items.filter((x) => !x.dropped).length} done`);
export const caseLine = (c) => `${c.title} · ${caseProgress(c)}`;
export const treaters = (db) => db.staff.filter((s) => s.active && (s.role === 'Doctor' || s.role === 'Junior doctor'));
export const itemText = (x) => x.name + (x.teeth?.length ? ' ' + x.teeth.join(',') : '') + (x.step ? ` (${x.step.toLowerCase()})` : '');
// Search by name, Reg. No. or mobile (spaces, +91 and a leading 0 are ignored).
export function findPatients(db, text) {
  const s = text.trim().toLowerCase(), dg = s.replace(/\D/g, '').replace(/^(91|0)(?=\d{6,})/, '');
  if (s.length < 2) return [];
  return db.patients.filter((p) => p.name.toLowerCase().includes(s) || (dg.length >= 2 && ((p.mobile || '').includes(dg) || String(p.reg).includes(dg))));
}
export const procOf = (db, pid, reason) => {
  if (reason) return reason;
  const lab = (db.labOrders || []).find((o) => o.pid === pid && o.status === 'arrived'); // back from the lab: here for the fixing
  if (lab) return `${lab.name}${lab.teeth?.length ? ' ' + lab.teeth.join(',') : ''} fixing`;
  const c = openCases(db, pid)[0], n = c && c.items.find((x) => !x.done && !x.dropped);
  return n ? itemText(n) : P(db, pid).complaint || 'Consultation';
};
