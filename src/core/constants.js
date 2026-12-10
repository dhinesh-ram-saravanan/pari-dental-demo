export const MARKS = { decay: 'Decay', filled: 'Filled', rct: 'Root canal', crown: 'Crown', implant: 'Implant', missing: 'Missing' };
export const MED = ['Blood Pressure', 'Asthma/Breathing Problems', 'Hormonal Problems', 'Diabetes', 'Liver disease', 'Bleeding Disorders', 'Heart Problems', 'Kidney disease', 'Digestive Problem'];
// Prescription presets. Timings the Indian way: 1-0-1 = morning–afternoon–night. The words before the first comma name the button.
export const RX = ['Amoxicillin 500mg, 1-1-1 after food, 5 days', 'Paracetamol 650mg, only when needed for pain, not more than 4 a day, at least 6 hours apart', 'Ibuprofen 400mg, 1-1-1 after food, 3 days', 'Metronidazole 400mg, 1-1-1 after food, 5 days, no alcohol during the course or for 2 days after', 'Chlorhexidine mouthwash, 1-0-1 after brushing, 7 days', 'Sensitivity toothpaste, 1-0-1, brush morning and night'];
// Earlier default lines → today's. Saved clinics still holding an old default get the new one; lines the doctor changed are kept.
export const RX_RENAMED = Object.fromEntries(['Amoxicillin 500mg, three times a day, 5 days', 'Paracetamol 650mg when needed for pain', 'Ibuprofen 400mg, three times a day, 3 days', 'Metronidazole 400mg, three times a day, 5 days', 'Chlorhexidine mouthwash, twice a day, 7 days', 'Sensitivity toothpaste, twice a day'].map((o, i) => [o, RX[i]]));
// Clinic hours: Monday–Saturday 10:00–1:00 and 4:30–9:30; Sunday 10:00–1:00. Half-hour slots; the last starts 30 min before closing.
const half = (from, to) => { const a = []; for (let m = from; m < to; m += 30) a.push(String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')); return a; };
const MORNING = half(600, 780), EVENING = half(990, 1290);
export const slotsFor = (date) => (date && new Date(date + 'T00:00:00').getDay() === 0 ? MORNING : [...MORNING, ...EVENING]);
export const SLOTS = [...MORNING, ...EVENING];
export const EXP_CATS = ['Equipment', 'Consumables', 'Rent', 'Salary', 'Utilities', 'Lab', 'Maintenance', 'Other'];
export const INV_CATS = ['Anaesthetic', 'Restorative', 'Endodontic', 'Orthodontic', 'Disposables', 'Instruments', 'Medicines', 'Other'];
export const NEXTS = [['', 'None'], ['3', '3 days'], ['7', '1 week'], ['14', '2 weeks'], ['30', '1 month'], ['180', '6 months']];
export const ROLES = ['Doctor', 'Junior doctor', 'Assistant', 'Front of house'];
export const TITLES = ['Mr.', 'Mrs.', 'Ms.', 'Master', 'Baby'];
// Same layout as the clinic's own sheet: DOB is split into day, month and year (I–K), then the full DOB (L).
export const XCOLS = ['Reg No.', 'Date', 'Name', 'Treatment', 'Mobile Number', 'Address', 'Age', 'Sex', 'Day', 'Month', 'Year', 'DOB'];
export const DOCTOR = 'Dr. Narasimman';
export const PAY_MODES = ['Cash', 'UPI', 'Card', 'Account transfer'];
export const COMPLAINTS = ['Tooth pain', 'Sensitivity', 'Bleeding gums', 'Broken tooth', 'Cleaning', 'Missing teeth', 'Wisdom tooth pain', 'Braces / crooked teeth', 'Check-up'];
export const RELATIONS = ['Husband', 'Wife', 'Mother', 'Father', 'Son', 'Daughter', 'Brother', 'Sister', 'Friend'];
// Quick picks that must not be given with a known allergy: [what the allergy note mentions, which medicines]
// [allergy written on the form, medicines (and common Indian brands) it rules out]
export const ALLERGY_CLASH = [
  [/penicillin|amox|augmentin|\bmox\b|clavam/i, /amox|ampicillin|penicillin|augmentin|\bmox\b|clavam/i],
  [/nsaid|ibuprofen|brufen|aspirin|combiflam|zerodol|aceclofenac|diclofenac|voveran/i, /ibuprofen|brufen|combiflam|aspirin|diclofenac|voveran|aceclofenac|zerodol|ketorolac|naproxen/i],
  [/metronidazole|flagyl/i, /metronidazole|flagyl/i],
  [/paracetamol|crocin|dolo/i, /paracetamol|crocin|dolo|combiflam/i],
];
export const DECL = 'I understand the need for these questions to be answered truthfully. To the best of my knowledge, the answers I have given are accurate. I also understand it is very important to report any changes or updates in my medical status. I give permission to obtain from my physician any additional information regarding my medical history needed to provide me with the best treatment possible.';

// Mutations. Each takes the (mutable) db and returns { ok, msg, ... } so the page can toast.

export const GONE = { ok: false, msg: 'That was changed on another screen. Please check and try again.' };

// Service categories: 'g' and 'o' are the built-in General and Orthodontics; any other category is stored as typed.
export const SVC_CATS = { g: 'General', o: 'Orthodontics' };
export const catName = (c) => SVC_CATS[c] || c;
export const catKey = (text) => { const t = text.trim(), l = t.toLowerCase(); return l === 'general' ? 'g' : l === 'orthodontics' || l === 'ortho' ? 'o' : t; };
export const svcCats = (services) => [...new Set(['g', 'o', ...services.map((s) => s.cat)])];
