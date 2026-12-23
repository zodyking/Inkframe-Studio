import { useState } from 'react';
import { Plus, X, Lock, ChevronDown, ListPlus, Trash2, Undo2 } from 'lucide-react';
import { isId } from '@shared/schema.js';
import { relationChoices, theirSide, articleFor, roleOf, genderIn, groupOf, GROUP_ORDER, ownTypes, ownType, onList } from '@shared/relations.js';
import { autoGroups, autoRelations } from '@shared/bonds.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { Modal, Picker, useMenu } from './kit.jsx';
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
// A word typed here joins the series' own types, which the AI may use from then on. onChange(word, the other side's own word).
export function RelationPick({ value, gender, otherGender, onChange, empty = 'relationship' }) {
  const m = useMenu();
  const { types, add } = useTypes();
  const items = relationChoices(gender, otherGender, types).map((c) => ({ id: c.word, label: c.word, group: c.group || 'Other', search: c.search, hint: c.back === c.word ? '' : `↔ ${c.back}` }));
  return <>
    <button type="button" className={'rel-pick' + (value ? '' : ' none')} onClick={m.open}>{value ? value.toLowerCase() : empty}<ChevronDown size={13} /></button>
    {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={items} selected={[value]} width={330} limit={500} placeholder="Search or type your own…" onPick={(i) => onChange(i.id, ownType(i.id, types)?.they)} onCreate={(w) => { add(w); onChange(w, w); }} />}
  </>;
}

// The user's own relationship types, kept with the series.
export function useTypes() {
  const { series, saveSeries } = useStudio();
  const types = ownTypes(series), raw = series?.data?.relationTypes || [];
  const save = (relationTypes) => saveSeries({ data: { relationTypes } });
  return { types, raw, save, add: (is, they = '') => { if (is.trim() && !onList(is, types)) save([...raw, { id: uid(), is: is.trim(), they: they.trim() }]); } };
}

