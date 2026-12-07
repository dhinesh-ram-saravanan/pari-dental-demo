// The owner's reports: a name in the Today list should open the patient card, and WhatsApp must open the chat itself.
import { test, expect } from '@playwright/test';
import { fresh, setRole, axe, toast } from './helpers.js';

const card = (page, name) => page.getByRole('dialog', { name: new RegExp(name + '$') });

test('every patient name in reception’s lists opens the patient card, which closes again', async ({ page }) => {
  await fresh(page);
  const today = page.getByTestId('today-list');
  // a booked patient (the owner's screenshot), a waiting patient and one at checkout
  for (const name of ['Divya Subramanian', 'Saranya Devi', 'Karthik Raja']) {
    await today.getByRole('button', { name: `Show ${name}’s card` }).click();
    const c = card(page, name);
    await expect(c).toContainText('Patient form · Reg.');
    await expect(c).toContainText('Date · Treatment record · Payment · Balance');
    await expect(c.getByRole('button', { name: 'Open full record' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(c).toHaveCount(0);
  }
  // the name button does not trigger the row's own action
  await expect(today.locator('li', { hasText: 'Divya Subramanian' })).toHaveAttribute('data-status', 'notyet');
  await axe(page);

  // actions on the card: add to today, book, open the record
  await today.getByRole('button', { name: 'Show Divya Subramanian’s card' }).click();
  await card(page, 'Divya Subramanian').getByRole('button', { name: 'Add to today' }).click();
  await expect(toast(page)).toContainText('Divya Subramanian added to the queue');
  await expect(today.locator('li', { hasText: 'Divya Subramanian' })).toHaveAttribute('data-status', 'waiting');
  await today.getByRole('button', { name: 'Show Arjun Selvam’s card' }).click();
  await expect(card(page, 'Arjun Selvam')).toContainText(/Remind about ₹[\d,]+ due/); // he owes money
  await card(page, 'Arjun Selvam').getByRole('button', { name: 'Book' }).click();
  await expect(page.getByRole('dialog', { name: 'Book appointment' }).getByRole('combobox', { name: 'Patient' })).toHaveValue('p2');
  await page.keyboard.press('Escape');
  await today.getByRole('button', { name: 'Show Arjun Selvam’s card' }).click();
  await card(page, 'Arjun Selvam').getByRole('button', { name: 'Open full record' }).click();
  await expect(page).toHaveURL(/#\/patients\/p2$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Calendar: bookings and the call list
  await page.getByRole('link', { name: /^Appointments calendar/ }).click();
  await page.getByTestId('bookings').getByRole('button', { name: /^Show .*’s card$/ }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Patient form · Reg.');
  await page.keyboard.press('Escape');
  await page.getByTestId('to-call').getByRole('button', { name: /^Show .*’s card$/ }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Patient form · Reg.');
  await page.keyboard.press('Escape');
  // Lab work
  await page.getByRole('link', { name: /^Lab work/ }).click();
  await page.getByRole('button', { name: 'Show Ashok Rajan’s card' }).click();
  await expect(card(page, 'Ashok Rajan')).toContainText('PFM crown');
  await page.mouse.click(5, 5); // click outside closes it
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // the doctor's waiting cards still open the same card
  await setRole(page, 'Doctor');
  await page.getByRole('button', { name: /Token 5 · arrived/ }).click();
  await expect(card(page, 'Saranya Devi')).toBeVisible();
  await expect(card(page, 'Saranya Devi').getByRole('button', { name: 'Add to today' })).toHaveCount(0); // reception-only actions
});

test('WhatsApp on the desk PC opens the chat in WhatsApp Web directly, always in the same tab', async ({ page, context }) => {
  // never contact real WhatsApp from a test
  await context.route(/web\.whatsapp\.com|wa\.me/, (r) => r.fulfill({ contentType: 'text/html', body: '<title>WhatsApp stand-in</title>' }));
  await fresh(page, '/#/calendar');
  const row = page.getByTestId('to-call').locator('li').first();
  await row.getByRole('button', { name: /More actions/ }).click();
  const wa = page.getByRole('menuitem', { name: 'WhatsApp' });
  const href = await wa.getAttribute('href');
  expect(href).toMatch(/^https:\/\/web\.whatsapp\.com\/send\?phone=91[6-9]\d{9}&text=Hello%20/); // no landing page in between
  await expect(wa).toHaveAttribute('target', 'pari-whatsapp');
  const [first] = await Promise.all([context.waitForEvent('page'), wa.click()]);
  await first.waitForLoadState();
  expect(first.url()).toContain('web.whatsapp.com/send?phone=91');
  // a second WhatsApp click reuses the same tab instead of opening another one
  const before = context.pages().length;
  await page.getByTestId('to-call').locator('li').nth(1).getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'WhatsApp' }).click();
  await expect.poll(() => first.url()).not.toBe(href);
  expect(context.pages().length).toBe(before);
});

test('WhatsApp on a phone opens the WhatsApp app (wa.me)', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' });
  const page = await ctx.newPage();
  await fresh(page, '/#/calendar');
  await page.getByTestId('to-call').locator('li').first().getByRole('button', { name: /More actions/ }).click();
  await expect(page.getByRole('menuitem', { name: 'WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/91[6-9]\d{9}\?text=/);
  await ctx.close();
});

test('tomorrow’s reminders are tracked, and visits left unfinished on an earlier day are raised', async ({ page, context }) => {
  await context.route(/web\.whatsapp\.com|wa\.me/, (r) => r.fulfill({ contentType: 'text/html', body: 'stand-in' }));
  await fresh(page);
  await page.getByRole('region', { name: 'Needs attention' }).getByRole('button', { name: /Show all/ }).click();
  const n = page.locator('.notices li', { hasText: 'booked for tomorrow not reminded yet' });
  await expect(n).toContainText('2 of 2 booked for tomorrow');
  await n.getByRole('button', { name: 'See bookings' }).click();
  const remind = page.getByTestId('bookings').getByRole('link', { name: 'Remind' });
  await expect(remind).toHaveCount(2);
  await remind.first().click();
  await expect(page.getByTestId('bookings')).toContainText('Reminded');
  await expect(page.getByTestId('bookings').getByRole('link', { name: 'Remind' })).toHaveCount(1);
  await page.getByRole('link', { name: /^Front desk/ }).click();
  await page.getByRole('region', { name: 'Needs attention' }).getByRole('button', { name: /Show all/ }).click();
  await expect(page.locator('.notices li', { hasText: 'booked for tomorrow' })).toContainText('1 of 2');

  // yesterday a patient was left "with the doctor" and another "waiting"
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('pariDental.v1')), y = new Date(Date.now() - 864e5).toLocaleDateString('en-CA');
    d.queue.filter((q) => q.status === 'in' || q.pid === 'p12').forEach((q) => { q.date = y; });
    localStorage.setItem('pariDental.v1', JSON.stringify(d));
  });
  await page.reload();
  await expect(page.getByTestId('doctor-bar')).toContainText('Doctor is free'); // yesterday's patient does not block today
  await page.getByRole('region', { name: 'Needs attention' }).getByRole('button', { name: /Show all/ }).click();
  const left = page.locator('.notices li', { hasText: 'Not finished on an earlier day' });
  await expect(left).toContainText('Lakshmi Ramesh (was with the doctor');
  await expect(left).toContainText('Senthil Nathan (was waiting');
  await left.getByRole('button', { name: 'Clear these' }).click();
  await expect(toast(page)).toContainText('2 unfinished visits from earlier days cleared');
  await expect(page.locator('.notices li', { hasText: 'Not finished on an earlier day' })).toHaveCount(0);
});
