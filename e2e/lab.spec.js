// Lab work (crowns, dentures…): measurement taken → waiting for the supplier → arrived → fitted.
import { test, expect } from '@playwright/test';
import { fresh, setRole, axe, sign, toast } from './helpers.js';

const row = (page, name) => page.getByTestId('today-list').locator('li', { hasText: name });

test('lab work is tracked at every step: measured → lab told → picked up → back → patient told → fitted', async ({ page }) => {
  await fresh(page, '/#/lab');
  const send = page.getByTestId('lab-send'), out = page.getByTestId('lab-out'), back = page.getByTestId('lab-arrived');
  await expect(send.locator('li.fd')).toHaveCount(1);
  await expect(out.locator('li.fd')).toHaveCount(1);
  await expect(back.locator('li.fd')).toHaveCount(1);
  await expect(out).toContainText('Overdue');
  await axe(page);
  await page.screenshot({ path: 'screenshots/lab-0-start.png', fullPage: true });

  // 1 · Doctor takes the measurement and hands over.
  await setRole(page, 'Doctor');
  await page.getByRole('link', { name: 'Today' }).click();
  await page.getByLabel('Treatment 1', { exact: true }).selectOption({ label: 'Teeth Replacement' });
  await expect(page.getByRole('group', { name: 'Step for treatment 1' }).getByRole('button', { pressed: true })).toHaveText('Impression taken');
  await page.getByLabel('Teeth for treatment 1').fill('36');
  await expect(page.getByText('Reception books the fixing at checkout')).toBeVisible();
  await page.getByRole('button', { name: '+ Add another treatment' }).click();
  await page.getByLabel('Treatment 2', { exact: true }).selectOption({ label: 'Teeth Cleaning' });
  await page.getByRole('group', { name: 'Step for treatment 2' }).getByRole('button', { name: 'Plan for later' }).click();
  await expect(page.locator('.savebar')).toContainText('1 planned for later');
  await page.getByRole('button', { name: 'Hand over to reception' }).click();
  await expect(toast(page)).toContainText('handed over');

  // 2 · Reception checks out and books the fixing straight away, 5 lab working days ahead.
  await setRole(page, 'Reception');
  await row(page, 'Lakshmi Ramesh').getByRole('button', { name: 'Checkout' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('impression taken');
  await expect(sheet).toContainText('book the fixing now');
  await expect(sheet.getByRole('button', { name: 'Book now' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByLabel('Reason')).toHaveValue('Teeth Replacement 36 fixing');
  const lab5 = (() => { const d = new Date(); let n = 5; while (n) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n--; } return d.toLocaleDateString('en-CA'); })();
  expect(await sheet.getByLabel('Date').inputValue()).toBe(lab5);
  await expect(sheet).not.toContainText('Teeth Cleaning');
  await expect(sheet.getByTestId('total-due')).toHaveText('₹5,000');
  await sheet.getByLabel('Amount received').fill('4000');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page)).toContainText('balance ₹1,000');

  // 3 · Reception is told to call the lab.
  await page.getByRole('region', { name: 'Needs attention' }).getByRole('button', { name: /Show all/ }).click();
  const notice = page.locator('.notices li', { hasText: 'Call the lab to collect' });
  await expect(notice).toContainText('Teeth Replacement 36 for Lakshmi Ramesh');
  await notice.getByRole('button', { name: 'Lab work' }).click();
  const mine = page.locator('li.fd', { hasText: 'Lakshmi Ramesh' });
  await expect(send.locator('li.fd', { hasText: 'Lakshmi Ramesh' })).toHaveAttribute('data-lab', 'new');
  await expect(mine.locator('.labtrail .done')).toHaveText(['✓ Impression ' + new Date().toLocaleDateString('en-GB').slice(0, 5)]);
  await expect(mine.locator('.labtrail')).toContainText('Fixing booked'); // booked before it even left
  await page.screenshot({ path: 'screenshots/lab-1-to-send.png', fullPage: true });

  // 4 · Lab told, then the lab collects it.
  await mine.getByRole('button', { name: 'Lab told' }).click();
  await expect(mine).toHaveAttribute('data-lab', 'called');
  await expect(mine.locator('.labtrail')).toContainText('✓ Lab told');
  await mine.getByRole('button', { name: 'Picked up by lab' }).click();
  await expect(out.locator('li.fd', { hasText: 'Lakshmi Ramesh' })).toHaveAttribute('data-lab', 'picked');
  await expect(mine.locator('.labtrail')).toContainText('✓ Picked up');
  await expect(mine.locator('.tm')).toContainText('due');
  await page.getByRole('link', { name: /^Appointments calendar/ }).click();
  await expect(page.getByTestId('to-call')).not.toContainText('Lakshmi Ramesh'); // nobody is rung while the lab has it
  await page.getByRole('link', { name: /^Lab work/ }).click();
  await page.screenshot({ path: 'screenshots/lab-2-with-lab.png', fullPage: true });

  // a button pressed by mistake can be undone
  await mine.getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Undo the last step' }).click();
  await expect(mine).toHaveAttribute('data-lab', 'called');
  await mine.getByRole('button', { name: 'Picked up by lab' }).click();

  // the lab's charge goes to expenses
  await mine.getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Supplier, due date and charge' }).click();
  await page.getByLabel('Supplier’s charge (₹)').fill('1800');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page)).toContainText('Lab details saved');

  // 5 · It comes back early. The patient is rung and offered an earlier slot.
  await mine.getByRole('button', { name: 'Received back' }).click();
  await expect(back.locator('li.fd', { hasText: 'Lakshmi Ramesh' })).toHaveAttribute('data-lab', 'arrived');
  await expect(mine.getByRole('button', { name: 'Move fixing' })).toBeVisible();
  await page.screenshot({ path: 'screenshots/lab-3-back.png', fullPage: true });
  await page.getByRole('link', { name: /^Appointments calendar/ }).click();
  const call = page.getByTestId('to-call').locator('li', { hasText: 'Lakshmi Ramesh' });
  await expect(call).toContainText('offer an earlier slot');
  await call.getByRole('button', { name: /More actions/ }).click();
  await expect(page.getByRole('menuitem', { name: 'WhatsApp' })).toHaveAttribute('href', /has%20arrived/);
  await page.keyboard.press('Escape');
  await call.getByRole('button', { name: 'Move earlier' }).click();
  await expect(page.getByRole('dialog', { name: 'Reschedule' })).toBeVisible();
  await page.keyboard.press('Escape');
  await call.getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Told, keeping the booked date' }).click();
  await expect(page.getByTestId('to-call').locator('li', { hasText: 'Lakshmi Ramesh' })).toHaveCount(0);
  await expect(page.getByTestId('called').locator('li', { hasText: 'Lakshmi Ramesh' })).toHaveCount(0);
  await page.getByRole('link', { name: /^Lab work/ }).click();
  await expect(mine.locator('.labtrail')).toContainText('✓ Patient told');
  await expect(mine.getByRole('button', { name: 'Patient told' })).toHaveCount(0);

  // 6 · The patient comes; the doctor's screen is ready for the fixing; the doctor's screen is ready for the fixing.
  await page.getByRole('link', { name: 'Front desk' }).click();
  await page.getByLabel('Find a patient').fill('Lakshmi');
  await page.getByTestId('search-results').getByRole('button', { name: 'Add to today' }).click();
  await row(page, 'Lakshmi Ramesh').getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Send in now' }).click();
  await setRole(page, 'Doctor');
  await expect(page.locator('.labnote.in')).toContainText('Teeth Replacement 36 has arrived from the lab');
  await expect(page.getByLabel('Treatment 1', { exact: true })).toContainText('Teeth Replacement');
  await expect(page.getByRole('group', { name: 'Step for treatment 1' }).getByRole('button', { pressed: true })).toHaveText('Fixed today');
  await expect(page.getByTestId('not-done')).toContainText('Teeth Cleaning'); // the plan made last time, listed to tap (not filled in)
  await page.getByRole('button', { name: 'Hand over to reception' }).click();
  await expect(page.getByRole('button', { name: 'Tooth 36, Crown' })).toHaveCount(0); // chair is free now
  await page.goto('/#/calendar');
  for (let i = 0; i < 2; i++) { await expect(page.getByTestId('bookings')).not.toContainText('Lakshmi Ramesh'); await page.getByRole('button', { name: 'Next week' }).click(); } // the held fixing slot was freed
  await page.getByRole('link', { name: /Lab work/ }).click();
  await page.getByRole('button', { name: /Show fixed \(1\)/ }).click();
  await expect(page.locator('li.fd[data-lab=fitted]')).toContainText('Lakshmi Ramesh');
  await page.goto('/#/patients/p1');
  await expect(page.locator('.tooth[title="Tooth 36, Crown"]')).toBeVisible();

  // The supplier's charge is in this month's expenses; Teeth Replacement is flagged as lab work in the price list.
  await page.getByRole('link', { name: 'Clinic' }).click();
  await expect(page.locator('.li').filter({ has: page.getByLabel('Name of Teeth Replacement', { exact: true }) }).getByRole('button', { name: 'Lab work' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('radio', { name: 'Expenses' }).click();
  await expect(page.locator('.li', { hasText: '· lab work' })).toContainText('₹1,800');
});

test('reception adds a lab item by hand', async ({ page }) => {
  await fresh(page, '/#/lab');
  await page.getByRole('button', { name: '+ Lab item' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add a lab item' });
  await dlg.getByRole('button', { name: 'Add to lab work' }).click();
  await expect(dlg.getByText('Choose the patient')).toBeVisible();
  await dlg.getByLabel('Find patient').fill('Fathima'); // one match picks her
  await expect(dlg.getByRole('combobox', { name: 'Patient' })).toHaveValue('p5');
  await dlg.getByLabel('What is being made').selectOption({ label: 'Teeth Replacement' });
  await dlg.getByLabel('Teeth', { exact: true }).fill('99');
  await dlg.getByRole('button', { name: 'Add to lab work' }).click();
  await expect(dlg.getByText('“99” is not a tooth number')).toBeVisible();
  await dlg.getByLabel('Teeth', { exact: true }).fill('');
  await expect(dlg.getByLabel('Supplier (lab)')).toHaveValue('Precision Dental Lab'); // last supplier used
  await axe(page);
  await dlg.getByRole('button', { name: 'Add to lab work' }).click();
  await expect(toast(page)).toContainText('Teeth Replacement added for Fathima Begum');
  const mine = page.getByTestId('lab-out').locator('li', { hasText: 'Fathima Begum' }); // the lab already has it
  await expect(mine).toContainText('Teeth Replacement');
  await expect(mine).toContainText('added at the desk');
  await mine.getByRole('button', { name: 'Received back' }).click();
  await expect(page.getByTestId('lab-arrived').locator('li', { hasText: 'Fathima Begum' }).getByRole('button', { name: 'Book fixing' })).toBeVisible();
});

test('mistakes can be undone: the doctor takes a visit back, reception reopens a checkout', async ({ page }) => {
  await fresh(page, '/#/doctor', 'doctor');
  await page.getByLabel('Remarks for the register (optional)').fill('first try');
  await page.getByRole('button', { name: 'Teeth Filling 25', exact: true }).click(); // her planned filling, tapped from "Not done yet"
  await page.getByRole('button', { name: 'Hand over to reception' }).click();
  await page.locator('p', { hasText: 'Lakshmi Ramesh' }).getByRole('button', { name: 'Take back to correct' }).click();
  await expect(toast(page)).toContainText('back in your chair');
  await expect(page.getByLabel('Remarks for the register (optional)')).toHaveValue('first try');
  await expect(page.getByLabel('Treatment 1', { exact: true }).locator('option:checked')).toContainText('Teeth Filling');
  await page.getByText('Tooth chart (optional)').click();
  await page.getByRole('radio', { name: 'Milk teeth' }).click(); // child chart
  await expect(page.getByRole('button', { name: 'Tooth 55', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tooth 18', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Hand over to reception' }).click();

  await setRole(page, 'Reception');
  await row(page, 'Lakshmi Ramesh').getByRole('button', { name: 'Checkout' }).click();
  await page.getByRole('dialog').getByLabel('Amount received').fill('200');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: /Show finished/ }).click();
  const done = page.locator('li.fd[data-status=done]', { hasText: 'Lakshmi Ramesh' });
  page.once('dialog', (d) => d.accept());
  await done.getByRole('button', { name: /More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Reopen checkout to correct it' }).click();
  await expect(row(page, 'Lakshmi Ramesh')).toHaveAttribute('data-status', 'checkout');

  // Calendar: earlier days can be opened; a typed name works as a signature.
  await page.getByRole('link', { name: 'Appointments calendar' }).click();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByRole('button', { name: 'Today', exact: true })).toBeVisible();
  await page.goto('/#/register');
  await page.getByLabel('Full name').fill('Mala Devi'); await page.getByRole('radio', { name: 'Female', exact: true }).click();
  await page.getByLabel('Age').fill('44'); await page.getByLabel('Address').fill('9, Nehru Street, Tambaram'); await page.getByLabel('Mobile number').fill('9840022331');
  await page.getByLabel('Your main complaint').fill('Loose tooth'); await page.getByRole('button', { name: 'I agree' }).click();
  await page.getByLabel('Cannot draw? Type your name here to sign').fill('Mala Devi');
  await page.getByRole('button', { name: 'Register and add to today' }).click();
  await expect(row(page, 'Mala Devi')).toBeVisible();
});

test('a form filled on the patient’s own phone reaches the desk through a WhatsApp link', async ({ browser }) => {
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' })).newPage();
  await fresh(phone, '/#/form');
  await phone.getByLabel('Full name').fill('Anbu Selvan'); await phone.getByRole('radio', { name: 'Male', exact: true }).click();
  await phone.getByLabel('Age').fill('34'); await phone.getByLabel('Address').fill('12, Main Road, Selaiyur'); await phone.getByLabel('Mobile number').fill('9876543210');
  await phone.getByLabel('Allergic to any medicines? (specify)').fill('Penicillin');
  await phone.getByRole('button', { name: 'Tooth pain', exact: true }).click(); await phone.getByRole('button', { name: 'I agree' }).click();
  await sign(phone);
  await phone.getByRole('button', { name: 'Submit' }).click();
  const wa = phone.getByRole('link', { name: 'Send my form on WhatsApp' });
  await expect(wa).toHaveAttribute('href', /^https:\/\/wa\.me\/919884242784\?text=/); // on a phone: the WhatsApp app, to the clinic's mobile
  const link = decodeURIComponent((await wa.getAttribute('href')).split('text=')[1]).split(': ')[1];
  await phone.context().close();

  // The desk PC is a different device with its own data.
  const desk = await (await browser.newContext()).newPage();
  await fresh(desk, new URL(link).pathname + new URL(link).hash);
  await expect(desk.getByRole('heading', { name: 'Mr. Anbu Selvan' })).toBeVisible();
  await expect(desk.locator('.sheetcard')).toContainText('Penicillin');
  await desk.getByRole('button', { name: 'Add Anbu Selvan to today’s queue' }).click();
  await expect(desk.getByTestId('today-list').locator('li', { hasText: 'Anbu Selvan' })).toContainText('New form');
  await desk.goto('/#/form-in/garbage');
  await expect(desk.locator('.warnline')).toContainText('damaged');
  await desk.context().close();
});
