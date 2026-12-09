import { useSyncExternalStore } from 'react';
import { today } from './format.js';
import { addLog, areaOf } from './logs.js';
import { RX_RENAMED } from './constants.js';
import { SAMPLE, seed } from './seed.js';

// The whole app state lives in localStorage under one key, so two tabs
// (reception on one screen, doctor on another) stay in sync via the `storage` event.

export const KEY = 'pariDental.v1';
const subs = new Set();
let ver = 0;
const emit = () => { ver++; subs.forEach((f) => f()); };
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

let full = false; // the last save did not fit in browser storage
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); full = false; } catch { full = true; } };
const LAB = ['PFM crown', 'Zirconia crown', 'Removable partial denture', 'Complete denture', 'Clear aligners package', 'Removable appliance', 'Retainer'];
// Data saved by an earlier version gets the fields added since.
function upgrade(s) {
  if (!s.labOrders) { s.labOrders = []; s.services.forEach((x) => { if (LAB.includes(x.name)) x.lab = true; }); }
  s.clinic.pin ??= '1234';
  s.logs ??= [];
  // lab items saved before each step was tracked: "waiting" meant the lab already had it
  s.labOrders.forEach((o) => { if (o.status === 'waiting') Object.assign(o, { status: 'picked', calledLabOn: o.measuredOn, pickedOn: o.measuredOn }); });
  if (!s.clinic.tagline) Object.assign(s.clinic, { addr: 'No.10, Sembakkam Municipal Commercial Complex, 1st Floor Kamarajapuram, Chennai - 600073.', phone: '86878 88934', mobile: '98842 42784', tagline: 'For Happy and Healthy smile', doctorLine: 'Dr.M.Narasimman MDS', speciality: 'Prosthodontist & Implantologist', hours: 'Morning: 10.00am - 01.00pm | Evening: 04.30pm - 09.30pm | Sunday: 10.00am - 01.00pm' });
  if (s.clinic.rx) s.clinic.rx = s.clinic.rx.map((l) => RX_RENAMED[l] ?? l); // old default prescription lines → new ones; the doctor's own lines are kept
  return s;
}
const read = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); return s?.patients && s.queue ? upgrade(s) : null; } catch { return null; } };
function load() {
  const s = read();
  // The sample day is built around "today". An untouched copy from an earlier day is re-seeded;
  // once anyone has entered something, the data is kept until "Reset demo data".
  // A copy made by an older version of the sample clinic is replaced, even if someone typed in it (demo only).
  return s && s.sample === SAMPLE && (s.seededOn === today() || s.touched) ? s : null;
}
let db = load();
if (!db) { db = seed(); save(); }

window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  try { db = JSON.parse(e.newValue); emit(); } catch { /* ignore a half-written value */ }
});

export const getDb = () => db;
export function update(fn) {
  db = read() || db; // take the other tab's latest writes first, so nothing is overwritten
  const r = fn(db);
  db.touched = true;
  save(); emit();
  if (full) toast('Not saved: this browser’s storage is full. Remove large signatures or old reports.');
  return r;
}
// A tab left open overnight repaints when someone comes back to it.
document.addEventListener('visibilitychange', emit);
export function resetDb() { db = seed(); save(); emit(); }
export function useDb() { useSyncExternalStore(subscribe, () => ver); return db; }

// Per-tab UI state (role, open sheets, the doctor's unsaved consultation).
const ROLE = 'pariDental.role', THEME = 'pariDental.theme';
// Colour theme is a per-browser choice: 'linen' (default) or 'pari' (the logo's navy and teal).
const applyTheme = (t) => { if (t === 'pari') document.documentElement.dataset.brand = 'pari'; else delete document.documentElement.dataset.brand; };
let theme = 'linen';
try { theme = localStorage.getItem(THEME) === 'pari' ? 'pari' : 'linen'; } catch { /* storage blocked: default theme */ }
applyTheme(theme);
export const getTheme = () => theme;
export function setTheme(t) { theme = t; applyTheme(t); try { localStorage.setItem(THEME, t); } catch { /* not remembered */ } emit(); }
const fromHash = /^#\/(doctor|overview|clinic)/.test(location.hash) ? 'doctor' : 'reception';
// The doctor's unsaved consultation and reception's checkout drafts survive a reload of the tab.
const DRAFTS = 'pariDental.drafts';
const kept = (() => { try { return JSON.parse(sessionStorage.getItem(DRAFTS)) || {}; } catch { return {}; } })();
const ui = { role: sessionStorage.getItem(ROLE) || fromHash, toast: '', doc: kept.doc || null, co: null, coDrafts: kept.coDrafts || {}, book: null, qr: false, print: null, treg: {}, calDay: null, peek: null, pOpen: false, regPrefill: null, repPid: null };
export function setUi(patch) {
  Object.assign(ui, patch);
  if (patch.role) sessionStorage.setItem(ROLE, patch.role);
  if ('doc' in patch || 'coDrafts' in patch) sessionStorage.setItem(DRAFTS, JSON.stringify({ doc: ui.doc, coDrafts: ui.coDrafts }));
  emit();
}
export function useUi() { useSyncExternalStore(subscribe, () => ver); return ui; }

let timer;
// longer messages stay on screen longer
export function toast(msg) { clearTimeout(timer); setUi({ toast: msg }); timer = setTimeout(() => setUi({ toast: '' }), Math.max(3200, msg.length * 70)); }
// Run an action against the db and toast its message; a successful action's message also goes in the log.
export function run(fn, area = areaOf(location.hash)) {
  const r = update((d) => { const r = fn(d); if (r?.ok && r.msg) addLog(d, area, r.msg, ui.role); return r; });
  if (r?.msg) toast(r.msg);
  return r;
}

export function go(path) { location.hash = '#' + path; window.scrollTo(0, 0); }
export function useRoute() {
  return useSyncExternalStore(
    (f) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); },
    () => location.hash.replace(/^#/, '') || '/',
  );
}
