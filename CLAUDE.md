# Pari Dental demo — guide for Claude

Frontend-only clinic app (Vite + React 18, plain JS). All data is in `localStorage` key `pariDental.v1`; hash routing; two tabs stay in sync. See README.md for the folder map.

## Where things go
- A screen or rule for one area → `src/features/<area>/`. Its unit test sits next to it (`<area>.test.js`).
- Used by two or more areas → `src/shared/` (generic UI in `src/shared/ui/`).
- Store, seed, constants, date helpers → `src/core/`. Routing and sidebar → `src/app/`.
- CSS → the matching file in `src/styles/`; new files must be added to `src/styles/index.css` (order matters).
- Tests that cross areas → `tests/flows.test.js`. Browser journeys → `e2e/`.

## Commands
- `npm run dev` · `npm run lint` (zero warnings) · `npm test` · `npm run e2e` (builds and serves on 4173)
- Live site: `BASE_URL=https://pari-dental-demo.vercel.app npx playwright test --workers=1` (one worker, or Vercel's bot check blocks it)

## Rules
- Run lint, unit and e2e before saying something works. Check real output (print, screenshots) — don't claim untested things.
- Pushing to `main` deploys to production (Vercel). Always ask the user before pushing.
- Accounts: GitHub/Vercel under dhineshram@icloud.com only. Repo git identity: `dhinesh ram saravanan` / `dhineshram@icloud.com`. Never touch other repos or Vercel projects.
- The keychain holds a different GitHub account, so push with:
  `git -c credential.helper= -c credential.helper='!gh auth git-credential' push origin main`
- No checkboxes in the UI. Plain, clinic-friendly wording.
