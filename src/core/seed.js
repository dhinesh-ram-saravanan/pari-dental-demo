import { repDefaults } from '../features/reports/report.js';
import { DOCTOR, RX } from './constants.js';
import { addDays, sum, today } from './format.js';
// Deterministic sample clinic, relative to today. Ported from the approved prototype.

// `now` is minutes since midnight: today's queue and bookings are placed around it, so a demo at any hour looks live.
// Raise this when the sample clinic changes: browsers holding an older copy get the new one on their next visit.
export const SAMPLE = 3;

export function seed(now = new Date().getHours() * 60 + new Date().getMinutes()) {
  const t = today(), d = (n) => addDays(t, n);
  let k = 0; const uid = () => (++k).toString(36);
  const rnd = (() => { let s = 20261125; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const S = (cat, name, price, marks, note) => ({ id: 's' + uid(), cat, name, price, marks: marks || '', note: note || '', active: true });
  // the services printed on the clinic's prescription pad, plus "Other" (its name is typed each time). Sample rates: plain, round, editable in Clinic › Prices.
  const services = [
    S('g', 'Root Canal Treatment', 4000, 'rct', 'Access opening, BMP, obturation.'), S('g', 'Teeth Filling', 1000, 'filled', 'Caries removed, filling done.'),
    S('g', 'Teeth Cleaning', 1000, '', 'Full mouth scaling and polishing done.'), S('g', 'Dental Implants', 25000, 'implant'), S('g', 'Gum Treatment', 2000),
    S('g', 'Wisdom Teeth Removal', 2500, 'missing', 'Removed under LA, haemostasis achieved.'), S('g', 'Teeth Replacement', 5000, 'crown'), S('g', 'Smile Makeover', 15000),
    S('o', 'Orthodontic Braces', 40000, '', 'Braces adjusted, wire changed.'), S('g', 'Laser Treatment', 3000), { ...S('g', 'Other', 0), other: true }];
  const sv = (n) => services.find((s) => s.name === n);
  // made by an outside lab: measurement first, fixing when it comes back
  ['Teeth Replacement', 'Dental Implants'].forEach((n) => { sv(n).lab = true; });
  const NAMES = [['Mrs.', 'Lakshmi Ramesh', 'F'], ['Mr.', 'Arjun Selvam', 'M'], ['Mrs.', 'Meena Krishnan', 'F'], ['Mr.', 'Karthik Raja', 'M'], ['Mrs.', 'Fathima Begum', 'F'], ['Mr.', 'S. Manoharan', 'M'], ['Ms.', 'Priya Venkatesh', 'F'], ['Mr.', 'Ganesh Kumar', 'M'], ['Ms.', 'Divya Subramanian', 'F'], ['Mr.', 'Ravi Shankar', 'M'],
    ['Ms.', 'Kavya Murugan', 'F'], ['Mr.', 'Senthil Nathan', 'M'], ['Mrs.', 'Anitha Balaji', 'F'], ['Mr.', 'Harish Prabhu', 'M'], ['Mrs.', 'Revathi Sundaram', 'F'], ['Mr.', 'Mohammed Irfan', 'M'], ['Mrs.', 'Sangeetha Mohan', 'F'], ['Mr.', 'Vignesh Kumar', 'M'], ['Mrs.', 'Kavitha Ramesh', 'F'], ['Mr.', 'Balaji Venkat', 'M'],
    ['Ms.', 'Nandhini P', 'F'], ['Mr.', 'Ashok Rajan', 'M'], ['Mrs.', 'Gayathri Vasan', 'F'], ['Mr.', 'Prakash Anand', 'M'], ['Ms.', 'Lavanya R', 'F'], ['Master', 'Rohit Kannan', 'M'], ['Mrs.', 'Shalini K', 'F'], ['Mr.', 'Murali Dharan', 'M'], ['Ms.', 'Janani Sekar', 'F'], ['Mr.', 'Suresh Babu', 'M'],
    ['Mrs.', 'Deepa Raghavan', 'F'], ['Mr.', 'Manoj Kumar', 'M'], ['Ms.', 'Swetha Iyer', 'F'], ['Mr.', 'Raghu Raman', 'M'], ['Mrs.', 'Kamala Devi', 'F'], ['Mr.', 'Dinesh Pandian', 'M'], ['Ms.', 'Aishwarya N', 'F'], ['Mr.', 'Sathish Kumar', 'M']];
  const AREAS = ['Kamarajapuram', 'Selaiyur', 'Camp Road', 'East Tambaram', 'Chitlapakkam', 'Sembakkam', 'Rajakilpakkam', 'Madambakkam', 'Gowrivakkam', 'Tambaram'];
  const ORTHO = [1, 3, 6, 10, 13, 25, 32];
  const MEDS = [[], [], [], ['Blood Pressure'], [], ['Diabetes'], [], ['Diabetes', 'Blood Pressure'], [], ['Asthma/Breathing Problems'], [], ['Heart Problems'], [], ['Hormonal Problems']];
  const COMPL = ['Tooth pain', 'Sensitivity', 'Bleeding gums', 'Broken tooth', 'Cleaning', 'Missing teeth', 'Black spot on tooth', 'Wisdom tooth pain', 'Loose tooth', 'Bad breath'];
  const patients = NAMES.map(([title, name, sex], i) => {
    const o = ORTHO.includes(i), age = o ? 13 + (i % 9) : 22 + Math.floor(rnd() * 48);
    const dob = `${new Date().getFullYear() - age - 1}-${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rnd() * 27)).padStart(2, '0')}`;
    return { id: 'p' + (i + 1), reg: 6001 + i, created: d(-150 + i * 3), title, name, sex, age, dob, mobile: '9' + String(Math.floor(100000000 + rnd() * 899999999)),
      address: `${3 + i * 2}, ${pick(['2nd Street', 'Main Road', 'Gandhi Street', 'Nehru Street', 'Lake View Road'])}, ${pick(AREAS)}, Chennai`, emerg: '', email: '', prof: o ? 'Student' : pick(['Teacher', 'Homemaker', 'IT professional', 'Business', 'Retired', 'Driver', 'Nurse']),
      office: '', ref: pick(['', '', 'Friend', 'Family', 'Google']), phys: '', physPh: '', med: o ? [] : MEDS[i % MEDS.length], other: '', preg: false, nurse: false, allergy: i % 9 === 4 ? 'Penicillin' : '',
      complaint: o ? 'Crooked teeth' : pick(COMPL), cat: o ? 'o' : 'g', sig: true, forOther: o && i < 15 ? { name: 'Parent', rel: 'Mother' } : null, verified: true };
  });
  const cases = [], visits = [], payments = [], appointments = [], charts = {};
  const C = (pid, cat, title, items, sittings, opened, status = 'open') => {
    const c = { id: 'c' + uid(), pid, cat, title, status, opened, sittings, items: items.map(([n, teeth]) => { const s = sv(n); return { id: uid(), name: n, svcId: s.id, teeth: teeth || [], price: s.price, done: false, plannedOn: opened }; }) };
    cases.push(c); return c;
  };
  const f2 = (x) => String(x).padStart(2, '0'), hm = (m) => f2(Math.floor(m / 60)) + ':' + f2(m % 60);
  const V = (c, date, doneIdx, paid, mode, next, reason, fu, rx = '', notes = '') => {
    const its = doneIdx.map((i) => c.items[i]);
    its.forEach((x) => { x.done = true; x.doneDate = date; const s = sv(x.name); if (s && s.marks) x.teeth.forEach((n) => { (charts[c.pid] = charts[c.pid] || {})[n] = s.marks; }); });
    const v = { id: 'v' + uid(), pid: c.pid, caseId: c.id, date, services: its.map((x) => ({ name: x.name, teeth: x.teeth, price: x.price })), notes: notes || its.map((x) => sv(x.name)?.note).filter(Boolean).join(' '), rx, total: sum(its, (x) => x.price), handled: DOCTOR, nextVisit: next || null, nextReason: reason || '', fu: next ? fu || 'pending' : null, stage: 'closed' };
    return keep(v, paid, mode);
  };
  const keep = (v, paid, mode) => {
    const h = 10 + Math.floor(rnd() * 9), m = Math.floor(rnd() * 4) * 15, dur = 10 + Math.floor(rnd() * 5) * 7;
    v.inTime = hm(h * 60 + m); v.outTime = hm(h * 60 + m + dur); v.remarks = '';
    visits.push(v);
    if (paid) payments.push({ id: uid(), pid: v.pid, visitId: v.id, date: v.date, amount: paid, mode: mode || 'UPI' });
    return v;
  };
  // one sitting of a treatment that takes several visits (root canal, braces): charged at the first sitting, later ones are ₹0 lines
  const Sit = (c, date, price, paid, mode, notes) => {
    const x = c.items[0]; x.sittings = (x.sittings || 0) + 1;
    return keep({ id: 'v' + uid(), pid: c.pid, caseId: c.id, date, services: [{ name: x.name, teeth: x.teeth, price, step: `Sitting ${x.sittings}` }], notes, rx: '', total: price, handled: DOCTOR, nextVisit: null, nextReason: '', fu: null, stage: 'closed' }, paid, mode);
  };
  const A = (pid, date, time, reason, status = 'booked') => appointments.push({ id: 'a' + uid(), pid, date, time, reason, status });
  // ortho patients: Orthodontic Braces, charged once at the first sitting, then a sitting every month
  ORTHO.forEach((i, n) => {
    const pid = 'p' + (i + 1), months = [9, 6, 11, 3, 2, 7, 4][n], start = d(-months * 30);
    const c = C(pid, 'o', 'Orthodontic Braces', [['Orthodontic Braces']], 1, start); c.ortho = true;
    const inst = Math.round(sv('Orthodontic Braces').price / (months + 6) / 500) * 500;
    Sit(c, start, sv('Orthodontic Braces').price, inst * 2, 'UPI', 'Brackets bonded, archwire placed.');
    for (let m = 1; m < months; m++) Sit(c, d(-(months - m) * 30), 0, inst, 'UPI', 'Braces adjusted, wire changed.');
    const nv = [d(-4), d(3), d(2), d(9), d(-1), d(6), d(1)][n], last = visits[visits.length - 1];
    last.nextVisit = nv; last.nextReason = 'Monthly adjustment'; last.fu = n % 2 ? 'booked' : 'pending';
    if (last.fu === 'booked') A(pid, nv < t ? t : nv, ['19:30', '17:30', '18:30', '11:00'][n % 4], 'Monthly adjustment');
  });
  // general cases: the treatment, and for some a second one planned (done later, or still open)
  const GP = [['Root Canal Treatment', 'Teeth Replacement', ['36', '46', '16', '26']], ['Teeth Filling', null, ['14', '24', '25', '15', '35']], ['Wisdom Teeth Removal', null, ['38', '48', '18']], ['Teeth Cleaning', 'Gum Treatment', []],
    ['Laser Treatment', null, []], ['Dental Implants', 'Teeth Replacement', ['46', '36']], ['Teeth Replacement', null, ['11', '21']], ['Smile Makeover', null, []]];
  patients.filter((p) => p.cat === 'g').forEach((p, i) => {
    const [a, b, teeth] = GP[i % GP.length], tooth = teeth.length ? [p.id === 'p1' ? (pick(teeth), '16') : pick(teeth)] : [], start = -(10 + Math.floor(rnd() * 100));
    const items = [[a, tooth]]; if (b) items.push([b, tooth]);
    const open = i % 3 !== 0 && b, c = C(p.id, 'g', a + (tooth.length ? ' – ' + tooth[0] : ''), items, b ? 2 : 1, d(start));
    const short = i % 4 === 1 ? Math.min(1500, Math.round((c.items[0].price * 0.2) / 100) * 100) : 0;
    V(c, d(start), [0], c.items[0].price - short, pick(['Cash', 'UPI', 'UPI', 'Card']), open ? d(start + 14 > -1 ? [2, 5, -2, 0][i % 4] : start + 14) : a === 'Teeth Cleaning' ? d(start + 180) : null, open ? b : 'Six-month check-up', null, i % 2 ? RX[0] + '\n' + RX[1] : '');
    if (!open && b) { V(c, d(Math.min(start + 14, -1)), [1], c.items[1].price, 'UPI'); c.status = 'closed'; } // never dated in the future
    if (!b) c.status = 'closed';
    if (i % 5 === 2) (charts[p.id] = charts[p.id] || {})[pick(['17', '27', '44', '34'])] = 'decay';
  });
  // a root canal under way: first sitting last week, the next one booked for today
  const cR = C('p20', 'g', 'Root Canal Treatment – 36', [['Root Canal Treatment', ['36']]], 2, d(-7));
  Object.assign(Sit(cR, d(-7), 4000, 4000, 'UPI', 'Access opening, BMP, dressing placed.'), { nextVisit: t, nextReason: 'Root Canal Treatment 36 (next sitting)', fu: 'booked' });
  // Lakshmi: a filling advised months ago, never done, and the booking for it missed
  const cL = C('p1', 'g', 'Teeth Filling – 25', [['Teeth Cleaning'], ['Teeth Filling', ['25']]], 2, d(-240));
  V(cL, d(-240), [0], 1000, 'UPI', d(-226), 'Teeth Filling 25', 'booked', '', 'Scaling done. Caries on 25, filling advised.');
  A('p1', d(-226), '11:00', 'Teeth Filling 25');
  // follow-up states
  visits.filter((v) => v.fu === 'pending' && v.nextVisit > t).forEach((v, j) => { if (j % 2 === 0) { v.fu = 'booked'; A(v.pid, v.nextVisit, ['10:30', '11:00', '16:30', '18:00', '19:00'][j % 5], v.nextReason); } });
  visits.filter((v) => v.fu === 'pending' && v.nextVisit < t).forEach((v, j) => { if (j % 3 === 1) { v.fu = 'contacted'; const c = addDays(v.nextVisit, 1); v.calledOn = c < t ? c : t; } });
  // today: chair visits take 22 min; offsets in minutes before (past) or after (later) now, squeezed so nothing falls before midnight or after 23:55
  const sp = Math.min(1, now / 140), late = Math.max(21 * 60 + 30, now + 60), sf = Math.min(1, Math.max(0, Math.min(late, 23 * 60 + 55) - now) / 240);
  const at = (m) => Math.round(now - m * sp), ago = (m) => hm(at(m)), done22 = (m) => hm(Math.min(now, at(m) + 22)), soon = (m) => hm(Math.min(23 * 60 + 55, Math.ceil((now + m * sf) / 5) * 5));
  const q = [];
  const Q = (pid, time, source, status, extra = {}) => { const x = { id: 'q' + uid(), date: t, token: q.length + 1, pid, time, source, status, ...extra }; q.push(x); return x; };
  // 1 done: seen + paid
  const cDone = C('p16', 'g', 'Wisdom Teeth Removal – 48', [['Wisdom Teeth Removal', ['48']]], 1, t); V(cDone, t, [0], 2500, 'Cash', d(7), 'Review', null, RX[2]); cDone.status = 'closed';
  Q('p16', ago(135), 'Walk-in', 'done', { inTime: ago(125), outTime: done22(125) });
  // 2 at checkout
  const c17 = C('p17', 'g', 'Teeth Filling – 26', [['Teeth Filling', ['26']], ['Teeth Filling', ['27']]], 2, t);
  const v17 = V(c17, t, [0], 0, '', d(7), 'Teeth Filling 27', 'pending', '', 'Caries on 26, filling done. 27 next visit.');
  Object.assign(v17, { stage: 'checkout', suggest: '7', nextVisit: null, fu: null });
  Q('p17', ago(110), 'Walk-in', 'checkout', { visitId: v17.id, inTime: ago(98), outTime: done22(98) });
  const v3 = Sit(cases.find((c) => c.pid === 'p4'), t, 0, 0, '', 'Wire changed, elastics advised.');
  Object.assign(v3, { stage: 'checkout', suggest: '30', nextReason: 'Monthly adjustment' });
  Q('p4', ago(80), 'Appointment', 'checkout', { visitId: v3.id, inTime: ago(72), outTime: done22(72) });
  A('p4', t, ago(85), 'Monthly adjustment', 'visited');
  Object.assign(patients[0], { complaint: 'Sensitivity, upper left', med: ['Blood Pressure'], allergy: 'Penicillin' });
  // in chair
  Q('p1', ago(50), 'Walk-in', 'in', { inTime: ago(10) });
  // waiting
  patients.push({ id: 'pnew', reg: 6001 + NAMES.length, created: t, title: 'Mrs.', name: 'Saranya Devi', sex: 'F', age: 33, dob: '', mobile: '9884561200', address: '7, Lake View Road, Selaiyur, Chennai', emerg: '9840011223 · Husband', email: '', prof: 'Teacher', office: '', ref: 'Friend', phys: '', physPh: '', med: ['Hormonal Problems'], other: '', preg: false, nurse: false, allergy: '', complaint: 'Pain in lower right back tooth', cat: 'g', sig: true, forOther: null, verified: false });
  Q('pnew', ago(40), 'QR', 'waiting'); Q('p2', ago(25), 'Appointment', 'waiting'); A('p2', t, ago(30), 'Monthly adjustment', 'checked-in');
  Q('p12', ago(15), 'Walk-in', 'waiting');
  visits.filter((v) => v.date === t).forEach((v) => { const x = q.find((y) => y.pid === v.pid); if (x) { v.inTime = x.inTime; v.outTime = x.outTime; } });
  // still to arrive
  A('p9', t, soon(45), 'Teeth Cleaning'); A('p20', t, soon(150), 'Root Canal Treatment 36 (next sitting)'); A('p24', t, soon(240), 'Review'); A('p28', d(1), '10:00', 'Gum Treatment'); A('p31', d(1), '17:30', 'Wisdom Teeth Removal');
  const expenses = [], m0 = t.slice(0, 8) + '01', inMonth = (n) => (d(n) < m0 ? m0 : d(n));
  const E = (date, category, item, amount, vendor = '') => expenses.push({ id: uid(), date, category, item, amount, vendor });
  E(m0, 'Rent', 'Clinic rent', 22000, 'Owner'); E(m0, 'Salary', 'Receptionist salary', 12000); E(m0, 'Salary', 'Assistant salary', 9000); E(inMonth(-6), 'Lab', 'Teeth replacement lab work, 2 units', 4200, 'Precision Dental Lab'); E(inMonth(-3), 'Consumables', 'Filling material and gloves', 3800, 'Sri Dental Supplies'); E(inMonth(-2), 'Utilities', 'EB bill', 3900, 'TNEB');
  const inventory = [], invLog = [];
  const I = (name, cat, unit, min, batches) => {
    const it = { id: 'i' + uid(), name, cat, unit, min, batches: batches.map(([qty, exp, cost, ago, vendor]) => ({ id: uid(), qty, expiry: exp === null ? '' : d(exp), cost, date: d(-ago), vendor: vendor || 'Sri Dental Supplies' })) };
    inventory.push(it); it.batches.forEach((b) => invLog.push({ id: uid(), date: b.date, itemId: it.id, type: 'in', qty: b.qty, note: 'Purchase · ' + b.vendor }));
  };
  I('Lignocaine 2% with adrenaline', 'Anaesthetic', 'cartridge', 20, [[46, 240, 1450, 20]]);
  I('Composite resin A2 syringe', 'Restorative', 'syringe', 3, [[2, 400, 3200, 35]]);
  I('GIC restorative (powder + liquid)', 'Restorative', 'kit', 1, [[2, 22, 1900, 60]]);
  I('Etchant gel 37%', 'Restorative', 'syringe', 2, [[3, -5, 600, 200]]);
  I('Examination gloves (M)', 'Disposables', 'box of 100', 4, [[9, 500, 2700, 12]]);
  I('Face masks 3-ply', 'Disposables', 'box of 50', 3, [[2, 700, 500, 30]]);
  I('K-files 21 mm assorted', 'Endodontic', 'pack', 2, [[5, null, 1750, 40]]);
  I('Gutta-percha points', 'Endodontic', 'box', 2, [[4, 600, 1200, 40]]);
  I('Alginate impression material', 'Restorative', 'pack (450 g)', 2, [[1, 75, 900, 50]]);
  I('Metal brackets MBT 0.022', 'Orthodontic', 'kit', 3, [[6, null, 7200, 45, 'Ortho Mart']]);
  I('NiTi archwires 0.014', 'Orthodontic', 'pack of 10', 2, [[3, null, 1800, 45, 'Ortho Mart']]);
  I('Elastomeric ligatures', 'Orthodontic', 'pack', 2, [[1, 365, 400, 45, 'Ortho Mart']]);
  I('Chlorhexidine mouthwash 0.2%', 'Medicines', 'bottle', 5, [[12, 300, 960, 15]]);
  invLog.push({ id: uid(), date: d(-1), itemId: inventory[0].id, type: 'out', qty: 4, note: 'Used in treatment' });
  // stock each treatment takes when it is done (whole units)
  const inv = (n) => inventory.find((x) => x.name.startsWith(n)).id;
  [['Wisdom Teeth Removal', [['Lignocaine', 2]]], ['Root Canal Treatment', [['Lignocaine', 1]]], ['Teeth Filling', [['Lignocaine', 1], ['Composite resin', 1]]], ['Dental Implants', [['Lignocaine', 2]]]]
    .forEach(([n, u]) => { sv(n).uses = u.map(([i, qty]) => ({ itemId: inv(i), qty })); });
  const approvals = [{ id: uid(), svcId: sv('Teeth Cleaning').id, name: 'Teeth Cleaning', old: 1000, price: 1200, pid: 'p9', date: d(-1), status: 'pending' }];
  const clinic = { name: 'Pari Dental Hospital', addr: 'No.10, Corporation Commercial Complex, 1st Floor, Kamarajapuram, Chennai - 600073.', phone: '86878 88934', mobile: '98842 42784', email: 'drnarasimman@hotmail.com',
    tagline: 'For Happy and Healthy smile', doctorLine: 'Dr.M.Narasimman MDS', speciality: 'Prosthodontist & Implantologist', hours: 'Morning: 10.00am - 01.00pm | Evening: 04.30pm - 09.30pm | Sunday: 10.00am - 01.00pm', sig: null, pin: '1234', rx: RX,
    template: 'Hello {name}, this is a reminder from {clinic} for your dental visit ({reason}) on {date}. Please call {phone} to confirm. Thank you.' };
  // lab work in progress: teeth replacements measured at an earlier visit, in different stages
  const labOrders = [];
  cases.filter((c) => c.status === 'open' && !c.ortho).forEach((c) => {
    const it = c.items.find((x) => !x.done && sv(x.name)?.lab);
    if (!it || labOrders.length >= 3 || q.some((x) => x.pid === c.pid)) return;
    const n = labOrders.length, lastSeen = visits.filter((v) => v.caseId === c.id).map((v) => v.date).sort().pop();
    labOrders.push({ id: 'l' + uid(), pid: c.pid, svcId: it.svcId, name: it.name, teeth: it.teeth, caseId: c.id, itemId: it.id, measuredOn: [d(-8), d(-1), d(-10)][n] > lastSeen ? [d(-8), d(-1), d(-10)][n] : lastSeen, // one overdue at the lab, one measured yesterday and not yet sent, one back and waiting to be fitted
      status: ['picked', 'new', 'arrived'][n], lab: 'Precision Dental Lab', expected: [d(-1), d(6), d(-2)][n], cost: '',
      calledLabOn: [d(-8), '', d(-10)][n], pickedOn: [d(-7), '', d(-9)][n], arrivedOn: n === 2 ? d(-1) : '', fittedOn: '' });
  });
  // a patient is registered on or before their first visit
  patients.forEach((p) => { const first = visits.reduce((m, v) => (v.pid === p.id && v.date < m ? v.date : m), p.created); p.created = first; });
  const db = { sample: SAMPLE, seededOn: t, clinic, labOrders, services, patients, cases, visits, payments, appointments, queue: q, charts, expenses, approvals, inventory, invLog, reports: [],
    staff: [{ id: 'st1', name: DOCTOR, role: 'Doctor', phone: clinic.phone, active: true, since: '2010-01-01' }], notes: { dismissed: {}, snooze: {} }, logs: [], nextReg: 6001 + NAMES.length + 1 };
  // one sample report
  const rp = patients.find((x) => visits.some((v) => v.pid === x.id && v.services.some((s) => s.name === 'Wisdom Teeth Removal')));
  // the draft leaves the diagnosis for the doctor; the sample is filled in as the doctor would, to match the removal of 18
  if (rp) { const r = repDefaults(db, rp); db.reports.push({ id: uid(), pid: rp.id, date: d(-3), ...r, body: r.body.replace('[diagnosis]', 'a broken-down, non-restorable upper right wisdom tooth (18)'), sigMode: 'none', sig: null }); }
  return db;
}
