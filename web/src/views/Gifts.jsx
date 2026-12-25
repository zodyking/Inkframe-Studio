// Special abilities that run in a clan or nation: set on the group, reached by each member, shown in the wiki. Rules in shared/gifts.js.
import { ArrowUpRight, Plus, Trash2, X, Zap } from 'lucide-react';
import { boostsOf, awake, giftAt, giftsOf, groupGifts, stagesOf, withGift } from '@shared/gifts.js';
import { hasValue, paramList, paramText, paramValue, withOptions } from '@shared/params.js';
import { kept, scaleOf, shown, statList, stepOf } from '@shared/stats.js';
import { useStudio } from '../lib/store.jsx';
import { AutoText, Picker, useMenu } from '../ui/kit.jsx';
import { Face } from './Uniforms.jsx';
import { When } from './Life.jsx';
import { ParamInput } from './Params.jsx';
import { Linked, Ref, unlockText } from './Record.jsx';
import './gifts.css';

const uid = () => Math.random().toString(36).slice(2, 12);

// Points added to stats, on the scale the series shows.
export function BoostInput({ value, onChange }) {
  const { ents, series } = useStudio(), m = useMenu(), scale = scaleOf(series), v = value || {}, all = statList(ents), on = all.filter((p) => v[p.id] != null);
  if (!all.length) return <span className="mute small">This series has no stats yet</span>;
  const drop = (id) => { const { [id]: _, ...rest } = v; onChange(rest); };
  return (
    <div className="gf-boosts">
      {on.map((p) => <span key={p.id} className="gf-boost">{p.name}<b>+</b><input type="number" min="0" max={scale} step={stepOf(scale)} aria-label={`${p.name} added`} value={shown(v[p.id], scale)} onChange={(ev) => onChange({ ...v, [p.id]: kept(Math.max(0, Math.min(scale, +ev.target.value || 0)), scale) })} />
        <button type="button" aria-label={`Remove ${p.name}`} onClick={() => drop(p.id)}><X size={12} /></button></span>)}
      {on.length < all.length && <button type="button" className="btn ghost sm" onClick={m.open}><Plus size={14} />{on.length ? '' : 'Stat'}</button>}
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} placeholder="Find a stat" items={all.filter((p) => v[p.id] == null).map((p) => ({ id: p.id, label: p.name, hint: p.data.meaning }))} onPick={(i) => { onChange({ ...v, [i.id]: 20 }); m.close(); }} />}
    </div>
  );
}

// Parameter values everybody gets who awakens this ability.
export function GiftParams({ p }) {
  const { ents, setField, update } = useStudio(), m = useMenu(), all = paramList(ents), v = p.data.params || {}, on = all.filter((x) => x.id in v);
  if (!all.length) return null;
  const set = (id, x) => setField(p.id, 'params', { ...v, [id]: x });
  return (
    <div className="gf-params" style={{ gridColumn: '1/-1' }}><label className="f">Parameters it brings</label>
      {on.map((x) => <div key={x.id} className="gf-param"><span>{x.name}</span><ParamInput p={x} value={paramValue(x, v[x.id])} onChange={(val) => set(x.id, val)} onAdd={(o) => update(x.id, (cur) => ({ ...cur, data: withOptions(cur, o) }))} />
        <button type="button" className="btn ghost sm icon" aria-label={`Remove ${x.name}`} onClick={() => { const { [x.id]: _, ...rest } = v; setField(p.id, 'params', rest); }}><X size={14} /></button></div>)}
      {on.length < all.length && <button type="button" className="btn ghost sm" onClick={m.open}><Plus size={14} />Parameter</button>}
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} placeholder="Find a parameter" items={all.filter((x) => !(x.id in v)).map((x) => ({ id: x.id, label: x.name }))} onPick={(i) => { set(i.id, ents[i.id].data.kind === 'many' ? [] : ''); m.close(); }} />}
    </div>
  );
}

// On a faction or place: its abilities, and where each member stands.
const TEXTS = [['effect', 'What it does'], ['gained', 'What awakens it'], ['limits', 'Cost & limits'], ['visual', 'How it looks']];
export function GroupGifts({ e }) {
  const { ents, byType, create, setField, nav } = useStudio(), m = useMenu();
  const list = groupGifts(e, ents), ids = e.data.gifts || [], put = (v) => setField(e.id, 'gifts', v);
  // What the group is already known for comes first.
  const near = new Set(e.data.powers || []), picks = (byType.power || []).filter((p) => !ids.includes(p.id)).sort((a, b) => near.has(b.id) - near.has(a.id) || a.name.localeCompare(b.name));
  const make = async (name) => { const p = await create('power', name.trim(), { kind: 'Bloodline', factions: e.type === 'faction' ? [e.id] : [] }); put([...ids, p.id]); };
  return (
    <div className="gf">
      {list.map((p) => <GroupGift key={p.id} e={e} p={p} onDrop={() => put(ids.filter((x) => x !== p.id))} onOpen={(tab) => nav('codex', p.id, tab)} />)}
      <button type="button" className="btn sm" onClick={m.open}><Plus size={14} />Special ability</button>
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} placeholder="Name it, or find one" items={picks.map((p) => ({ id: p.id, label: p.name, hint: p.data.kind }))} onPick={(i) => { put([...ids, i.id]); m.close(); }} onCreate={(n) => { make(n); m.close(); }} />}
    </div>
  );
}

