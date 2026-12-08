import { useEffect } from 'react';
import { getTheme, go, setTheme, setUi, useDb, useUi } from '../core/store.js';
import Icon from './icons.jsx';
import { navCounts } from './navCounts.js';

const LABELS = { '/front-desk': 'Front desk', '/calendar': 'Appointments calendar', '/doctor': 'Today', '/overview': 'Overview', '/patients/treatment': 'Patient register', '/patients/info': 'Patient information', '/inventory': 'Inventory', '/lab': 'Lab work', '/reports': 'Reports', '/team': 'Team', '/clinic': 'Clinic', '/logs': 'Logs' };
const NAV = {
  reception: ['/front-desk', '/calendar', '#Patients', '/patients/treatment', '/patients/info', '/lab', '/inventory', '/reports', '/team', '/logs'],
  doctor: ['/doctor', '/front-desk', '/calendar', '/overview', '#Patients', '/patients/treatment', '/patients/info', '/lab', '/reports', '/inventory', '/logs', '/clinic'],
};
export const HOME = { reception: '/front-desk', doctor: '/doctor' };

export function Sidebar({ route }) {
  const db = useDb(), ui = useUi(), counts = navCounts(db);
  const inPatients = route.startsWith('/patients'), open = ui.pOpen || inPatients;
  // on a phone the menu is a sideways strip: keep the current page in view
  useEffect(() => { const on = document.querySelector('#nav a.on'); if (on && window.innerWidth < 900) on.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [route]);
  const active = (k) => route === k || route.startsWith(k + '/') || (k === '/front-desk' && route.startsWith('/register')) || (k === '/patients/info' && route === '/patients') || (k === '/patients/treatment' && inPatients && route !== '/patients' && route !== '/patients/info');
  return (
    <aside id="side">
      <div className="brand"><span className="logo"><Icon name="tooth" /></span><div><b>{db.clinic.name}</b><span className="demo">Demo</span></div></div>
      <nav id="nav" aria-label="Main">
        {NAV[ui.role].filter((k) => !k.startsWith('/patients') || open).map((k) => k === '#Patients'
          ? <button key={k} type="button" className="navgrp tog" aria-expanded={open} onClick={() => { if (open && inPatients) go(HOME[ui.role]); setUi({ pOpen: !open }); }}><Icon name="patients" /><span>Patients</span><i>{open ? '▾' : '▸'}</i></button>
          : <a key={k} href={'#' + k} className={(k.startsWith('/patients') ? 'sub ' : '') + (active(k) ? 'on' : '')} aria-current={active(k) ? 'page' : undefined}><Icon name={k.split('/').pop()} />{LABELS[k]}{counts[k] ? <span className="count">{counts[k]}</span> : null}</a>)}
      </nav>
      <div className="who">
        <div className="lbl">Using the system as</div>
        <div className="role-sw" role="group" aria-label="Role">
          {[['reception', 'Reception'], ['doctor', 'Doctor']].map(([r, l]) => <button key={r} type="button" className={ui.role === r ? 'on' : ''} aria-pressed={ui.role === r} onClick={() => { setUi({ role: r, co: null, book: null }); go(HOME[r]); }}>{l}</button>)}
        </div>
        <div className="themesw" role="group" aria-label="Colour theme">
          {[['linen', 'Linen'], ['pari', 'Pari blue']].map(([t, l]) => <button key={t} type="button" className={getTheme() === t ? 'on' : ''} aria-pressed={getTheme() === t} onClick={() => setTheme(t)}>{l}</button>)}
        </div>
        <p className="sm muted" style={{ margin: '10px 0 0' }}>{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
      </div>
    </aside>
  );
}
