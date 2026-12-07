import { useState } from 'react';
import { addDays, dmy, fmtS, inr, sortBy, sum, today } from '../../core/format.js';
import { run, setUi, useDb, useUi } from '../../core/store.js';
import { Head } from '../../shared/PatientBits.jsx';
import { SortHeader } from '../../shared/ui/controls.jsx';
import { printCase } from './RecordPrint.jsx';
import { RegisterPrint } from './RegisterPrint.jsx';
import { registerRange, registerTable, setRemark, toCsv } from './register.js';

const logExport = (how, rows, f) => run(() => ({ ok: true, msg: `Patient register exported as ${how}: ${rows.length} visits, ${dmy(f.from)}${f.to !== f.from ? ' to ' + dmy(f.to) : ''}` }));
const fileName = (f) => `Pari-register-${f.from}${f.to !== f.from ? '-to-' + f.to : ''}`;
function downloadCsv(rows, f) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + toCsv(registerTable(rows))], { type: 'text/csv;charset=utf-8' })); // BOM: Excel reads ₹ and Tamil names right
  a.download = fileName(f) + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  logExport('CSV', rows, f);
}
async function downloadXlsx(rows, f) {
  const XLSX = await import('xlsx'), ws = XLSX.utils.aoa_to_sheet(registerTable(rows)), wb = XLSX.utils.book_new();
  ws['!cols'] = [10, 7, 24, 5, 4, 8, 34, 11, 6, 6, 8, 24, 9, 9, 16, 12].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, ws, 'Patient register');
  XLSX.writeFile(wb, fileName(f) + '.xlsx');
  logExport('Excel', rows, f);
}

const SORT = { date: (r) => r.date + (r.inT || r.appt || '99'), reg: (r) => r.reg, name: (r) => r.name.toLowerCase(), age: (r) => +r.age || 0, sex: (r) => r.sex, cat: (r) => r.cat, proc: (r) => r.proc.toLowerCase(), appt: (r) => r.appt || '99', in: (r) => r.inT || '99', out: (r) => r.outT || '99', dur: (r) => r.dur ?? 9999, remarks: (r) => r.remarks.toLowerCase(), pay: (r) => r.pay, bal: (r) => r.bal, doc: (r) => r.doc, mobile: (r) => r.mobile };
const COLS = [['date', 'Date'], ['reg', 'ID No.'], ['name', 'Patient name'], ['age', 'Age', 'num'], ['sex', 'Sex'], ['cat', 'Category'], ['proc', 'Treatment procedure'], ['appt', 'Appointment'], ['in', 'In'], ['out', 'Out'], ['dur', 'Duration', 'num'], ['remarks', 'Remarks'], ['pay', 'Payment', 'num'], ['bal', 'Balance', 'num'], ['doc', 'Consulted by'], ['mobile', 'Mobile no.']];