function GroupGift({ e, p, onDrop, onOpen }) {
  const { ents, byType, setField, nav } = useStudio(), stages = stagesOf(p);
  const rows = (byType.character || []).flatMap((c) => giftsOf(c, ents).filter((x) => x.p.id === p.id && x.from?.id === e.id).map((x) => ({ c, x })));
  return (
    <div className="gf-card">
      <div className="gf-h"><Zap size={17} /><button type="button" className="gf-name" onClick={() => onOpen()}>{p.name}<ArrowUpRight size={15} /></button><span className="sp" />
        <button type="button" className="btn ghost sm icon" title="Take it off this group" aria-label={`Take ${p.name} off ${e.name}`} onClick={onDrop}><X size={14} /></button></div>
      <div className="gf-texts">{TEXTS.map(([k, l]) => <label key={k}><span>{l}</span><AutoText value={p.data[k]} onChange={(v) => setField(p.id, k, v)} placeholder="—" aria-label={l} /></label>)}</div>
      <div className="gf-row"><span>Stats while in use</span><BoostInput value={p.data.boosts} onChange={(v) => setField(p.id, 'boosts', v)} /></div>
      <div className="gf-row"><span>Stages</span><div className="gf-boosts">{stages.map((s) => <span key={s.id || s.name} className="chip">{s.name}</span>)}<button type="button" className="btn ghost sm" onClick={() => onOpen('rules')}>{stages.length ? 'Edit' : <><Plus size={14} />Stage</>}</button></div></div>
      {rows.length > 0 && <ul className="gf-who">{rows.map(({ c, x }) => <li key={c.id}><Face c={c} /><a className="wl" onClick={() => nav('characters', c.id, 'abilities')}>{c.name}</a><span className="sp" /><State c={c} x={x} /></li>)}</ul>}
    </div>
  );
}

// Not awakened, awakened at some stage, or never. A stage picked here holds from the start; the character's page dates it.
function State({ c, x }) {
  const { ents, update } = useStudio(), s = giftAt(x, ents), stages = stagesOf(x.p), own = !x.steps.some((y) => y.source && y.source !== 'users');
  const value = x.off ? 'none' : !s.on ? 'dormant' : s.stage ? `s:${s.stage}` : 'awake';
  const pick = (v) => {
    // The ability's own list of users says the same thing, so it follows.
    if (v === 'none' || v === 'dormant') update(x.p.id, (cur) => ((cur.data.users || []).includes(c.id) ? { ...cur, data: { ...cur.data, users: cur.data.users.filter((id) => id !== c.id) } } : cur));
    update(c.id, (cur) => {
      const data = withGift(cur, x.p, v.startsWith('s:') ? 'awake' : v); if (!v.startsWith('s:') && v !== 'awake') return { ...cur, data };
      const stage = v === 'awake' ? '' : v.slice(2), last = data.gifts.findLastIndex((y) => y.power === x.p.id);
      return { ...cur, data: { ...data, gifts: data.gifts.map((y, i) => (i === last ? { ...y, stage } : y)) } };
    });
  };
  const said = unlockText(s.since?.unlock);
  return <>{said && <span className="chip vi">{said}</span>}
    {own ? <select className="sel gf-state" aria-label={`${x.p.name} of ${c.name}`} value={value} onChange={(ev) => pick(ev.target.value)}>
      <option value="dormant">Not awakened</option><option value="awake">Awakened</option>{stages.map((y) => <option key={y.name} value={`s:${y.name}`}>{y.name}</option>)}{value.startsWith('s:') && !stages.some((y) => y.name === s.stage) && <option value={value}>{s.stage}</option>}<option value="none">Never</option></select>
      : <span className="chip">{s.on ? 'Awakened' : 'Not awakened'}</span>}</>;
}

