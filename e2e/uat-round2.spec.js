// One test per bug the independent acceptance check found, written to fail on the old behaviour.
import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { readFileSync } from 'node:fs';
import { fresh, setRole, toast } from './helpers.js';

const row = (page, name) => page.getByTestId('today-list').locator('li', { hasText: name });
const ahead = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA');
const weekday = (n) => { for (let i = n; ; i++) if (new Date(Date.now() + i * 864e5).getDay() !== 0) return ahead(i); };
const sunday = () => { for (let i = 1; ; i++) if (new Date(Date.now() + i * 864e5).getDay() === 0) return ahead(i); };

test('1 · the call list leaves out patients already booked or waiting today', async ({ page }) => {
  await fresh(page, '/#/calendar');
  await expect(page.getByTestId('to-call').locator('li').first()).toBeVisible();
  for (const id of ['to-call', 'called']) for (const name of ['Divya Subramanian', 'Arjun Selvam', 'Senthil Nathan']) await expect(page.getByTestId(id)).not.toContainText(name); // booked today / waiting / waiting
  const badge = await page.getByRole('link', { name: /^Appointments calendar/ }).locator('.count').innerText();
  await setRole(page, 'Doctor');
  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.locator('.kpi', { hasText: 'Follow-ups due' }).locator('.kv')).toHaveText(badge); // both screens agree
});

test('2 · an unrelated booking does not count as the lab fixing', async ({ page }) => {
  await fresh(page, '/#/calendar');
  const lab = page.getByTestId('to-call').locator('li[data-kind=lab]', { hasText: 'Ashok Rajan' });
  await expect(lab).toBeVisible();
  await page.getByRole('button', { name: '+ Book appointment' }).click();
  const dlg = page.getByRole('dialog', { name: 'Book appointment' });
  await dlg.getByLabel('Find patient').fill('Ashok');
  await dlg.getByLabel('Date').fill(weekday(20));
  await dlg.getByLabel('Reason').fill('Scaling & polishing');
  await dlg.getByRole('button', { name: 'Book' }).click();
  await expect(toast(page)).toContainText('Booked Ashok Rajan');
  await expect(lab).toBeVisible(); // still has to be told the crown is in
  await page.getByRole('link', { name: /^Lab work/ }).click();
  await expect(page.locator('li.fd', { hasText: 'Ashok Rajan' }).locator('.labtrail')).not.toContainText('Fixing booked');
  await expect(page.locator('li.fd', { hasText: 'Prakash Anand' })).toHaveCount(0); // no hand-added item to be confused by in the sample
});

test('3 · appointment times follow clinic hours: 10–1 and 4:30–9:30, Sunday morning only', async ({ page }) => {
  await fresh(page, '/#/calendar');
  await page.getByRole('button', { name: '+ Book appointment' }).click();
  const dlg = page.getByRole('dialog', { name: 'Book appointment' }), time = dlg.getByLabel('Time');
  await dlg.getByLabel('Date').fill(weekday(3));
  const wk = await time.locator('option').allInnerTexts();
  expect(wk[0]).toMatch(/^10:00/);
  expect(wk.some((o) => /^(09|13|14|15|16:00)/.test(o))).toBe(false);
  expect(wk.at(-1)).toMatch(/^21:00/);
  await dlg.getByLabel('Date').fill(sunday());
  const su = await time.locator('option').allInnerTexts();
  expect(su.at(-1)).toMatch(/^12:30/);
});

