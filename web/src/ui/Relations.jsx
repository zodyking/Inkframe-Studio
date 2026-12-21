import { useState } from 'react';
import { Plus, X, Lock, ChevronDown } from 'lucide-react';
import { isId } from '@shared/schema.js';
import { relationChoices, theirSide, articleFor, roleOf, genderIn, suggestRelations, groupOf, GROUP_ORDER } from '@shared/relations.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { Picker, useMenu } from './kit.jsx';
import { FieldInput, viewFor } from './fields.jsx';
import { portraitOf } from '../views/Record.jsx';

const uid = () => Math.random().toString(36).slice(2, 12);
// Entries whose character was deleted stay saved (the delete can be undone) but are not shown.
export const relationsOf = (e, ents) => (e.data.relations || []).filter((r) => !isId(r.target) || ents[r.target]);

function Face({ e, name }) {
  const pic = e && portraitOf(e);
  return <span className="rel-face">{pic ? <img src={assetUrl(pic)} alt="" /> : (name || '?')[0]}</span>;
}

export function CharacterPick({ value, exclude = [], onChange }) {
  const { byType, ents, create } = useStudio();
  const m = useMenu();
  const items = (byType.character || []).filter((c) => !exclude.includes(c.id)).map((c) => ({ id: c.id, label: c.name, hint: c.data.role, icon: <Face e={c} name={c.name} /> }));
  return <>
    <button type="button" className={'rel-pick' + (value ? '' : ' none')} onClick={m.open}>{ents[value]?.name || value || 'Character'}<ChevronDown size={13} /></button>
    {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={items} selected={[value]} limit={200} onPick={(i) => onChange(i.id)} onCreate={async (n) => onChange((await create('character', n.trim())).id)} />}
  </>;
}

// What this character is to the other. Searching the other side's word works too: "father" finds "Daughter".
export function RelationPick({ value, gender, otherGender, onChange }) {
  const m = useMenu();
  const items = relationChoices(gender, otherGender).map((c) => ({ id: c.word, label: c.word, group: c.group || 'Other', search: c.search, hint: c.back === c.word ? '' : `↔ ${c.back}` }));
  return <>
    <button type="button" className={'rel-pick' + (value ? '' : ' none')} onClick={m.open}>{value ? value.toLowerCase() : 'relationship'}<ChevronDown size={13} /></button>
    {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={items} selected={[value]} width={330} limit={500} placeholder="Search or type your own…" onPick={(i) => onChange(i.id)} onCreate={onChange} />}
  </>;
}

export function RelationsField({ value, onChange, entity }) {
  const { ents, update, toast, nav } = useStudio();
  const [more, setMore] = useState(null);
  const name = entity.name || 'This character', gender = entity.data.gender;
  const list = relationsOf({ data: { relations: value } }, ents);
  const set = (id, patch) => onChange(value.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const choose = (r, is) => {
    set(r.id, { is, they: undefined });
    // "Daughter" settles a gender that was never filled in.
    const g = !gender && genderIn(is);
    if (g) { update(entity.id, (cur) => ({ ...cur, data: { ...cur.data, gender: g } })); toast(`Gender set to ${g}`); }
  };
  const tips = suggestRelations({ ...entity, data: { ...entity.data, relations: value } }, (id) => ents[id]);
  return (
    <div className="rels">
      {list.map((r) => {
        const other = ents[r.target], theirs = theirSide(r, other?.data.gender), own = r.is && !roleOf(r.is), oname = other?.name || r.target;
        // Written from the other side in words that have no reverse yet.
        const flipped = !r.is && r.they;
        return (
          <div className="rel" key={r.id}>
            <Face e={other} name={oname} />
            <div className="rel-b">
              <div className="rel-say">
                <b>{name}</b> is {r.is ? articleFor(r.is) : 'the'} <RelationPick value={r.is} gender={gender} otherGender={other?.data.gender} onChange={(is) => choose(r, is)} /> of <CharacterPick value={r.target} exclude={[entity.id]} onChange={(target) => set(r.id, { target })} />
              </div>
              {other && (own || flipped ? (
                <div className="rel-back">{oname} is {name}'s {flipped ? r.they.toLowerCase() : <input className="inp bare" placeholder="…" aria-label="Other side" value={r.they || ''} onChange={(ev) => set(r.id, { they: ev.target.value })} />}</div>
              ) : theirs && <div className="rel-back"><a className="wl" onClick={() => nav(viewFor('character'), other.id)}>{oname}</a> is {name}'s {theirs.toLowerCase()}</div>)}
              <input className="inp" placeholder="Detail" value={r.detail || ''} onChange={(ev) => set(r.id, { detail: ev.target.value })} />
              {(more === r.id || r.unlock?.manga || r.unlock?.anime) && <div className="rel-unlock"><label className="f">Revealed at</label><FieldInput f={{ k: 'unlock', t: 'unlock' }} value={r.unlock} onChange={(unlock) => set(r.id, { unlock })} /></div>}
            </div>
            <button className="btn ghost sm icon" title="Revealed at" aria-label="Revealed at" onClick={() => setMore(more === r.id ? null : r.id)}><Lock size={14} /></button>
            <button className="btn ghost sm icon danger" title="Remove" aria-label="Remove" onClick={() => onChange(value.filter((x) => x.id !== r.id))}><X size={15} /></button>
          </div>
        );
      })}
      <div className="row wrap">
        <button className="btn sm" onClick={() => onChange([...value, { id: uid(), target: '', is: '' }])}><Plus size={14} />Add relationship</button>
        {tips.map((t) => <button key={t.target} className="chip click" onClick={() => onChange([...value, { id: uid(), ...t }])}><Plus size={12} />{t.is} of {ents[t.target].name}</button>)}
      </div>
    </div>
  );
}

// Relationships by kind, in the picker's order: [[group, entries]].
export const relationGroups = (list) => GROUP_ORDER.map((g) => [g, list.filter((r) => groupOf(r.is || r.they) === g)]).filter(([, l]) => l.length);

export const relationLabel = (r) => (r.is ? `${r.is} of` : r.they ? `${r.they}:` : '');

export function WikiRelations({ items, chip }) {
  const { ents, nav } = useStudio();
  const groups = relationGroups(items);
  return groups.map(([g, list]) => (
    <div key={g || 'other'}>
      {groups.length > 1 && <h3>{g || 'Other'}</h3>}
      <div className="wrels">{list.map((r) => {
        const o = ents[r.target], note = chip(r.unlock);
        return <div key={r.id} className="wrel"><Face e={o} name={o?.name || r.target} /><div>
          <span className="dim">{relationLabel(r)}</span> {o ? <a className="wl" onClick={() => nav(viewFor('character'), o.id)}>{o.name}</a> : <b>{r.target}</b>}{note && <span className="chip vi">{note}</span>}
          {r.detail && <p>{r.detail}</p>}</div></div>;
      })}</div>
    </div>
  ));
}
