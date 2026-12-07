import { useState } from 'react';
import { useDb } from '../../core/store.js';
import { Head } from '../../shared/PatientBits.jsx';
import { Pills } from '../../shared/ui/controls.jsx';

const WHO = { reception: 'Reception', doctor: 'Doctor', patient: 'Patient' };
const when = (at) => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function Logs() {
  const db = useDb();
  const [q, setQ] = useState(''), [area, setArea] = useState('');
  const logs = db.logs || [];
  const areas = [...new Set(logs.map((l) => l.area))].sort();
  const s = q.trim().toLowerCase();
  const list = logs.filter((l) => (!area || l.area === area) && (!s || l.text.toLowerCase().includes(s))).reverse();
  return (
    <>
      <Head title="Logs" sub="What was done in the app, newest first. The latest 1,000 entries are kept." />
      <div className="bar"><input type="search" placeholder="Search, e.g. a patient’s name or “payment”" aria-label="Search the log" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {areas.length > 1 && <Pills options={[['', 'All', !area], ...areas.map((a) => [a, a, area === a])]} onToggle={(v) => setArea(v === area ? '' : v)} />}
      {list.length ? (
        <div className="list" style={{ overflow: 'auto' }}>
          <table className="tbl logs">
            <thead><tr><th>Time</th><th>Who</th><th>Area</th><th>What happened</th></tr></thead>
            <tbody>{list.map((l, i) => <tr key={l.at + i}><td className="sm when">{when(l.at)}</td><td className="sm">{WHO[l.role] || l.role}</td><td className="sm">{l.area}</td><td>{l.text}</td></tr>)}</tbody>
          </table>
        </div>
      ) : <p className="muted">{logs.length ? 'Nothing matches that search.' : 'Nothing logged yet. Payments, bookings, queue changes and lab steps appear here as they happen.'}</p>}
    </>
  );
}
