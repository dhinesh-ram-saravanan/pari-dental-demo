// The letter and the prescription must sit inside the blank part of the clinic's stationery at every size.
import { test, expect } from '@playwright/test';
import { fresh } from './helpers.js';

// where the printed header ends and the working-hours bar begins, as a share of the sheet's height
const LETTER = { top: 0.16, bottom: 0.945 }, PAD = { top: 0.215, bottom: 0.955 };
const inside = (page, sheet, parts, zone) => page.evaluate(([s, ps, z]) => {
  const b = document.querySelector(s).getBoundingClientRect();
  return ps.map((p) => { const r = document.querySelector(p).getBoundingClientRect(); return { p, top: +((r.top - b.top) / b.height).toFixed(3), bottom: +((r.bottom - b.top) / b.height).toFixed(3), ok: r.top >= b.top + z.top * b.height - 1 && r.bottom <= b.top + z.bottom * b.height + 1 && r.left >= b.left && r.right <= b.right + 1 }; });
}, [sheet, parts, zone]);

test('report: the letter stays inside the letterhead in the preview at every width, and in print', async ({ page }) => {
  await fresh(page, '/#/reports', 'doctor');
  await page.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByTestId('report-preview').locator('.sign')).toBeVisible();
  for (const w of [1440, 1180, 1000, 768, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await inside(page, '[data-testid=report-preview] .rdoc', ['[data-testid=report-preview] .rd-date', '[data-testid=report-preview] .sign'], LETTER);
    expect(r.filter((x) => !x.ok), `preview at ${w}px`).toEqual([]);
    await page.getByTestId('report-preview').screenshot({ path: `screenshots/letter-preview-${w}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/reports');
  // paper as a normal print dialog offers it: A4 with no margins, A4 with margins, and US Letter
  for (const [name, opt] of [['a4', { preferCSSPageSize: true }], ['a4-margins', { format: 'A4', margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' } }], ['letter', { format: 'Letter' }]]) {
    await page.getByRole('button', { name: 'Print', exact: true }).click();
    await page.emulateMedia({ media: 'print' });
    const r = await inside(page, '#print .rdoc', ['#print .rd-date', '#print .sign'], LETTER);
    expect(r.filter((x) => !x.ok), `print ${name}`).toEqual([]);
    const pdf = await page.pdf({ path: `screenshots/letter-${name}.pdf`, ...opt });
    expect((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length, `pages on ${name}`).toBe(1);
    await page.emulateMedia({ media: 'screen' });
  }
});

test('prescription: name, date, medicines and signature sit in the pad’s blank areas, one page', async ({ page }) => {
  await fresh(page, '/#/doctor', 'doctor');
  await page.getByText('Prescription', { exact: true }).click();
  for (const m of ['+ Paracetamol 650mg', '+ Chlorhexidine mouthwash', '+ Sensitivity toothpaste']) await page.getByRole('button', { name: m }).click();
  for (const [name, opt] of [['pad', { preferCSSPageSize: true }], ['a4', { format: 'A4' }], ['a5', { format: 'A5' }]]) {
    await page.getByRole('button', { name: 'Print prescription' }).click();
    await page.emulateMedia({ media: 'print' });
    const r = await inside(page, '#print .rxpage', ['#print .rxname', '#print .rxdate', '#print .rxtext', '#print .rxsign'], PAD);
    expect(r.filter((x) => !x.ok), `prescription on ${name}`).toEqual([]);
    const pdf = await page.pdf({ path: `screenshots/rx-${name}.pdf`, ...opt });
    expect((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length, `pages on ${name}`).toBe(1);
    await page.emulateMedia({ media: 'screen' });
  }
});