// On a character's Abilities tab: what runs in their blood, and when it woke up.
export function MemberGifts({ e }) {
  const { ents, byType, update, nav } = useStudio(), m = useMenu();
  const list = giftsOf(e, ents), mine = new Set(list.map((x) => x.p.id)), others = [...new Set([...(byType.faction || []), ...(byType.location || [])].flatMap((f) => groupGifts(f, ents)))].filter((p) => !mine.has(p.id));
  if (!list.length && !others.length) return null;
  const change = (fn) => update(e.id, (cur) => ({ ...cur, data: fn(cur) }));
  const step = (id, patch) => change((cur) => ({ ...cur.data, gifts: cur.data.gifts.map((y) => (y.id === id ? { ...y, ...patch } : y)) }));
  return (
    <div className="gf" style={{ gridColumn: '1/-1' }}>
      {list.map((x) => { const steps = (e.data.gifts || []).filter((y) => y.power === x.p.id), stages = stagesOf(x.p); return (
        <div key={x.p.id} className={'gf-card' + (x.off || !giftAt(x, ents).on ? ' off' : '')}>
          <div className="gf-h"><Zap size={17} /><button type="button" className="gf-name" onClick={() => nav('codex', x.p.id)}>{x.p.name}<ArrowUpRight size={15} /></button><span className="dim small">{x.from ? x.from.name : 'From outside'}</span><span className="sp" />
            {x.from ? <State c={e} x={x} /> : <button type="button" className="btn ghost sm icon" aria-label={`Remove ${x.p.name}`} onClick={() => change((cur) => withGift(cur, x.p, 'dormant'))}><Trash2 size={14} /></button>}</div>
          {!x.off && steps.length > 0 && <ol className="gf-steps">{steps.map((y, i) => <li key={y.id}><When value={y.unlock} onChange={(unlock) => step(y.id, { unlock })} />
            {stages.length > 0 && <select className="sel" aria-label="Stage" value={y.stage || ''} onChange={(ev) => step(y.id, { stage: ev.target.value })}><option value="">{i ? 'Stage' : 'Awakened'}</option>{stages.map((s) => <option key={s.name}>{s.name}</option>)}{y.stage && !stages.some((s) => s.name === y.stage) && <option>{y.stage}</option>}</select>}
            <input value={y.detail || ''} placeholder={i ? 'What brought it on' : 'What awakened it'} aria-label="What awakened it" onChange={(ev) => step(y.id, { detail: ev.target.value })} />
            {steps.length > 1 && <button type="button" className="btn ghost sm icon" aria-label="Remove" onClick={() => change((cur) => ({ ...cur.data, gifts: cur.data.gifts.filter((z) => z.id !== y.id) }))}><X size={14} /></button>}</li>)}</ol>}
          {!x.off && steps.length > 0 && stages.length > 0 && <button type="button" className="btn ghost sm" onClick={() => change((cur) => ({ ...cur.data, gifts: [...cur.data.gifts, { id: uid(), power: x.p.id, stage: stages[Math.min(stages.length - 1, stages.findIndex((s) => s.name === steps.at(-1).stage) + 1)].name, unlock: {}, detail: '' }] }))}><Plus size={14} />Next stage</button>}
        </div>); })}
      {others.length > 0 && <button type="button" className="btn ghost sm" onClick={m.open}><Plus size={14} />Ability from another group</button>}
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} placeholder="Find an ability" items={others.map((p) => ({ id: p.id, label: p.name, hint: p.data.kind }))} onPick={(i) => { change((cur) => withGift(cur, ents[i.id], 'awake')); m.close(); }} />}
    </div>
  );
}

// ---------- Wiki ----------
export const boostText = (x, ents, scale) => { const b = boostsOf(x.p, x.stage); return statList(ents).filter((p) => b[p.id]).map((p) => `${p.name} +${shown(b[p.id], scale)}`).join(', '); };
export function WikiGifts({ e, point }) {
  const { ents, series } = useStudio();
  return awake(e, ents, point).map((x) => { const st = stagesOf(x.p).find((s) => s.name === x.stage), d = x.p.data, up = boostText(x, ents, scaleOf(series)); return (
    <div key={x.p.id} className="entry"><h3 className="entry-t"><Ref id={x.p.id} />{x.stage && <span className="chip">{x.stage}</span>}{unlockText(x.since?.unlock) && <span className="chip vi">{unlockText(x.since.unlock)}</span>}</h3>
      {[d.effect || d.summary, st?.description].filter(Boolean).map((t) => <p key={t}><Linked text={t} /></p>)}
      <ul className="bul">{x.since?.detail && <li><b>Awakened by:</b> <Linked text={x.since.detail} /></li>}{d.limits && <li><b>Cost & limits:</b> <Linked text={d.limits} /></li>}{up && <li><b>In use:</b> {up}</li>}</ul></div>); });
}
// On the ability's own page: everybody who has it.
export const holdersOf = (p, ents) => Object.values(ents).filter((c) => c.type === 'character').flatMap((c) => awake(c, ents).filter((x) => x.p.id === p.id).map((x) => ({ c, x })));
export const giftParams = (p, ents) => paramList(ents).map((x) => [x, paramValue(x, p.data.params?.[x.id])]).filter(([, v]) => hasValue(v));
export function GiftHolders({ p }) {
  const { ents } = useStudio(), who = holdersOf(p, ents), params = giftParams(p, ents);
  return <>{params.length > 0 && <section className="wsec"><h2>Parameters</h2><dl>{params.map(([x, v]) => <div key={x.id}><dt>{x.name}</dt><dd>{paramText(v)}</dd></div>)}</dl></section>}
    {who.length > 0 && <section className="wsec"><h2>Awakened in</h2><ul className="bul">{who.map(({ c, x }) => <li key={c.id}><Ref id={c.id} />{[x.stage, unlockText(x.since?.unlock)].filter(Boolean).length > 0 && <span className="dim"> · {[x.stage, unlockText(x.since?.unlock)].filter(Boolean).join(' · ')}</span>}</li>)}</ul></section>}</>;
}
