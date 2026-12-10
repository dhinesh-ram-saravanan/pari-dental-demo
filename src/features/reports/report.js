import { ageOf } from '../../core/age.js';
// Drafts the dental treatment report letter from the patient's record.
// Visits a report can cover, newest first.
export const reportVisits = (db, pid) => db.visits.filter((v) => v.pid === pid && v.services.length && v.stage !== 'checkout').sort((a, b) => b.date.localeCompare(a.date));

// The name a dentist writes, not the price-list one: "RCT – molar" → "Root canal treatment".
export const txName = (n) => n.replace(/ – (anterior|molar)$/, '').replace(/^RCT\b/, 'Root canal treatment').replace(/ package$/, '');
// How a treatment reads in the letter: "Removal of wisdom tooth 18", "Filling of 25", "Teeth cleaning".
const PHRASE = {
  'Wisdom Teeth Removal': (t, n) => `Removal of wisdom ${n > 1 ? 'teeth' : 'tooth'} ${t}`,
  'Teeth Filling': (t) => 'Filling' + (t ? ' of ' + t : ''),
  'Teeth Replacement': (t) => 'Replacement' + (t ? ' of ' + t : ' of missing teeth'),
  'Dental Implants': (t) => 'Dental implant' + (t ? ' for ' + t : ''),
  'Orthodontic Braces': () => 'Orthodontic treatment with braces',
};
export function txPhrase(name, teeth = []) {
  const t = teeth.join(', '), nm = txName(name), f = PHRASE[nm];
  if (f) return f(t, teeth.length);
  const plain = nm[0] + nm.slice(1).toLowerCase(); // "Root Canal Treatment" → "Root canal treatment"
  return plain + (t ? ' of ' + t : '');
}
const lower1 = (x) => x[0].toLowerCase() + x.slice(1);

// `visitIds`: the visits the doctor picked; without any, the latest treatment plan is used.
export function repDefaults(db, p, visitIds) {
  const vs = db.visits.filter((v) => v.pid === p.id && v.services.length).sort((a, b) => a.date.localeCompare(b.date));
  const lastCase = vs.length ? vs[vs.length - 1].caseId : null, use = visitIds?.length ? vs.filter((v) => visitIds.includes(v.id)) : vs.filter((v) => v.caseId === lastCase);
  const lines = [];
  use.forEach((v) => v.services.forEach((s) => {
    if (!s.price) return;
    const nm = txPhrase(s.name, s.teeth), ex = lines.find((l) => l.name === nm);
    if (ex) ex.amount += s.price; else lines.push({ name: nm, amount: s.price });
  }));
  // Only caries on a tooth this report treats; anything else is the doctor's to write, never guessed.
  const treated = new Set(use.flatMap((v) => v.services.flatMap((x) => x.teeth || [])));
  const decay = Object.entries(db.charts[p.id] || {}).filter(([t, m]) => m === 'decay' && treated.has(t)).map(([t]) => t).sort();
  const dx = decay.length ? 'dental caries in tooth no. ' + decay.join(', ') : '[diagnosis]';
  // One sentence per treatment, in the state its latest visit left it: started (in sittings) or completed.
  const tx = new Map();
  use.forEach((v) => v.services.filter((x) => !/Consultation|X-ray|OPG|Review/.test(x.name)).forEach((x) => {
    const nm = txPhrase(x.name, x.teeth), st = x.step || '';
    tx.set(nm, /^Sitting \d+$/.test(st) ? `${nm} has been started (${st.toLowerCase()}).` : st === 'Measurement taken' ? `Impression taken for ${lower1(nm)} (sent to the lab).` : `${nm} has been completed.`);
  }));
  const said = [...tx.values()].join(' ') || '[Treatment] has been completed.';
  const complaint = [...use].reverse().find((v) => v.complaint)?.complaint || p.complaint || '[complaint]'; // today's complaint over the old form's
  const body = `This is to inform that ${p.title} ${p.name}, ${ageOf(p) || '[age]'}-year-old ${p.sex === 'F' ? 'female' : 'male'} patient visited our hospital with the chief complaints of ${complaint.toLowerCase()}. On correlation of chief complaint with clinical examination, patient was diagnosed with ${dx} which ${dx.includes(',') ? 'were' : 'was'} causing the issue. ${said}`;
  return { body, lines: lines.length ? lines : [{ name: 'Consultation', amount: 200 }] };
}
