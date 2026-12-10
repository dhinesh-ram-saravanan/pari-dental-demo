// Records an end-to-end tour of the app as a video with captions.
// Run: npm run build && npx vite preview --port 4180, then `node scripts/tour.js` (or BASE_URL=https://… node scripts/tour.js).
// The video lands in screenshots/tour/.
import { chromium } from '@playwright/test';
import { mkdirSync, readdirSync, renameSync } from 'node:fs';

const BASE = process.env.BASE_URL || 'http://localhost:4180';
const OUT = 'screenshots/tour';
const W = 1440, H = 900;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } } });
await ctx.addInitScript(() => {
  if (!sessionStorage.getItem('tour.init')) { localStorage.clear(); sessionStorage.setItem('tour.init', '1'); sessionStorage.setItem('pariDental.role', 'reception'); }
  window.print = () => {};
  // caption bar and title cards, drawn over the app
  window.__cap = (title, text) => {
    let b = document.getElementById('tourcap');
    if (!b) {
      b = document.createElement('div'); b.id = 'tourcap';
      b.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:99999;width:400px;background:rgba(20,35,58,.94);color:#fff;font:15px/1.45 system-ui,sans-serif;padding:12px 16px;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.25);pointer-events:none';
      document.body.appendChild(b);
    }
    b.innerHTML = `<div style="font-weight:700;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#7fe3df;margin-bottom:4px">${title}</div>${text}`;
  };
  window.__card = (big, small) => {
    let c = document.getElementById('tourcard');
    if (!big) { c?.remove(); return; }
    if (!c) { c = document.createElement('div'); c.id = 'tourcard'; document.body.appendChild(c); }
    c.style.cssText = 'position:fixed;inset:0;z-index:100000;background:linear-gradient(135deg,#0f3a6b,#0b7f8a);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:system-ui,sans-serif;padding:40px';
    c.innerHTML = `<div style="font-size:46px;font-weight:800;letter-spacing:-.01em">${big}</div><div style="font-size:20px;margin-top:14px;opacity:.9;max-width:760px;line-height:1.5">${small}</div>`;
  };
});