// One report of every visit, filled in automatically from the front desk and the doctor.
export default function PatientRegister() {
  const db = useDb(), f = { from: today(), to: today(), cat: 'all', pay: 'all', q: '', ...useUi().treg };
  const set = (patch) => setUi({ treg: { ...f, ...patch } });
  const [sort, setSort] = useState({ k: 'date', dir: -1 });
  const s = f.q.trim().toLowerCase();
  const rows = sortBy(registerRange(db, f.from, f.to).filter((r) =>
    (!s || r.name.toLowerCase().includes(s) || String(r.reg).includes(s) || r.mobile.includes(s) || r.proc.toLowerCase().includes(s) || r.doc.toLowerCase().includes(s)) &&
    (f.cat === 'all' || r.cat === f.cat) && (f.pay === 'all' || (f.pay === 'owes' ? r.owes > 0 : r.owes <= 0))), sort, SORT);
  const t = today(), wk = addDays(t, -((new Date().getDay() + 6) % 7));
  const RANGES = [['Today', t, t], ['Yesterday', addDays(t, -1), addDays(t, -1)], ['This week', wk, t], ['This month', t.slice(0, 8) + '01', t]];
  return (
    <>
      <Head title="Patient register" sub="Every visit, filled in automatically from the front desk and the doctor.">
        <button type="button" className="btn ghost" disabled={!rows.length} onClick={() => downloadCsv(rows, f)}>Download CSV</button>
        <button type="button" className="btn ghost" disabled={!rows.length} onClick={() => downloadXlsx(rows, f)}>Download Excel</button>
        <button type="button" className="btn ghost" onClick={() => { setUi({ print: <RegisterPrint rows={rows} from={f.from} to={f.to} /> }); logExport('PDF (print)', rows, f); }}>Print or save PDF</button>
      </Head>
      <div className="filters">
        <label>From<input type="date" value={f.from} onChange={(e) => set({ from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to })} /></label>
        <label>To<input type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <div className="quickr" role="group" aria-label="Quick date ranges">{RANGES.map(([l, a, b]) => <button type="button" key={l} className={'chip' + (f.from === a && f.to === b ? ' on' : '')} aria-pressed={f.from === a && f.to === b} onClick={() => set({ from: a, to: b })}>{l}</button>)}</div>
        <label>Category<select value={f.cat} onChange={(e) => set({ cat: e.target.value })}><option value="all">All</option><option value="g">General</option><option value="o">Orthodontics</option></select></label>
        <label>Payment<select value={f.pay} onChange={(e) => set({ pay: e.target.value })}><option value="all">All</option><option value="owes">Owes money</option><option value="paid">Fully paid</option></select></label>
        <label className="grow">Search<input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Name, Reg. No., mobile, treatment or doctor" /></label>
      </div>
      <div className="summary" data-testid="treg-summary">
        <span><b>{rows.length}</b> visits</span><span><b>{new Set(rows.map((r) => r.pid)).size}</b> patients</span><span>Collected <b>{inr(sum(rows, (r) => r.pay))}</b></span>
        {f.pay === 'owes' && <span>Owed <b style={{ color: 'var(--bad)' }}>{inr(sum([...new Map(rows.map((r) => [r.pid, r.owes])).values()], (x) => x))}</b></span>}
      </div>
      <div className="list" style={{ overflow: 'auto' }} tabIndex={0} role="region" aria-label="Patient register table">
        <table className="tbl reg">
          <thead><tr>{COLS.map(([k, l, cls]) => <th key={k} className={cls}><SortHeader sort={sort} setSort={setSort} k={k} label={l} /></th>)}</tr></thead>
          <tbody>
            {rows.slice(0, 300).map((r) => (
              <tr key={r.key}>
                <td className="sm">{fmtS(r.date)}</td><td>{r.reg}</td><td><a href={'#/patients/' + r.pid}><b>{r.name}</b></a> <button type="button" className="btn sm ghost" aria-label={`Case sheet for ${r.name}`} onClick={() => printCase(db, db.patients.find((p) => p.id === r.pid))}>Case sheet</button></td><td className="num">{r.age}</td><td>{r.sex}</td><td className="sm">{r.cat === 'o' ? 'Ortho' : 'General'}</td>
                <td className={r.planned ? 'planned' : ''}>{r.proc}{r.planned && <span className="sm muted"> (planned)</span>}</td>
                <td>{r.walkin ? <span className="sm muted">Walk-in</span> : r.appt}</td><td>{r.inT || '–'}</td>
                <td>{r.outT || (r.st === 'in' ? <span className="sm" style={{ color: 'var(--warn)' }}>in chair</span> : '–')}</td><td className="num">{r.dur != null ? r.dur + ' min' : '–'}</td>
                <td>{r.remRef ? <input className="cellin" defaultValue={r.remarks} key={r.remarks} placeholder="Add" aria-label={`Remarks for ${r.name}`} onBlur={(e) => { if (e.target.value !== r.remarks) run((d) => setRemark(d, r.remRef, e.target.value)); }} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} /> : <span className="sm muted">–</span>}</td>
                <td className="num">{r.pay ? inr(r.pay) : '–'}</td><td className="num" style={r.bal > 0 ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>{inr(r.bal)}</td><td className="sm">{r.doc || '–'}</td><td className="sm">{r.mobile}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan="16" className="muted">No visits for these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length > 300 && <p className="sm muted">Showing the first 300 of {rows.length}. Narrow the dates or print to see all.</p>}
    </>
  );
}
