import { Fragment, useState } from 'react';
import { Plus, Link2, ArrowUpRight, X } from 'lucide-react';
import { TYPES, isId } from '@shared/schema.js';
import { isGear } from '@shared/audit.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { Picker, useMenu, AutoText } from '../ui/kit.jsx';
import { Images } from '../ui/fields.jsx';
import { TypeIcon } from '../ui/icons.jsx';

const KINDS = TYPES.item.sections[0].fields.find((f) => f.k === 'kind').opts;
const GALLERY = TYPES.item.sections.flatMap((s) => s.fields).find((f) => f.k === 'images');

// A character's weapons and tools: linked items plus any item that names them as owner.
export function gearOf(e, ents) {
  const ids = (e.data.gear || []).filter((x) => isId(x) && ents[x]);
  for (const x of Object.values(ents)) if (x.type === 'item' && x.data.owner === e.id && !ids.includes(x.id)) ids.push(x.id);
  return ids.map((id) => ents[id]);
}

export const picOf = (it) => it.data.images?.find((x) => x.asset)?.asset;

// Split by kind: a letter or a lunchbox is a belonging, not a weapon.
export const sorted = (list) => [{ label: 'Tools and Weapons', list: list.filter(isGear) }, { label: 'Belongings', list: list.filter((x) => !isGear(x)) }].filter((x) => x.list.length);

export function GearTab({ e }) {
  const { ents, byType, create, setField, update, nav } = useStudio();
  const list = gearOf(e, ents);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('Weapon');
  const m = useMenu();
  const ids = (e.data.gear || []).filter(isId);
  const link = (id) => setField(e.id, 'gear', [...new Set([...ids, id])]);
  const add = async (n = name) => {
    if (!n.trim()) return;
    const it = await create('item', n.trim(), { kind, owner: e.id });
    link(it.id); setName('');
  };
  const drop = (it) => {
    setField(e.id, 'gear', ids.filter((x) => x !== it.id));
    if (it.data.owner === e.id) update(it.id, (cur) => ({ ...cur, data: { ...cur.data, owner: '' } }));
  };
  const others = (byType.item || []).filter((x) => !list.includes(x)).map((x) => ({ id: x.id, label: x.name, hint: x.data.kind || '' }));
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="gear-add">
        <select className="sel" value={kind} onChange={(ev) => setKind(ev.target.value)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
        <input className="inp" value={name} onChange={(ev) => setName(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && add()} placeholder={`New ${kind.toLowerCase()}`} />
        <button className="btn pri" disabled={!name.trim()} onClick={() => add()}><Plus size={15} />Add</button>
        {others.length > 0 && <button className="btn" onClick={m.open}><Link2 size={14} />Link existing</button>}
        {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={others} onPick={(i) => { link(i.id); m.close(); }} />}
      </div>
      {sorted(list).map((s) => <Fragment key={s.label}>{s.label === 'Belongings' && <h3 className="h2">Belongings</h3>}{s.list.map((it) => (
        <div key={it.id} className="gear-card">
          <div className="gear-h">
            <TypeIcon type="item" size={15} className="mute" />
            <input className="inp bare gear-name" value={it.name} onChange={(ev) => update(it.id, { name: ev.target.value })} aria-label="Name" />
            <select className="sel" value={it.data.kind || ''} onChange={(ev) => setField(it.id, 'kind', ev.target.value)}><option value="">—</option>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
            <button className="btn sm" onClick={() => nav('codex', it.id)}><ArrowUpRight size={14} />Open page</button>
            <button className="btn sm icon ghost" title="Remove from character" onClick={() => drop(it)}><X size={14} /></button>
          </div>
          <AutoText value={it.data.summary || ''} onChange={(v) => setField(it.id, 'summary', v)} placeholder="Summary" />
          <Images f={GALLERY} value={it.data.images || []} onChange={(v) => setField(it.id, 'images', v)} entity={it} />
        </div>
      ))}</Fragment>)}
    </div>
  );
}

// Wiki section on the character page, like a fandom wiki's Tools list.
export function GearWiki({ e }) {
  const { ents, nav } = useStudio();
  const list = gearOf(e, ents);
  return sorted(list).map((s) => (
    <section key={s.label} className="wsec"><h2>{s.label}</h2>
      <div className="gear-wiki">{s.list.map((it) => {
        const pic = picOf(it), abil = (it.data.abilities || []).map((a) => a.name).filter(Boolean);
        return (
          <a key={it.id} className="gear-w" onClick={() => nav('codex', it.id)}>
            <div className="gw-pic checker">{pic ? <img src={assetUrl(pic)} alt="" /> : <TypeIcon type="item" size={26} className="mute" />}</div>
            <div className="gw-t"><b>{it.name}</b><small>{it.data.kind || 'Item'}</small>
              {it.data.summary && <p>{it.data.summary}</p>}
              {abil.length > 0 && <p className="gw-ab">{abil.join(' · ')}</p>}</div>
          </a>
        );
      })}</div>
    </section>
  ));
}

// On an item's page: who carries it.
export const wieldersOf = (id, ents) => Object.values(ents).filter((c) => c.type === 'character' && ((c.data.gear || []).includes(id) || ents[id]?.data.owner === c.id));
export function Wielders({ id }) {
  const { nav, ents } = useStudio(), people = wieldersOf(id, ents);
  return people.length > 0 && <section className="wsec"><h2>Wielders</h2><ul className="bul">{people.map((c) => <li key={c.id}><a className="wl" onClick={() => nav('characters', c.id)}>{c.name}</a>{c.data.epithet ? <span className="dim"> · {c.data.epithet}</span> : null}</li>)}</ul></section>;
}