// Own types, and words in use that never joined the list.
function TypesModal({ onClose }) {
  const { byType, update } = useStudio();
  const { types, raw, save, add } = useTypes();
  const [is, setIs] = useState(''), [they, setThey] = useState('');
  const people = byType.character || [];
  const stray = new Map();
  for (const c of people) for (const r of c.data.relations || []) if (r.is && !onList(r.is, types)) stray.set(r.is, [...(stray.get(r.is) || []), { c, r }]);
  const swap = (word, next, other) => {
    // The other side of each pair follows by itself.
    const done = new Set();
    for (const { c, r } of stray.get(word)) {
      const key = [c.id, r.target].sort().join();
      if (done.has(key)) continue;
      done.add(key);
      update(c.id, (cur) => ({ ...cur, data: { ...cur.data, relations: cur.data.relations.map((x) => (x.id === r.id ? { ...x, is: next, they: other, detail: x.detail || word } : x)) } }));
    }
  };
  const put = () => { add(is, they); setIs(''); setThey(''); };
  return (
    <Modal title="Relationship types" onClose={onClose}>
      <div className="col">
        {raw.map((t) => <div key={t.id} className="rel-type">
          <input className="inp" aria-label="Type" value={t.is} onChange={(ev) => save(raw.map((x) => (x.id === t.id ? { ...x, is: ev.target.value } : x)))} />
          <span className="mute">↔</span>
          <input className="inp" aria-label="Other side" placeholder={t.is} value={t.they || ''} onChange={(ev) => save(raw.map((x) => (x.id === t.id ? { ...x, they: ev.target.value } : x)))} />
          <button className="btn ghost sm icon danger" title="Remove" aria-label="Remove" onClick={() => save(raw.filter((x) => x.id !== t.id))}><Trash2 size={14} /></button>
        </div>)}
        <div className="rel-type">
          <input className="inp" aria-label="New type" placeholder="New type" value={is} onChange={(ev) => setIs(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && put()} />
          <span className="mute">↔</span>
          <input className="inp" aria-label="New type, other side" placeholder="Other side" value={they} onChange={(ev) => setThey(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && put()} />
          <button className="btn sm icon" title="Add" aria-label="Add" disabled={!is.trim() || onList(is, types)} onClick={put}><Plus size={14} /></button>
        </div>
        {stray.size > 0 && <><h3>Not on the list</h3>{[...stray].map(([word, uses]) => <div key={word} className="rel-stray">
          <b>{word}</b><span className="mute small">{uses.map((u) => u.c.name).slice(0, 3).join(', ')}{uses.length > 3 ? ` +${uses.length - 3}` : ''}</span><span className="sp" />
          <button className="btn sm" onClick={() => add(word, uses[0].r.they && uses[0].r.they !== word ? uses[0].r.they : '')}><ListPlus size={14} />Add to list</button>
          <RelationPick value="" gender="" empty="Change to" onChange={(next, other) => swap(word, next, other)} />
        </div>)}</>}
      </div>
    </Modal>
  );
}

// What the app works out by itself. Picking a name makes that one a written relationship.
function AutoRelations({ entity, onTake }) {
  const { ents, setField, nav } = useStudio();
  const [wide, setWide] = useState({});
  const all = autoRelations(ents[entity.id], ents, undefined, { all: true });
  const off = entity.data.autoOff || [], shown = all.filter((r) => !r.off);
  const back = () => { for (const r of all.filter((x) => x.off)) if (ents[r.target].data.autoOff?.includes(entity.id)) setField(r.target, 'autoOff', ents[r.target].data.autoOff.filter((x) => x !== entity.id)); setField(entity.id, 'autoOff', []); };
  if (!all.length) return null;
  return (
    <div className="rel-auto">
      <div className="row"><h3>Automatic</h3><span className="sp" />{all.length > shown.length && <button className="btn ghost sm" onClick={back}><Undo2 size={13} />Show {all.length - shown.length} hidden</button>}</div>
      {autoGroups(shown).map((x) => { const cap = wide[x.key] ? Infinity : 12; return (
        <div key={x.key} className="rel-auto-g">
          <div className="rel-auto-t"><b>{x.is} of</b>{x.why && <span className="mute small">{x.why}</span>}</div>
          <div className="row wrap">
            {x.list.slice(0, cap).map((r) => <span key={r.target} className="chip rel-chip">
              <button className="nm" title="Edit" onClick={() => onTake({ id: uid(), target: r.target, is: r.is })}><Face e={ents[r.target]} name={ents[r.target].name} />{ents[r.target].name}</button>
              <button title="Hide" aria-label={`Hide ${ents[r.target].name}`} onClick={() => setField(entity.id, 'autoOff', [...off, r.target])}><X size={12} /></button>
            </span>)}
            {x.list.length > cap && <button className="chip click" onClick={() => setWide({ ...wide, [x.key]: true })}>+{x.list.length - cap}</button>}
          </div>
        </div>); })}
    </div>
  );
}

export function RelationsField({ value, onChange, entity }) {
  const { ents, update, toast, nav } = useStudio();
  const [more, setMore] = useState(null), [editTypes, setEditTypes] = useState(false);
  const { types, raw, save, add } = useTypes();
  const name = entity.name || 'This character', gender = entity.data.gender;
  const list = relationsOf({ data: { relations: value } }, ents);
  const set = (id, patch) => onChange(value.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const choose = (r, is, they) => {
    set(r.id, { is, they });
    // "Daughter" settles a gender that was never filled in.
    const g = !gender && genderIn(is);
    if (g) { update(entity.id, (cur) => ({ ...cur, data: { ...cur.data, gender: g } })); toast(`Gender set to ${g}`); }
  };
  // The other side of an own word is the same everywhere it is used.
  const setThey = (r, they) => {
    set(r.id, { they });
    const t = raw.find((x) => x.is?.trim().toLowerCase() === r.is.toLowerCase());
    if (t && (!t.they || t.they === r.they)) save(raw.map((x) => (x === t ? { ...x, they } : x)));
  };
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
                <b>{name}</b> is {r.is ? articleFor(r.is) : 'the'} <RelationPick value={r.is} gender={gender} otherGender={other?.data.gender} onChange={(is, they) => choose(r, is, they)} /> of <CharacterPick value={r.target} exclude={[entity.id]} onChange={(target) => set(r.id, { target })} />
              </div>
              {other && (own || flipped ? (
                <div className="rel-back">{oname} is {name}'s {flipped ? r.they.toLowerCase() : <input className="inp bare" placeholder="…" aria-label="Other side" value={r.they || ''} onChange={(ev) => setThey(r, ev.target.value)} />}{own && !onList(r.is, types) && <button className="btn sm" onClick={() => add(r.is, r.they)}><ListPlus size={14} />Add to list</button>}</div>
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
        <button className="btn ghost sm" onClick={() => setEditTypes(true)}>Types</button>
      </div>
      <AutoRelations entity={entity} onTake={(r) => onChange([...value, r])} />
      {editTypes && <TypesModal onClose={() => setEditTypes(false)} />}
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

// Automatic relationships on the wiki page and in the PDF: one line for each kind.
export function WikiAuto({ e, point, chip }) {
  const { ents, nav } = useStudio();
  return <div className="wauto">{autoGroups(autoRelations(e, ents, point)).map((x) => <p key={x.key}>
    <span className="dim">{x.is} of</span> {x.list.map((r, i) => <span key={r.target}>{i ? ', ' : ''}<a className="wl" onClick={() => nav(viewFor('character'), r.target)}>{ents[r.target].name}</a>{chip(r.unlock) && <span className="chip vi">{chip(r.unlock)}</span>}</span>)}
    {x.why && <span className="mute small"> · {x.why}</span>}</p>)}</div>;
}