test('4–6, 8 · a fixing visit brings the next sitting too; plan and Today row are named after the treatment', async ({ page }) => {
  await fresh(page, '/#/doctor', 'doctor');
  await page.getByRole('button', { name: '+ Add treatment' }).click();
  await page.getByLabel('Treatment 2', { exact: true }).selectOption({ label: 'Zirconia crown · ₹10,000' });
  await page.getByLabel('Teeth for treatment 2').fill('36');
  await page.getByRole('button', { name: '+ Add treatment' }).click();
  await page.getByLabel('Treatment 3', { exact: true }).selectOption({ label: 'RCT – molar · ₹5,000' });
  await page.getByLabel('Teeth for treatment 3').fill('46');
  await page.getByLabel('Step for treatment 3').selectOption({ label: 'Sitting 1 today, more sittings needed' });
  await page.getByLabel('Treatment plan', { exact: true }).selectOption('new');
  await page.getByRole('button', { name: 'Hand over to reception' }).click();
  // 5 · not owed until reception charges it
  await page.getByRole('link', { name: 'Overview' }).click();
  const dues = await page.locator('.kpi', { hasText: 'Pending dues' }).locator('.kv').innerText();
  await setRole(page, 'Reception');
  await expect(row(page, 'Lakshmi Ramesh')).toContainText('Zirconia crown 36 (measurement taken)'); // 8 · what was done
  await row(page, 'Lakshmi Ramesh').getByRole('button', { name: 'Checkout' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Plan: ongoing, Zirconia crown – 36'); // 6 · not "Consultation"
  await sheet.getByLabel('Amount received').fill('0');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await setRole(page, 'Doctor');
  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.locator('.kpi', { hasText: 'Pending dues' }).locator('.kv')).not.toHaveText(dues); // owed now, not before
  // lab steps, then the patient comes back
  await setRole(page, 'Reception');
  await page.getByRole('link', { name: /^Lab work/ }).click();
  const item = page.locator('li.fd', { hasText: 'Lakshmi Ramesh' });
  await item.getByRole('button', { name: 'Lab told' }).click();
  await item.getByRole('button', { name: 'Picked up by lab' }).click();
  await item.getByRole('button', { name: 'Received back' }).click();
  await page.getByRole('link', { name: /^Front desk/ }).click();
  await page.getByLabel('Find a patient').fill('Lakshmi');
  await page.getByTestId('search-results').getByRole('button', { name: 'Add to today' }).click();
  await expect(row(page, 'Lakshmi Ramesh').filter({ hasText: 'Waiting' })).toContainText('Zirconia crown 36 fixing');
  await row(page, 'Lakshmi Ramesh').filter({ hasText: 'Waiting' }).getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Send in now' }).click();
  await setRole(page, 'Doctor');
  // 4 · both rows are there by themselves
  await expect(page.getByLabel('Step for treatment 1')).toHaveValue('fit');
  await expect(page.getByLabel('Treatment 2', { exact: true }).locator('option:checked')).toContainText('RCT – molar');
  await expect(page.getByLabel('Step for treatment 2')).toHaveValue('sitting');
  await expect(page.getByLabel('Step for treatment 2').locator('option:checked')).toHaveText('Sitting 2 today, more sittings needed');
  await expect(page.getByLabel('Price for treatment 2 (optional)')).toHaveValue('0');
});

test('9 · the tablet tells a patient already checked in, instead of a new token', async ({ page }) => {
  await fresh(page, '/#/tablet');
  await page.getByRole('button', { name: 'I have visited before' }).click();
  await page.getByLabel('Mobile number').fill('9884561200'); // Saranya, waiting as token 5
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'You are already checked in, Saranya' })).toBeVisible();
  await expect(page.getByTestId('token')).toHaveText('5');
});

test('10 · an exported sheet imports back with every date of birth', async ({ page }, info) => {
  await fresh(page, '/#/patients/info');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export Excel' }).click()]);
  const file = info.outputPath('export.xlsx');
  await dl.saveAs(file);
  const rows = XLSX.utils.sheet_to_json(XLSX.read(readFileSync(file)).Sheets.Patients);
  expect(rows[0]).toMatchObject({ 'Reg No.': 6001, Day: expect.any(Number), Month: expect.any(Number), Year: expect.any(Number) });
  await page.getByTestId('import-file').setInputFiles(file);
  await expect(page.getByTestId('import-summary')).toContainText('0 new');
  await expect(page.getByRole('dialog')).not.toContainText('DOB not understood');
  await page.getByRole('button', { name: /^Import \d+ records$/ }).click();
  await page.goto('/#/patients/info');
  await expect(page.locator('table.xl tr', { hasText: 'Lakshmi Ramesh' })).toContainText(/\d\d\/\d\d\/\d\d/); // DOB still there
});

test('11–13 · 0091 numbers, phone form without a covering message, receipt and register print wording', async ({ page }) => {
  await fresh(page, '/#/register');
  await page.getByLabel('Mobile number').fill('0091 98765 43210');
  await expect(page.getByLabel('Mobile number')).toHaveValue('9876543210');
  // receipt: clinic and mobile numbers labelled, and the step words printed
  await page.goto('/#/front-desk');
  await page.getByTestId('today-list').locator('li', { hasText: 'Karthik Raja' }).getByRole('button', { name: 'Checkout' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Full' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Not needed' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#print')).toContainText('Clinic: 86878 88934 · Mobile: 98842 42784');
  // register print keeps "(planned)" for patients not seen yet
  await page.goto('/#/patients/treatment');
  await page.getByRole('button', { name: 'Print or save PDF' }).click();
  await expect(page.locator('#print')).toContainText('Scaling (planned)');
});

test('12 · on a phone, a failed Submit shows the errors in place, with no message box over the form', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await fresh(page, '/#/form');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText('Enter the full name')).toBeVisible();
  await expect(page.locator('#toast')).not.toHaveClass(/show/);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('div.bad > .seg')).boxShadow)).not.toBe('none'); // Sex is outlined in red
});
