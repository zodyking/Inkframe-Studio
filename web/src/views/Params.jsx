import { useState } from 'react';
import { Plus, SlidersHorizontal, Settings2, Trash2, Check, X } from 'lucide-react';
import { PARAM_KINDS, PARAM_SCOPES, paramsFor, paramValue, withOptions, normalizeParam, paramList } from '@shared/params.js';
import { isRankParam } from '@shared/uniforms.js';
import { useStudio } from '../lib/store.jsx';
import { Modal, Picker, useMenu } from '../ui/kit.jsx';
import { Tags } from '../ui/fields.jsx';

export function scopeLabel(p, ents) {
  const d = p.data || {};
  if (d.scope === 'faction') return ents[d.target]?.name || 'Affiliation';
  if (d.scope === 'character') return 'This character';
  return 'All characters';
}

export function ParamsTab({ e }) {
  const { ents, setField, update } = useStudio();
  const [edit, setEdit] = useState(null);
  const list = paramsFor(e, ents);
  const vals = e.data.params || {};
  const set = (p, v) => setField(e.id, 'params', { ...vals, [p.id]: v });
  const addOpt = (p, o) => update(p.id, (cur) => ({ ...cur, data: withOptions(cur, o) }));
  const others = paramList(ents).filter((p) => !list.includes(p));
  return (
    <div className="sec">
      <div className="sec-h"><h3>Parameters</h3><span className="sp" /><button className="btn sm" onClick={() => setEdit('new')}><Plus size={14} />New parameter</button></div>
      {list.length > 0 && (
        <div className="grid2">{list.map((p) => (
          <div key={p.id} className="param">
            <div className="param-h"><label className="f">{p.name}</label><span className="mute small">{scopeLabel(p, ents)}</span><span className="sp" />
              <button className="btn ghost sm icon" title="Edit parameter" onClick={() => setEdit(p)}><Settings2 size={13} /></button></div>
            <ParamInput p={p} value={paramValue(p, vals[p.id])} onChange={(v) => set(p, v)} onAdd={(o) => addOpt(p, o)} />
          </div>
        ))}</div>
      )}
      {others.length > 0 && <div className="small mute" style={{ marginTop: 14 }}>Also in this series: {others.map((p) => <a key={p.id} className="wl" onClick={() => setEdit(p)} style={{ marginRight: 10 }}>{p.name} <span className="mute">({scopeLabel(p, ents)})</span></a>)}</div>}
      {edit && <ParamModal param={edit === 'new' ? null : edit} ch={e} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function ParamInput({ p, value, onChange, onAdd }) {
  const m = useMenu();
  const kind = p.data.kind;
  if (kind === 'text') return <input className="inp" value={value} onChange={(ev) => onChange(ev.target.value)} placeholder="—" />;
  if (kind === 'number') return <input className="inp" type="number" value={value} onChange={(ev) => onChange(ev.target.value === '' ? '' : +ev.target.value)} placeholder="—" />;
  const many = kind === 'many';
  const sel = many ? value : value ? [value] : [];
  const items = (p.data.options || []).map((o) => ({ id: o, label: o }));
  const toggle = (o) => onChange(many ? (sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]) : o);
  return (
    <div className="tags" style={{ cursor: 'pointer' }} onClick={(ev) => ev.target === ev.currentTarget && m.open(ev)}>
      {sel.map((o) => <span key={o} className="chip vi">{o}<button onClick={(ev) => { ev.stopPropagation(); onChange(many ? sel.filter((x) => x !== o) : ''); }}><X size={12} /></button></span>)}
      {(many || !sel.length) && <button className="btn ghost sm" onClick={m.open}><Plus size={14} />{sel.length ? '' : 'Choose'}</button>}
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={items} selected={sel} multi={many} placeholder="Find or add…"
        onPick={(i) => toggle(i.id)} onCreate={(o) => { onAdd(o); onChange(many ? [...sel, o] : o); }} />}
    </div>
  );
}

function ParamModal({ param, ch, onClose }) {
  const { ents, byType, create, update, remove } = useStudio();
  const aff = (ch.data.affiliation || []).filter((id) => ents[id]);
  const [name, setName] = useState(param?.name || '');
  const [d, setD] = useState(() => normalizeParam(param?.data || { kind: 'one', scope: 'series' }));
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const setScope = (scope) => setD((x) => ({ ...x, scope, target: scope === 'character' ? (x.scope === 'character' && x.target ? x.target : ch.id) : scope === 'faction' ? (x.scope === 'faction' && x.target ? x.target : aff[0] || byType.faction?.[0]?.id || '') : '' }));
  const factions = [...(byType.faction || [])].sort((a, b) => aff.includes(b.id) - aff.includes(a.id) || a.name.localeCompare(b.name));
  const ok = name.trim() && (d.scope !== 'faction' || d.target);
  const save = async () => {
    const data = normalizeParam(d);
    if (param) update(param.id, (cur) => ({ ...cur, name: name.trim(), data }));
    else await create('param', name.trim(), data);
    onClose();
  };
  return (
    <Modal title={param ? 'Edit parameter' : 'New parameter'} icon={<SlidersHorizontal size={18} />} onClose={onClose}
      footer={<>{param && <button className="btn ghost danger" onClick={async () => { if (await remove(param.id)) onClose(); }}><Trash2 size={14} />Delete</button>}<span className="sp" />
        <button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!ok} onClick={save}><Check size={15} />Save</button></>}>
      <div className="stack">
        <div><label className="f">Name</label><input className="inp" autoFocus value={name} onChange={(ev) => setName(ev.target.value)} placeholder="e.g. Chakra nature" onKeyDown={(ev) => ev.key === 'Enter' && ok && save()} /></div>
        <div><label className="f">Type</label><div className="seg">{PARAM_KINDS.map(([k, l]) => <button key={k} className={d.kind === k ? 'on' : ''} onClick={() => set('kind', k)}>{l}</button>)}</div></div>
        {(d.kind === 'one' || d.kind === 'many') && <div><label className="f">Options</label><Tags value={d.options} onChange={(v) => set('options', v)} placeholder="Type an option, press Enter" /></div>}
        <div><label className="f">Applies to</label>
          <div className="row" style={{ gap: 8 }}>
            <select className="sel" value={d.scope} onChange={(ev) => setScope(ev.target.value)}>{PARAM_SCOPES.map(([k, l]) => <option key={k} value={k}>{k === 'character' ? `Only ${ch.name}` : l}</option>)}</select>
            {d.scope === 'faction' && <select className="sel" value={d.target} onChange={(ev) => set('target', ev.target.value)}>
              {!factions.length && <option value="">No affiliations yet</option>}
              {factions.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>}
          </div></div>
        <div><label className="f">Infobox group</label><input className="inp" value={d.group} onChange={(ev) => set('group', ev.target.value)} placeholder="e.g. Nature type" /></div>
        <label className="row small" style={{ gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={d.visual} onChange={(ev) => set('visual', ev.target.checked)} />Use in art prompts</label>
        {(d.kind === 'one' || d.kind === 'many') && <label className="row small" style={{ gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={isRankParam({ type: 'param', name, data: d })} onChange={(ev) => set('rank', ev.target.checked)} />Use as ranks for uniforms</label>}
      </div>
    </Modal>
  );
}
