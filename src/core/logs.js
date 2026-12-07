// A running log of what was done ("₹500 collected from …"), kept in db.logs, oldest first.
export const LOG_MAX = 1000; // keeps localStorage small

// The area a page belongs to, in clinic words, from the address (#/front-desk → "Front desk").
const AREAS = { 'front-desk': 'Front desk', register: 'Front desk', calendar: 'Appointments', doctor: 'Doctor', overview: 'Overview', patients: 'Patients', lab: 'Lab work', inventory: 'Inventory', reports: 'Reports', team: 'Team', clinic: 'Clinic', form: 'Patient form', tablet: 'Patient form', 'form-in': 'Front desk', logs: 'Logs' };
export const areaOf = (hash) => { const k = String(hash).replace(/^#?\/?/, '').split('/')[0]; return AREAS[k] || 'Other'; };

// role: who is using the app, 'reception' or 'doctor'.
export function addLog(db, area, text, role = 'reception') {
  (db.logs ||= []).push({ at: new Date().toISOString(), role, area, text });
  if (db.logs.length > LOG_MAX) db.logs.splice(0, db.logs.length - LOG_MAX);
}
