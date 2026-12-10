// The clinic's corrections: payment mode, receipt on save, sittings, tooth undo, report picker, stationery, theme.
import { test, expect } from '@playwright/test';
import { fresh, setRole, axe, toast } from './helpers.js';

const row = (page, name) => page.getByTestId('today-list').locator('li', { hasText: name });

test('checkout: Account transfer is a payment mode and saving prints the receipt', async ({ page }) => {
  await fresh(page);
  await row(page, 'Karthik Raja').getByRole('button', { name: 'Checkout' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Amount received').fill('1000');
  await sheet.getByRole('button', { name: 'Account transfer' }).click();
  await sheet.getByRole('button', { name: 'Not needed' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#print')).toContainText('RECEIPT'); // sent to the printer without another click
  await expect(page.locator('#print')).toContainText('Received (Account transfer)');
  await expect(page.locator('#print')).toContainText('₹1,000');
  await page.goto('/#/patients/p4');
  await expect(page.getByLabel('Payment mode').locator('option')).toHaveText(['Cash', 'UPI', 'Card', 'Account transfer']);
  await page.getByRole('link', { name: 'Patient register' }).click();
  await expect(page.getByRole('heading', { name: 'Patient register' })).toBeVisible();
});

test('doctor: sittings carry on by themselves, and pressing a wrongly marked tooth again undoes it', async ({ page }) => {
  await fresh(page, '/#/doctor', 'doctor');
  // tooth undo (the chart is folded away; the doctor opens it only if he wants it)
  await page.getByText('Tooth chart (optional)').click();
  await page.getByRole('button', { name: 'Tooth 24', exact: true }).click();
  await page.getByRole('button', { name: 'Crown', exact: true }).click();
  const marked = page.getByRole('button', { name: 'Tooth 24, Crown' });
  await expect(marked).toBeVisible();
  await marked.click();
  await expect(toast(page)).toContainText('Mark on tooth 24 removed');
  await expect(page.getByRole('button', { name: 'Tooth 24', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Tooth 16, Crown' })).toBeVisible(); // marks from earlier visits are not touched
  await page.getByRole('button', { name: 'Tooth 16, Crown' }).click();
  await page.getByRole('button', { name: 'Tooth 16, Crown' }).click();
  await expect(page.getByRole('button', { name: 'Tooth 16, Crown' })).toBeVisible();

  // sitting 1 today, charged in full
  await page.getByLabel('Treatment 1', { exact: true }).selectOption({ label: 'Root Canal Treatment' });
  await page.getByLabel('Teeth for treatment 1').fill('36');
  await page.getByRole('group', { name: 'Step for treatment 1' }).getByRole('button', { name: 'Sitting 1' }).click();
  await expect(page.locator('.savebar')).toContainText('Next: Root Canal Treatment 36 (next sitting)'); // suggested by itself
  await page.getByRole('button', { name: 'Hand over to reception' }).click();
  await setRole(page, 'Reception');
  await row(page, 'Lakshmi Ramesh').getByRole('button', { name: 'Checkout' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Root Canal Treatment · 36 · sitting 1');
  await expect(sheet.getByTestId('total-due')).toHaveText('₹4,000');
  await sheet.getByRole('button', { name: 'Full' }).click();
  await sheet.getByRole('button', { name: 'Not needed' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();

  // next visit: it is already "sitting 2" at ₹0
  await page.getByLabel('Find a patient').fill('Lakshmi');
  await page.getByTestId('search-results').getByRole('button', { name: 'Add to today' }).click();
  await row(page, 'Lakshmi Ramesh').getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Send in now' }).click();
  await setRole(page, 'Doctor');
  await expect(page.getByLabel('Treatment 1', { exact: true }).locator('option:checked')).toContainText('Root Canal Treatment'); // picked up by itself
  const step = page.getByRole('group', { name: 'Step for treatment 1' });
  await expect(step.getByRole('button', { pressed: true })).toHaveText('Sitting 2');
  await expect(page.getByLabel('Teeth for treatment 1')).toHaveValue('36');
  await step.getByRole('button', { name: 'Done today (sitting 2, completed)' }).click();
  await page.getByRole('button', { name: 'Hand over to reception' }).click();
  await page.goto('/#/patients/treatment');
  await expect(page.locator('table.reg')).toContainText('Root Canal Treatment 36 (sitting 1)');
  await expect(page.locator('table.reg')).toContainText('Root Canal Treatment 36 (sitting 2, completed)');
});

test('reports: type to find the patient, pick one or several visit dates; letterhead and prescription pad print', async ({ page }) => {
  await fresh(page, '/#/reports/new', 'doctor');
  await page.getByLabel('Find patient').fill('lakshmi r'); // one match is chosen for you
  await expect(page.getByRole('combobox', { name: 'Patient' })).toHaveValue('p1');
  const preview = page.getByTestId('report-preview');
  await expect(preview.locator('img.sheetbg')).toHaveAttribute('src', '/letterhead.jpg'); // the clinic's own letterhead
  const pills = page.locator('.pills .ptog');
  expect(await pills.count()).toBeGreaterThan(2);
  await pills.filter({ hasText: 'Root Canal Treatment' }).click();
  await expect(preview).toContainText('Root canal treatment of 16');
  await expect(preview).not.toContainText('Replacement of 16');
  await pills.filter({ hasText: 'Teeth Replacement' }).click(); // several visits
  await expect(preview).toContainText('Replacement of 16');
  await expect(page.getByText('2 visits chosen.')).toBeVisible();
  await axe(page);
  await page.screenshot({ path: 'screenshots/desktop-report-letterhead.png', fullPage: true });

  // the doctor prints the prescription himself, before handing over, on the clinic's pad
  await page.goto('/#/doctor');
  await page.getByRole('button', { name: 'Print prescription' }).click();
  await expect(toast(page)).toContainText('Add the medicines under Prescription first');
  await page.getByText('Prescription', { exact: true }).click();
  await page.getByRole('button', { name: '+ Paracetamol 650mg' }).click();
  await page.getByRole('button', { name: 'Print prescription' }).click();
  const rx = page.locator('#print .rxpage');
  await expect(rx.locator('img.sheetbg')).toHaveAttribute('src', '/rx-pad.jpg');
  await expect(rx).toContainText('Mrs. Lakshmi Ramesh');
  await expect(rx).toContainText('Allergic to: Penicillin');
  await expect(rx).toContainText('Paracetamol 650mg');
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ path: 'screenshots/print-prescription.pdf', preferCSSPageSize: true });
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length).toBe(1);
  await page.emulateMedia({ media: 'screen' });
  // ...and can start the report from the same screen, with the patient already chosen
  await page.getByRole('button', { name: 'Write report' }).click();
  await expect(page.getByRole('combobox', { name: 'Patient' })).toHaveValue('p1');
  // reception can still print it at checkout
  await page.goto('/#/doctor');
  await page.getByRole('button', { name: 'Teeth Filling 25', exact: true }).click();
  await page.getByRole('button', { name: 'Hand over to reception' }).click();
  await setRole(page, 'Reception');
  await row(page, 'Lakshmi Ramesh').getByRole('button', { name: 'Checkout' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Print', exact: true }).click(); // the prescription, not "Save and print receipt"
  await expect(page.locator('#print .rxpage')).toContainText('Paracetamol 650mg');
});

test('colour theme: the logo’s navy and teal can be switched on, is remembered, and passes the contrast check', async ({ page }) => {
  await fresh(page);
  await page.getByRole('group', { name: 'Colour theme' }).getByRole('button', { name: 'Pari blue' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-brand', 'pari');
  expect(await page.evaluate(() => getComputedStyle(document.body, '::after').backgroundImage)).toContain('pari-mark.jpg'); // logo behind the page
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 250, 240)');
  for (const path of ['/#/front-desk', '/#/calendar', '/#/lab', '/#/inventory', '/#/patients/treatment', '/#/patients/info', '/#/patients/p1', '/#/register', '/#/team', '/#/doctor', '/#/overview', '/#/clinic', '/#/reports', '/#/reports/new', '/#/tablet', '/#/form']) {
    await page.goto(path);
    await expect(page.locator('#main h1').first()).toBeVisible();
    await axe(page);
    await page.screenshot({ path: `screenshots/pari-${path.replace(/[^a-z0-9]+/gi, '-')}.png`, fullPage: true });
  }
  await page.goto('/#/front-desk'); await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-brand', 'pari'); // remembered on this computer
  await page.getByRole('group', { name: 'Colour theme' }).getByRole('button', { name: 'Linen' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-brand', 'pari');
});