const page = await ctx.newPage();
await page.emulateMedia({ reducedMotion: 'reduce' });
const pause = (ms) => page.waitForTimeout(ms);
let shot = 0; // a still per caption, to check the video without playing it
const cap = async (title, text, ms = 4200) => { await page.evaluate(([a, b]) => window.__cap(a, b), [title, text]); await pause(Math.min(ms, 500)); await page.screenshot({ path: `${OUT}/${String(++shot).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 50 }); await pause(Math.max(0, ms - 500)); };
const card = async (big, small, ms = 4000) => { await page.evaluate(([a, b]) => window.__card(a, b), [big, small]); await pause(ms); await page.evaluate(() => window.__card()); };
// show what is about to be pressed, then press it
const tap = async (loc, ms = 900) => {
  await loc.scrollIntoViewIfNeeded();
  await loc.evaluate((el) => { el.style.outline = '3px solid #ff5a1f'; el.style.outlineOffset = '3px'; });
  await pause(ms);
  await loc.evaluate((el) => { el.style.outline = ''; el.style.outlineOffset = ''; });
  await loc.click();
};
const type = async (loc, text) => { await loc.scrollIntoViewIfNeeded(); await loc.click(); await loc.pressSequentially(text, { delay: 70 }); };
const row = (name) => page.getByTestId('today-list').locator('li', { hasText: name });
const role = (r) => tap(page.getByRole('group', { name: 'Role' }).getByRole('button', { name: r }), 600);
const go = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await pause(900); };
const top = () => page.evaluate(() => window.scrollTo({ top: 0 }));
const scrollTo = (loc) => loc.scrollIntoViewIfNeeded();
const showPrint = async (ms) => { await page.emulateMedia({ media: 'print' }); await pause(600); await page.screenshot({ path: `${OUT}/${String(shot).padStart(2, '0')}p.jpg`, type: 'jpeg', quality: 50 }); await pause(ms - 600); await page.emulateMedia({ media: 'screen' }); };

await page.goto(BASE + '/#/front-desk');
await page.locator('#main').waitFor();
await card('Pari Dental Hospital', 'A tour of the clinic app: reception, the doctor, lab work, records and reports.', 4500);

// ── Reception ──
await cap('Front desk', 'Reception’s home. “Needs attention” lists what to act on: forms to check, late patients, who is waiting to pay, dues, lab work back, low stock.');
await scrollTo(page.getByTestId('today-list'));
await cap('Today’s queue', 'Everyone booked or waiting today, with their token, reason and alerts. The black bar shows who is with the doctor.');
await tap(row('Divya Subramanian').getByRole('button', { name: 'Check in' }));
await cap('Check in', 'A booked patient arrives: one tap and she joins the waiting list.', 3000);
await top();
await type(page.getByLabel('Find a patient'), 'Ganesh');
await pause(700);
await tap(page.getByTestId('search-results').getByRole('button', { name: 'Add to today' }));
await cap('Returning patient', 'Search by name, mobile or Reg. No. and add them to today’s queue.', 3200);
const complaint = row('Ganesh Kumar').getByRole('textbox');
if (await complaint.count()) { await type(complaint.first(), 'Pain lower left, 3 days'); await complaint.first().press('Enter'); await cap('Today’s complaint', 'Reception notes why they came today. The doctor sees it in the chair.', 3500); }

// ── Doctor ──
await role('Doctor');
await pause(800);
await cap('The doctor’s screen', 'The patient in the chair appears by herself: her form, alerts in red, and today’s complaint.');
await scrollTo(page.getByTestId('not-done'));
await cap('Planned but never done', 'A filling was advised in April, with that day’s findings, and the booking was missed. The doctor can show the patient exactly what was planned and when.', 6000);
await tap(page.getByRole('button', { name: 'Teeth Filling 25', exact: true }));
await scrollTo(page.getByLabel('Teeth for treatment 1'));
await cap('Treatment record', 'Like the back of the paper case sheet: tooth, treatment, and one step — Done today, Sitting 1, Plan for later, or Impression taken for lab work. No rates on the doctor’s screen.', 6000);
await scrollTo(page.getByText('Next sitting suggested'));
await type(page.getByLabel('Tooth for next sitting'), '26');
await page.getByLabel('Treatment for next sitting').selectOption({ label: 'Root Canal Treatment' });
await tap(page.getByRole('button', { name: '1 week' }), 600);
await cap('Next sitting', 'What the next appointment is for and when. It goes straight to reception’s booking.', 4500);
await page.getByText('Prescription', { exact: true }).click();
await tap(page.getByRole('button', { name: '+ Sensitivity toothpaste' }), 600);
await cap('Prescription', 'Quick picks with 1-0-1 timings. Allergies are checked before anything is added.', 3800);
await tap(page.getByRole('button', { name: 'Print prescription' }));
await pause(400);
await cap('On the clinic’s pad', 'Printed on Pari’s prescription pad, beside its list of services.', 600);
await showPrint(4500);
await tap(page.getByRole('button', { name: 'Hand over to reception' }));
await cap('Hand over', 'One tap. Reception now sees the visit waiting for checkout.', 3200);

// ── Reception: send in, checkout ──
await role('Reception');
await pause(600);
const bar = page.getByTestId('doctor-bar');
await tap(bar.getByRole('button', { name: 'Send in' }));
await cap('Send in', 'The doctor is free: reception sends the next patient in.', 3000);
await tap(row('Lakshmi Ramesh').getByRole('button', { name: 'Checkout' }));
const sheet = page.getByRole('dialog', { name: 'Lakshmi Ramesh · checkout' });
await cap('Checkout', 'The rate comes from the clinic’s price list. Take the full amount or a part payment, by cash, UPI or card.', 4500);
await tap(sheet.getByRole('button', { name: /^Full/ }));
await tap(sheet.getByRole('button', { name: 'UPI' }), 600);
await scrollTo(sheet.getByText(/doctor suggests/));
await cap('Book the next visit', 'The doctor’s suggestion is already filled in: Root Canal Treatment 26, in a week.', 4500);
await tap(sheet.getByRole('button', { name: /^Save/ }));
await cap('Receipt', 'Saved, and the receipt prints on the clinic letterhead.', 600);
await showPrint(4000);

// ── Lab work: impression ──
await role('Doctor');
await pause(800);
await cap('Lab work starts in the chair', 'Saranya needs a crown. The doctor records the tooth and Teeth Replacement, then taps Impression taken.', 4200);
await type(page.getByLabel('Teeth for treatment 1'), '46');
await page.getByLabel('Treatment 1', { exact: true }).selectOption({ label: 'Teeth Replacement' });
await tap(page.getByRole('button', { name: 'Impression taken' }));
const imp = page.getByRole('dialog');
await cap('Impression details', 'The key details from the lab’s paper form: lab, work type, shade, due date, urgent. Everything is pre-filled; one tap saves.', 5000);
await tap(imp.getByRole('radio', { name: 'Zirconia' }), 600);
await type(imp.getByLabel('Shade'), 'A2');
await tap(imp.getByRole('button', { name: 'Save' }));
await tap(page.getByRole('button', { name: 'Hand over to reception' }));
await pause(800);
await go('#/lab');
await cap('Lab work', 'Every crown and denture, step by step: impression → lab told → picked up → back → patient told → fixed. Overdue and urgent jobs show in red.', 6000);
const mine = page.locator('li.fd', { hasText: 'Saranya Devi' });
if (await mine.count()) { await tap(mine.first().getByRole('button', { name: 'Lab told' })); await cap('Reception carries on', 'Reception presses each step as it happens.', 3000); }

// ── Case sheet ──
await go('#/patients/p1');
await top();
await cap('Case sheet', 'The paper case sheet, on screen: the patient’s details, the “Not done yet” box, then the treatment record visit by visit.', 5000);
await scrollTo(page.getByTestId('record'));
await cap('Treatment record', 'Date, tooth, what was done, the step, notes and advice — and the money for reception.', 4500);
await top();
await tap(page.getByRole('button', { name: /print or save PDF/ }));
await cap('Print or save as PDF', 'Front: the patient’s information on the letterhead. Back: the treatment record.', 600);
await showPrint(4500);

// ── Calendar, registers, overview ──
await go('#/calendar');
await cap('Appointments calendar', 'Bookings by day, and the call list: lab work back, missed bookings, follow-ups and treatment still to do.', 5000);
await go('#/patients/treatment');
await cap('Patient register', 'Every visit, with filters for who owes money and treatment still to do. Download as Excel or CSV, or print.', 5000);
await go('#/overview');
await cap('Overview', 'The owner’s numbers: today’s patients, money collected, dues, chair time, stock alerts. Tap any number for the list.', 5000);
await go('#/inventory');
await cap('Stock', 'Stock in, and stock used by treatments comes off by itself. Low and expiring items are flagged.', 4200);
await go('#/clinic');
await cap('Clinic settings', 'The services from the prescription pad: rates, categories, lab work and stock used — all set by the clinic. Plus expenses, team and settings.', 5000);
await go('#/logs');
await cap('Logs', 'Everything done in the app today, in plain words, with who did it.', 4500);

await card('Pari Dental Hospital', 'Reception and the doctor, working from one simple app.', 4000);
await page.close();
await ctx.close();
await browser.close();
const f = readdirSync(OUT).filter((x) => x.endsWith('.webm') && x !== 'pari-tour.webm');
if (f.length) renameSync(`${OUT}/${f[0]}`, `${OUT}/pari-tour.webm`);
console.log('saved', `${OUT}/pari-tour.webm`);
