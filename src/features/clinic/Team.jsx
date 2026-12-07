import { useState } from 'react';
import { ROLES } from '../../core/constants.js';
import { sortBy, uid } from '../../core/format.js';
import { run, toast, useDb } from '../../core/store.js';
import { Head } from '../../shared/PatientBits.jsx';
import { SortHeader, Switch } from '../../shared/ui/controls.jsx';

export function TeamTable() {
  const db = useDb();
  const [sort, setSort] = useState({ k: 'role', dir: 1 });
  const [f, setF] = useState({ name: '', role: 'Junior doctor', phone: '' });
  const handled = (s) => db.visits.filter((v) => v.handled === s.name).length;
  const list = sortBy(db.staff, sort, { name: (s) => s.name.toLowerCase(), role: (s) => ROLES.indexOf(s.role), phone: (s) => s.phone || '', seen: handled, active: (s) => (s.active ? 0 : 1) });
  const edit = (id, patch, msg) => run((d) => { Object.assign(d.staff.find((x) => x.id === id), patch); return { ok: true, msg }; });
  const add = (e) => { e.preventDefault(); const name = f.name.trim(), ph = f.phone.replace(/\D/g, ''); if (!name) return toast('Enter a name'); if (db.staff.some((s) => s.name.toLowerCase() === name.toLowerCase())) return toast(`${name} is already in the team`); if (ph && !/^[6-9]\d{9}$/.test(ph)) return toast('Phone must be 10 digits, or leave it blank'); run((d) => { d.staff.push({ id: uid(), ...f, name, active: true }); return { ok: true, msg: `${name} added to the team as ${f.role}` }; }); setF({ name: '', role: 'Junior doctor', phone: '' }); };
  const H = (k, l, cls) => <th className={cls}><SortHeader sort={sort} setSort={setSort} k={k} label={l} /></th>;
  return (
    <>
      <div className="list" style={{ overflow: 'auto' }}>
        <table className="tbl">
          <thead><tr>{H('name', 'Name')}{H('role', 'Role')}{H('phone', 'Phone')}{H('seen', 'Patients handled', 'num')}{H('active', 'Active')}</tr></thead>
          <tbody>{list.map((s) => (
            <tr key={s.id}><td><input className="cellin" style={{ fontWeight: 700 }} aria-label={`Name of ${s.name}`} defaultValue={s.name} key={s.name} onBlur={(e) => { const n = e.target.value.trim(); if (!n || db.staff.some((x) => x.id !== s.id && x.name.toLowerCase() === n.toLowerCase())) { e.target.value = s.name; return; } if (n !== s.name) run((d) => { d.visits.forEach((v) => { if (v.handled === s.name) v.handled = n; }); d.staff.find((x) => x.id === s.id).name = n; return { ok: true, msg: `${s.name} renamed to ${n}` }; }); }} /></td>
              <td><select style={{ width: 'auto' }} aria-label={`Role of ${s.name}`} value={s.role} onChange={(e) => edit(s.id, { role: e.target.value }, `${s.name}’s role changed to ${e.target.value}`)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
              <td className="sm"><input className="cellin" type="tel" inputMode="numeric" placeholder="Add" aria-label={`Phone of ${s.name}`} defaultValue={s.phone} key={s.phone} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (s.phone || '')) edit(s.id, { phone: v }, v ? `Phone saved for ${s.name}` : `Phone removed for ${s.name}`); }} /></td><td className="num">{handled(s)}</td>
              <td><Switch on={s.active} label={`${s.name} is active`} onChange={(v) => { if (!v && s.role === 'Doctor' && !db.staff.some((x) => x.id !== s.id && x.active && x.role === 'Doctor') && !window.confirm(`${s.name} is the only doctor. Mark as inactive anyway?`)) return; edit(s.id, { active: v }, s.name + (v ? ' is active' : ' is inactive')); }} /></td></tr>
          ))}</tbody>
        </table>
      </div>
      <form className="bar" style={{ marginTop: 14 }} onSubmit={add}>
        <input placeholder="Name, e.g. Dr. Keerthana" aria-label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <select style={{ width: 'auto' }} aria-label="Role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
        <input placeholder="Phone, 10 digits (optional)" aria-label="Phone" type="tel" inputMode="numeric" style={{ flex: '0 0 170px', minWidth: 0 }} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
        <button className="btn primary">Add to team</button>
      </form>
      <p className="sm muted">Doctors and junior doctors appear under “Handled by” at checkout. Switch Active off when someone leaves; their past records stay.</p>
    </>
  );
}

export default function Team() {
  return <><Head title="Team" sub="Who works at the clinic. Front of house keeps this up to date." /><TeamTable /></>;
}
