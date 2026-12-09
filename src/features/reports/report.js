import { ageOf } from '../../core/age.js';
// Drafts the dental treatment report letter from the patient's record.
// Visits a report can cover, newest first.
export const reportVisits = (db, pid) => db.visits.filter((v) => v.pid === pid && v.services.length && v.stage !== 'checkout').sort((a, b) => b.date.localeCompare(a.date));

// The name a dentist writes, not the price-list one: "RCT – molar" → "Root canal treatment".
export const txName = (n) => n.replace(/ – (anterior|molar)$/, '').replace(/^RCT\b/, 'Root canal treatment').replace(/ package$/, '');

// `visitIds`: the visits the doctor picked; without any, the latest treatment plan is used.
export function repDefaults(db, p, visitIds) {
  const vs = db.visits.filter((v) => v.pid === p.id && v.services.length).sort((a, b) => a.date.localeCompare(b.date));
  const lastCase = vs.length ? vs[vs.length - 1].caseId : null, use = visitIds?.length ? vs.filter((v) => visitIds.includes(v.id)) : vs.filter((v) => v.caseId === lastCase);
  const lines = [];
  use.forEach((v) => v.services.forEach((s) => {
    if (!s.price) return;
    const nm = s.name + (s.teeth?.length ? ' of ' + s.teeth.join(',') : ''), ex = lines.find((l) => l.name === nm);
    if (ex) ex.amount += s.price; else lines.push({ name: nm, amount: s.price });
  }));
  const decay = Object.entries(db.charts[p.id] || {}).filter(([, m]) => m === 'decay').map(([t]) => t).sort();
  const dx = decay.length ? 'dental caries in tooth no. ' + decay.join(',') : '[diagnosis]';
  // One sentence per treatment, in the state its latest visit left it: started (in sittings) or completed.
  const tx = new Map();
  use.forEach((v) => v.services.filter((x) => !/Consultation|X-ray|OPG|Review/.test(x.name)).forEach((x) => {
    const nm = txName(x.name) + (x.teeth?.length ? ' of ' + x.teeth.join(',') : ''), st = x.step || '';
    tx.set(nm, /^Sitting \d+$/.test(st) ? `has been started (${st.toLowerCase()})` : st === 'Measurement taken' ? 'has been started (measurement taken)' : 'has been completed');
  }));
  const said = [...tx].map(([nm, st]) => `${nm} ${st}.`).join(' ') || '[Treatment] has been completed.';
  const complaint = [...use].reverse().find((v) => v.complaint)?.complaint || p.complaint || '[complaint]'; // today's complaint over the old form's
  const body = `This is to inform that ${p.title} ${p.name}, ${ageOf(p) || '[age]'}-year-old ${p.sex === 'F' ? 'female' : 'male'} patient visited our hospital with the chief complaints of ${complaint.toLowerCase()}. On correlation of chief complaint with clinical examination, patient was diagnosed with ${dx} which ${dx.includes(',') ? 'were' : 'was'} causing the issue. ${said}`;
  return { body, lines: lines.length ? lines : [{ name: 'Consultation', amount: 200 }] };
}
