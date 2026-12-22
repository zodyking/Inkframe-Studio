// Traits a clan or nation fixes for its members: set on the group, followed on each character.
import { useEffect, useRef } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { CORE_PARTS, PARTS, partLabel, partOf, rename, startHex } from '@shared/palette.js';
import { allTraits, cleanTraits, traitState, withTraits } from '@shared/kin.js';
import { useStudio } from '../lib/store.jsx';
import { Picker, useMenu } from '../ui/kit.jsx';
import { Face } from './Uniforms.jsx';

const FEATURES = ['Face', 'Build', 'Height', 'Fangs', 'Voice', 'Hairstyle'];
const HINT = { Hair: 'Long, tied high', Eyes: 'No pupils', Skin: 'Freckled', Marks: 'Red fang marks on both cheeks', Build: 'Tall and broad', Ears: 'Pointed', Face: 'Sharp cheekbones' };
const uid = () => Math.random().toString(36).slice(2, 12);

function Allowed({ c, part, onChange, onDrop }) {
  const pick = useRef(), now = useRef(); now.current = { c, onChange };
  // The name follows once the picker settles, not on every step of the drag.
  useEffect(() => {
    const el = pick.current, done = () => now.current.onChange({ hex: el.value, name: rename(now.current.c.name, el.value, part) });
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, [part]);
  return <span className="tr-c"><span className="sw" style={{ background: c.hex }}><input ref={pick} type="color" aria-label={`${partLabel(part)} option`} value={c.hex?.length === 7 ? c.hex : '#888888'} onChange={(ev) => onChange({ ...c, hex: ev.target.value })} /></span>
    <input value={c.name || ''} placeholder={c.hex} aria-label="Color name" size={Math.max(6, (c.name || '').length)} onChange={(ev) => onChange({ ...c, name: ev.target.value })} /><button type="button" className="btn ghost sm icon" aria-label={`Remove ${c.name || 'color'}`} onClick={onDrop}><X size={12} /></button></span>;
}

// On a faction or place: what every member has, and which members don't yet.
export function GroupTraits({ e }) {
  const { ents, setField, byType, nav, update } = useStudio();
  const m = useMenu();
  const list = e.data.sharedTraits || [], put = (v) => setField(e.id, 'sharedTraits', v);
  const set = (t, patch) => put(list.map((x) => (x === t ? { ...x, ...patch } : x)));
  const have = new Set(list.map((t) => partOf(t.name)));
  const colorOf = (part, t) => { const hex = t?.colors?.at(-1)?.hex || startHex({}, part); return { hex, name: rename('', hex, part) }; };
  const add = (name) => { const part = partOf(name); if (part && !have.has(part)) put([...list, { id: uid(), name: part, colors: CORE_PARTS.includes(part) ? [colorOf(part)] : [], detail: '' }]); };
  const rows = (byType.character || []).map((c) => ({ c, traits: allTraits(c, ents).filter((t) => t.from.id === e.id) })).filter((x) => x.traits.length)
    .map(({ c, traits }) => ({ c, off: traits.filter((t) => t.off), odd: traits.filter((t) => !t.off && traitState(c.data, t) !== 'ok') }));
  const match = (c) => update(c.id, (cur) => ({ ...cur, data: matched(cur, ents, e.id) }));
  const odd = rows.filter((r) => r.odd.length);
  return (
    <>
      <div className="traits">
        {list.map((t) => (
          <div key={t.id} className="tr">
            <b>{t.name || 'Trait'}</b>
            <div className="tr-b">
              <div className="row wrap">{(t.colors || []).map((c, i) => <Allowed key={i} c={c} part={partOf(t.name)} onChange={(n) => set(t, { colors: t.colors.map((x, j) => (j === i ? n : x)) })} onDrop={() => set(t, { colors: t.colors.filter((_, j) => j !== i) })} />)}
                <button type="button" className="btn ghost sm" onClick={() => set(t, { colors: [...(t.colors || []), colorOf(partOf(t.name), t)] })}><Plus size={13} />Color</button></div>
              <input className="inp" aria-label={`${t.name} look`} value={t.detail || ''} placeholder={HINT[t.name] || 'What it looks like'} onChange={(ev) => set(t, { detail: ev.target.value })} />
            </div>
            <button type="button" className="btn ghost sm icon" aria-label={`Remove ${t.name}`} onClick={() => put(list.filter((x) => x !== t))}><X size={14} /></button>
          </div>
        ))}
        <div className="row wrap">{CORE_PARTS.filter((p) => !have.has(p)).map((p) => <button key={p} type="button" className="btn sm" onClick={() => add(p)}><Plus size={14} />{partLabel(p)}</button>)}
          <button type="button" className="btn sm" onClick={m.open}><Plus size={14} />Other trait</button></div>
        {m.anchor && <Picker anchor={m.anchor} onClose={m.close} placeholder="Find or add a trait" items={[...PARTS.slice(CORE_PARTS.length), ...FEATURES].filter((p) => !have.has(p)).map((p) => ({ id: p, label: p }))} onPick={(i) => add(i.id)} onCreate={add} />}
      </div>
      {cleanTraits(list).length > 0 && rows.length > 0 && <>
        <div className="sec-h" style={{ marginTop: 24 }}><h3>Members</h3><span className="sp" />{odd.length > 1 && <button className="btn sm" onClick={() => odd.forEach((r) => match(r.c))}><Check size={14} />Match all</button>}</div>
        <div className="roster">{rows.map(({ c, off, odd }) => (
          <div key={c.id} className="roster-r"><Face c={c} /><a className="wl" onClick={() => nav('characters', c.id, 'look')}>{c.name}</a>
            <span className="dim small sp">{[odd.length && `${odd.map((t) => partLabel(t.part)).join(', ')} not matched`, off.length && `Exception: ${off.map((t) => t.part).join(', ')}`].filter(Boolean).join(' · ')}</span>
            {odd.length > 0 ? <><button className="btn ghost sm" onClick={() => update(c.id, (cur) => ({ ...cur, data: { ...cur.data, traitsOff: [...new Set([...(cur.data.traitsOff || []), ...odd.map((t) => t.id)])] } }))}>Exception</button><button className="btn sm" onClick={() => match(c)}>Match</button></> : !off.length && <span className="chip"><Check size={12} />Matches</span>}</div>
        ))}</div></>}
    </>
  );
}
const matched = (c, ents, from) => allTraits(c, ents).filter((t) => !t.off && (!from || t.from.id === from)).reduce((data, t) => withTraits({ ...c, data }, ents, { only: t.id }), c.data);

// On a character's Appearance tab: what their groups fix, with a way out for exceptions.
export function MemberTraits({ e }) {
  const { ents, update, nav } = useStudio();
  const list = allTraits(e, ents);
  if (!list.length) return null;
  const set = (fn) => update(e.id, (cur) => ({ ...cur, data: fn(cur) }));
  const groups = [...new Set(list.map((t) => t.from.id))];
  return (
    <div className="kin" style={{ gridColumn: '1/-1' }}>{groups.map((id) => (
      <div key={id}><div className="fit-h"><a className="wl" onClick={() => nav(ents[id].type === 'location' ? 'world' : 'codex', id, 'traits')}>{ents[id].name}</a> traits</div>
        {list.filter((t) => t.from.id === id).map((t) => { const state = t.off ? 'off' : traitState(e.data, t); return (
          <div key={t.id} className={'kin-r' + (t.off ? ' off' : '')}>
            <label><input type="checkbox" checked={!t.off} onChange={() => set((cur) => ({ ...cur.data, traitsOff: t.off ? (cur.data.traitsOff || []).filter((x) => x !== t.id) : [...(cur.data.traitsOff || []), t.id] }))} /><b>{t.part}</b></label>
            {t.colors.map((c) => <span key={c.hex} className="look-c"><i style={{ background: c.hex }} title={c.hex} />{c.name || c.hex}</span>)}
            <span className="dim small sp">{t.detail}</span>
            {state === 'open' && <button className="btn sm" onClick={() => set((cur) => withTraits(cur, ents, { only: t.id }))}>Lock color</button>}
            {state === 'differs' && <button className="btn sm" onClick={() => set((cur) => withTraits(cur, ents, { only: t.id }))}>Match</button>}
          </div>); })}</div>
    ))}</div>
  );
}
