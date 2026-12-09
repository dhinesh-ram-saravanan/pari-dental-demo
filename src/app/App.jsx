import { useEffect } from 'react';
import { go, setUi, useDb, useRoute, useUi } from '../core/store.js';
import BookModal from '../features/calendar/BookModal.jsx';
import Calendar from '../features/calendar/Calendar.jsx';
import Clinic from '../features/clinic/Clinic.jsx';
import Team from '../features/clinic/Team.jsx';
import Doctor from '../features/doctor/Today.jsx';
import CheckoutSheet from '../features/front-desk/CheckoutSheet.jsx';
import FrontDesk from '../features/front-desk/FrontDesk.jsx';
import Inventory from '../features/inventory/Inventory.jsx';
import Logs from '../features/logs/Logs.jsx';
import LabWork from '../features/lab/LabWork.jsx';
import Overview from '../features/overview/Overview.jsx';
import PatientInfo from '../features/patients/PatientInfo.jsx';
import PatientRecord from '../features/patients/PatientRecord.jsx';
import PatientRegister from '../features/patients/PatientRegister.jsx';
import FormIn from '../features/registration/FormIn.jsx';
import Kiosk from '../features/registration/Kiosk.jsx';
import QrModal from '../features/registration/QrModal.jsx';
import Register from '../features/registration/Register.jsx';
import { ReportEdit, Reports } from '../features/reports/Reports.jsx';
import { Peek } from '../shared/PatientCard.jsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { HOME, Sidebar } from './Sidebar.jsx';

export function page(route) {
  const [, a, b] = route.split('/');
  if (a === 'front-desk') return <FrontDesk />;
  if (a === 'calendar') return <Calendar />;
  if (a === 'register') return <Register id={b} key={b || 'new'} />;
  if (a === 'doctor') return <Doctor />;
  if (a === 'overview') return <Overview />;
  if (a === 'patients') return b === 'treatment' ? <PatientRegister /> : b === 'info' || !b ? <PatientInfo /> : <PatientRecord id={b} key={b} />;
  if (a === 'inventory') return <Inventory />;
  if (a === 'lab') return <LabWork />;
  if (a === 'form-in' && b) return <FormIn code={b} key={b} />;
  if (a === 'reports') return b ? <ReportEdit id={b} key={b} /> : <Reports />;
  if (a === 'team') return <Team />;
  if (a === 'clinic') return <Clinic />;
  if (a === 'logs') return <Logs />;
  return null;
}

function PeekHost() { const db = useDb(), ui = useUi(); return <Peek db={db} pid={ui.peek} onClose={() => setUi({ peek: null })} />; }

export default function App() {
  const ui = useUi(), route = useRoute();
  const kiosk = route === '/form' || route === '/tablet';
  const view = kiosk ? null : page(route);
  useEffect(() => { if (!kiosk && !view) go(HOME[ui.role]); }, [kiosk, view, ui.role]);
  // The tab is named after the page's heading, kept current as it changes (a hand-over, the next patient on the tablet).
  useEffect(() => { const h = document.querySelector('#main h1'); document.title = (h ? h.textContent + ' · ' : '') + 'Pari Dental Hospital'; });
  // A new page closes any pop-up left open and takes focus, so keyboard and screen-reader users know the page changed.
  useEffect(() => {
    setUi({ qr: false, peek: null, book: null });
    const h = document.querySelector('#main h1');
    if (h && document.activeElement === document.body) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }, [route]);
  // Print whatever was put in ui.print, then clear it.
  useEffect(() => {
    if (!ui.print) return;
    const done = () => setUi({ print: null });
    window.addEventListener('afterprint', done, { once: true });
    // Wait for the stationery image (letterhead, prescription pad) before printing, or the first print comes out bare.
    let live = true;
    const imgs = [...document.querySelectorAll('#print img')];
    Promise.all(imgs.map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; })))).then(() => { if (live) window.print(); });
    return () => { live = false; window.removeEventListener('afterprint', done); };
  }, [ui.print]);
  return (
    <>
      {!kiosk && <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.querySelector('#main h1')?.focus(); }}>Skip to content</a>}
      <div className={'app' + (kiosk ? ' kiosk bare' : '')}>
        {kiosk ? <aside id="side" hidden /> : <Sidebar route={route} />}
        <main id="main"><ErrorBoundary route={route}>{kiosk ? <Kiosk qr={route === '/form'} /> : view}{ui.qr && <QrModal />}{ui.peek && !kiosk && <PeekHost />}{ui.book && <BookModal />}{ui.co && <CheckoutSheet />}</ErrorBoundary></main>
      </div>
      <div id="print">{ui.print}</div>
      <div className={'toast' + (ui.toast ? ' show' : '')} id="toast" role="status" aria-live="polite">{ui.toast}</div>
    </>
  );
}
