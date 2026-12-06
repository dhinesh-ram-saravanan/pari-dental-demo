# Pari Dental Hospital – clinic app (demo)

Frontend-only demo of a clinic management app for Pari Dental Hospital, Kamarajapuram, Chennai.
No backend: everything lives in `localStorage` (`pariDental.v1`), seeded with a sample clinic on first load.
Open it in two tabs — reception in one, doctor in the other — and they stay in sync.

- Reception: `#/front-desk` · Doctor: `#/doctor` · Patient QR form: `#/form`
- **Reset demo data** is under Doctor › Clinic › Settings. The sample day is rebuilt automatically each new day.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run lint && npm test && npm run e2e
BASE_URL=https://example.vercel.app npx playwright test   # run the UAT suite against a deployment
```

## Layout

Code is grouped by area of the clinic. Each feature folder holds its screens (`.jsx`), its rules (`.js`) and its unit tests (`.test.js`).

```
src/
  main.jsx            entry point
  app/                shell: routing (App), sidebar, icons, error boundary
  core/               store (localStorage + two-tab sync), seed data, constants, dates, age
  shared/             patient lookups, contact/WhatsApp links, notices, the patient card
    ui/               Menu, Modal, form controls, ToothChart, SignaturePad
  features/
    front-desk/       queue, checkout, receipt
    calendar/         calendar, booking, follow-ups
    registration/     QR form, tablet kiosk, form validation
    doctor/           Today, consultation, prescription print
    patients/         patient register, information register (Excel), record
    lab/              lab work tracking
    billing/          balances, payments, approvals
    inventory/        stock
    overview/         KPIs
    reports/          letterhead reports
    clinic/           clinic settings, team
  styles/             index.css imports the rest in order (base → theme → print)
tests/                cross-area unit tests (flows.test.js) and fixtures
e2e/                  Playwright UAT journeys with axe checks
reference/            the approved prototype and a sample of the clinic's old Excel sheet
public/               letterhead, prescription pad and logo images
```

## Deploy

Pushing to `main` deploys to https://pari-dental-demo.vercel.app automatically (Vercel is connected to this repository).
