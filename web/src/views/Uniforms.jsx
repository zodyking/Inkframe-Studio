// Uniforms and ranks: who wears what, seen from the clan or nation, from the character and from the uniform itself.
import { useState } from 'react';
import { Plus, Link2, X, Shirt, Check } from 'lucide-react';
import { uniformsFor, uniformsOfGroup, uniformPic, wearersOf, eligibleFor, givenTo, wearing, laddersOf, ranksOf, rankChoices, rankName, isRankParam, outfitGroups, EVERYDAY, ON_DUTY } from '@shared/uniforms.js';
import { paramList, withOptions } from '@shared/params.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { Picker, useMenu } from '../ui/kit.jsx';
import { portraitOf } from './Record.jsx';
import { NewRecord } from './Collection.jsx';
import { DressModal } from './Dress.jsx';

const low = (s) => String(s || '').trim().toLowerCase();
const forRank = (u, r) => (u.data.ranks || []).some((x) => x === r.key || low(rankName(x, {})) === low(r.name));

// Everyone a uniform is for, in a few words.
export function wornBy(u, ents) {
  const d = u.data, ranks = (d.ranks || []).map((r) => rankName(r, ents)), who = [...(d.factions || []), ...(d.places || []), ...(d.wearers || [])].map((id) => ents[id]?.name).filter(Boolean);
  return [ranks.join(', '), who.join(', ')].filter(Boolean).join(' · ') || 'Not assigned';
}

function UniformCard({ u, note, on, onDrop, children }) {
  const { ents, nav } = useStudio();
  const pic = uniformPic(u);
  return (
    <div className={'uni' + (on ? ' on' : '')}>
      <button type="button" className="uni-pic checker" onClick={() => nav('codex', u.id)} aria-label={`Open ${u.name}`}>{pic ? <img src={assetUrl(pic)} alt="" /> : <Shirt size={30} className="mute" />}</button>
      <div className="uni-t"><a className="wl" onClick={() => nav('codex', u.id)}>{u.name}</a><small>{note ?? [u.data.occasion || ON_DUTY, wornBy(u, ents)].join(' · ')}</small>{children}</div>
      {onDrop && <button className="btn ghost sm icon uni-x" title="Unassign" onClick={onDrop}><X size={13} /></button>}
    </div>
  );
}

export const Face = ({ c }) => { const p = portraitOf(c); return <span className="uni-face">{p ? <img src={assetUrl(p)} alt="" /> : c.name[0]}</span>; };

// The universal rank list, made on first use.
function useRankParam() {
  const { ents, create, update } = useStudio();
  return async (name) => {
    const p = paramList(ents).find((x) => isRankParam(x) && x.data.scope === 'series');
    if (p) update(p.id, (cur) => ({ ...cur, data: withOptions(cur, name) }));
    else await create('param', 'Rank', { kind: 'one', scope: 'series', options: [name], rank: true });
  };
}

// Ranks a uniform is for: internal ranks of its own factions first, then universal ones. New names become universal ranks.
export function RankField({ value, onChange, entity }) {
  const { ents } = useStudio();
  const m = useMenu(), add = useRankParam();
  const factions = entity?.data.factions || [];
  const all = rankChoices(ents, factions), own = new Set(factions.map((id) => ents[id]?.name));
  const items = [...all.filter((r) => own.has(r.from)), ...all.filter((r) => !own.has(r.from))].map((r) => ({ id: r.key, label: r.name, group: r.from }));
  const flip = (k) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <div className="tags" style={{ cursor: 'pointer' }} onClick={(ev) => ev.target === ev.currentTarget && m.open(ev)}>
      {value.map((k) => <span key={k} className="chip vi">{rankName(k, ents)}<button onClick={(ev) => { ev.stopPropagation(); flip(k); }} aria-label="Remove"><X size={12} /></button></span>)}
      <button className="btn ghost sm" onClick={m.open}><Plus size={14} />{value.length ? '' : 'Every rank'}</button>
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={items} selected={value} multi placeholder="Find or add a rank" onPick={(i) => flip(i.id)} onCreate={(n) => { add(n); onChange([...value, n]); }} />}
    </div>
  );
}

// On a faction or place: its uniforms laid out by rank, with a gap to fill wherever a rank has none.
export function GroupUniforms({ e }) {
  const { ents, byType, update } = useStudio();
  const [make, setMake] = useState(null);
  const m = useMenu();
  const key = e.type === 'faction' ? 'factions' : 'places';
  const list = uniformsOfGroup(e.id, ents);
  const all = rankChoices(ents, [e.id]), own = e.type === 'faction' ? all.filter((r) => r.from === e.name) : [];
  const ranks = [...own, ...all.filter((r) => !own.includes(r) && !Object.values(ents).some((f) => f.type === 'faction' && f.name === r.from))];
  const rows = [{ key: '', name: 'Every rank', items: list.filter((u) => !u.data.ranks?.length) }, ...ranks.map((r) => ({ ...r, items: list.filter((u) => forRank(u, r)) }))];
  const seen = new Set(rows.flatMap((r) => r.items)), rest = list.filter((u) => !seen.has(u));
  if (rest.length) rows.push({ key: 'other', name: 'Other ranks', items: rest });
  const link = (id) => update(id, (cur) => ({ ...cur, data: { ...cur.data, [key]: [...new Set([...(cur.data[key] || []), e.id])] } }));
  const drop = (u) => update(u.id, (cur) => ({ ...cur, data: { ...cur.data, [key]: (cur.data[key] || []).filter((x) => x !== e.id) } }));
  const start = (r) => setMake({ [key]: [e.id], ...(r?.key ? { ranks: [r.key] } : {}), ...(e.data.palette?.length ? { palette: e.data.palette } : {}) });
  const others = (byType.uniform || []).filter((u) => !list.includes(u)).map((u) => ({ id: u.id, label: u.name, hint: u.data.occasion || '' }));
  return (
    <div className="sec">
      <div className="sec-h"><h3>Uniforms</h3><span className="sp" />
        {others.length > 0 && <button className="btn sm" onClick={m.open}><Link2 size={14} />Use existing</button>}
        <button className="btn sm" onClick={() => start()}><Plus size={14} />New uniform</button></div>
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={others} onPick={(i) => link(i.id)} />}
      <div className="uni-rows">{rows.map((r) => (
        <div key={r.key || '_'} className="uni-row">
          <div className="uni-rank"><b>{r.name}</b>{r.from && r.from !== e.name && <small>{r.from}</small>}</div>
          <div className="uni-list">{r.items.map((u) => <UniformCard key={u.id} u={u} note={u.data.occasion || ON_DUTY} onDrop={() => drop(u)} />)}
            {r.key !== 'other' && <button className="uni-add" onClick={() => start(r)} aria-label={`New uniform for ${r.name}`} title={`New uniform for ${r.name}`}><Plus size={16} /></button>}</div>
        </div>
      ))}</div>
      {make && <NewRecord type="uniform" data={make} onClose={() => setMake(null)} />}
    </div>
  );
}

const setStanding = (update, c, fid, rid) => update(c.id, (cur) => { const { [fid]: _, ...rest } = cur.data.standing || {}; return { ...cur, data: { ...cur.data, standing: rid ? { ...rest, [fid]: rid } : rest } }; });

const RankSelect = ({ c, f }) => {
  const { update } = useStudio();
  return <select className="sel" aria-label={`Rank of ${c.name} in ${f.name}`} value={(f.data.ranks || []).some((r) => r.id === c.data.standing?.[f.id]) ? c.data.standing[f.id] : ''} onChange={(ev) => setStanding(update, c, f.id, ev.target.value)}><option value="">No rank</option>{f.data.ranks.filter((r) => r.name?.trim()).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>;
};

// On a faction: every member, their rank there and what it puts them in.
export function Roster({ e }) {
  const { byType, ents, nav } = useStudio();
  const [dress, setDress] = useState(false);
  const ladder = (e.data.ranks || []).filter((r) => r.name?.trim());
  const at = (c) => { const i = ladder.findIndex((r) => r.id === c.data.standing?.[e.id]); return i < 0 ? 99 : i; };
  const people = (byType.character || []).filter((c) => (ladder.length ? laddersOf(c, ents).includes(e) : (c.data.affiliation || []).includes(e.id))).sort((a, b) => at(a) - at(b) || a.name.localeCompare(b.name));
  if (!people.length) return null;
  return (
    <div className="sec">
      <div className="sec-h"><h3>Members</h3><span className="sp" />{uniformsOfGroup(e.id, ents).length > 0 && <button className="btn sm" onClick={() => setDress(true)}><Shirt size={14} />Dress members</button>}</div>
      {dress && <DressModal people={people} onClose={() => setDress(false)} />}
      <div className="roster">{people.map((c) => { const w = wearing(c, ents); return (
        <div key={c.id} className="roster-r"><Face c={c} /><a className="wl" onClick={() => nav('characters', c.id)}>{c.name}</a>
          <span className="dim small sp">{w?.name}</span>
          {ladder.length > 0 && <RankSelect c={c} f={e} />}</div>); })}</div>
    </div>
  );
}

// On a character's profile: their place in each group that has ranks of its own.
export function Standing({ e }) {
  const { ents } = useStudio();
  const list = laddersOf(e, ents);
  if (!list.length) return null;
  return <div className="sec"><div className="sec-h"><h3>Rank</h3></div><div className="grid2">{list.map((f) => <div key={f.id}><label className="f">{f.name}</label><RankSelect c={e} f={f} /></div>)}</div></div>;
}

// On a character's Outfits tab: the uniforms they were given, and what they wear when nothing is said.
export function Wardrobe({ e }) {
  const { ents, setField, update, create, nav } = useStudio();
  const m = useMenu(), [pick, setPick] = useState(false);
  const list = givenTo(e, ents), own = (e.data.outfits || []).filter((o) => o.name), now = wearing(e, ents);
  const any = outfitGroups([e], ents).length > 0;
  const drop = (u) => update(e.id, (cur) => { const left = (cur.data.uniforms || []).filter((x) => x !== u.id); return { ...cur, data: { ...cur.data, uniforms: left, dress: cur.data.dress === u.id ? left[0] || 'own' : cur.data.dress, passed: [...new Set([...(cur.data.passed || []), u.id])] } }; });
  const share = async (o) => {
    const held = ranksOf(e, ents), fac = (e.data.affiliation || []).filter((id) => ents[id]).slice(0, 1);
    const u = await create('uniform', o.name, { occasion: EVERYDAY, factions: fac, ranks: held.filter((r) => !r.group || fac.includes(r.group.id)).slice(0, 1).map((r) => r.key), ...(fac.length ? {} : { wearers: [e.id] }), description: o.description || '', palette: o.colors || [], images: (o.image || []).filter((x) => x?.asset) });
    update(e.id, (cur) => ({ ...cur, data: { ...cur.data, uniforms: [u.id, ...(cur.data.uniforms || [])], dress: u.id } }));
    nav('codex', u.id, 'core');
  };
  if (!list.length && !own.length && !any) return null;
  return (
    <div className="ward">
      {list.length > 0 && <div className="uni-list">{list.map((u) => <UniformCard key={u.id} u={u} on={now?.key === u.id} onDrop={() => drop(u)} />)}</div>}
      <div className="grid2">
        {list.length > 0 && <div><label className="f">Wears by default</label><select className="sel" value={now?.kind === 'uniform' ? now.key : 'own'} onChange={(ev) => setField(e.id, 'dress', ev.target.value)}>
          <option value="own">Own outfit{own[0] ? `: ${own[0].name}` : ''}</option>{list.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>}
        {list.length > 0 && <div><label className="f">How they wear a uniform</label><input className="inp" value={e.data.wearStyle || ''} onChange={(ev) => setField(e.id, 'wearStyle', ev.target.value)} placeholder="Sleeves torn off, collar open" /></div>}
      </div>
      <div className="row">{any && <button className="btn sm" onClick={() => setPick(true)}><Shirt size={14} />Choose a uniform</button>}
        {own.length > 0 && <button className="btn sm" onClick={own.length === 1 ? () => share(own[0]) : m.open}><Link2 size={14} />Turn into a uniform</button>}</div>
      {pick && <DressModal people={[e]} onClose={() => setPick(false)} />}
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={own.map((o) => ({ id: o.id, label: o.name }))} onPick={(i) => share(own.find((o) => o.id === i.id))} />}
    </div>
  );
}

// Clothes to pick from for one character in a shot or picture. others: uniforms that aren't theirs, for disguises.
export function OutfitSelect({ ch, value, onChange, others = true, point }) {
  const { ents, byType } = useStudio();
  const own = (ch.data.outfits || []).filter((o) => o.name), mine = [...new Set([...givenTo(ch, ents, point), ...uniformsFor(ch, ents, point)])], rest = others ? (byType.uniform || []).filter((u) => !mine.includes(u)) : [];
  if (!own.length && !mine.length && !rest.length) return null;
  const now = wearing(ch, ents, { point }), picked = value && wearing(ch, ents, { outfit: value, point });
  return (
    <select className="sel" aria-label={`What ${ch.name} wears`} value={picked?.key || ''} onChange={(ev) => onChange(ev.target.value)}>
      <option value="">{now ? `Default: ${now.name}` : 'Default outfit'}</option>
      {own.length > 0 && <optgroup label="Outfits">{own.map((o) => <option key={o.id} value={o.name}>{o.name}</option>)}</optgroup>}
      {mine.length > 0 && <optgroup label="Uniforms">{mine.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</optgroup>}
      {rest.length > 0 && <optgroup label="Other uniforms">{rest.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</optgroup>}
    </select>
  );
}
export const hasChoice = (ch, ents) => (ch.data.outfits || []).filter((o) => o.name).length + new Set([...givenTo(ch, ents), ...uniformsFor(ch, ents)]).size > 1;

// Everyone who has this uniform or could be given it, on its own page.
export function Wearers({ e, wiki }) {
  const { ents, nav, update } = useStudio();
  const has = wearersOf(e, ents), list = wiki ? has : [...has, ...eligibleFor(e, ents).filter((c) => !has.includes(c))];
  if (wiki) return list.length > 0 && <section className="wsec"><h2>Worn by</h2><ul className="bul">{list.map((c) => <li key={c.id}><a className="wl" onClick={() => nav('characters', c.id)}>{c.name}</a>{ranksOf(c, ents).length > 0 && <span className="dim"> · {ranksOf(c, ents).map((r) => r.name).join(', ')}</span>}</li>)}</ul></section>;
  return (
    <div className="sec">
      <div className="sec-h"><h3>Members it fits</h3>{list.length > 0 && <span className="mute">{list.length}</span>}</div>
      {list.length ? <div className="roster">{list.map((c) => { const on = wearing(c, ents)?.key === e.id; return (
        <div key={c.id} className="roster-r"><Face c={c} /><a className="wl" onClick={() => nav('characters', c.id, 'outfits')}>{c.name}</a><span className="dim small sp">{ranksOf(c, ents).map((r) => r.name).join(', ')}</span>{on ? <span className="chip"><Check size={12} />By default</span> : <button className="btn ghost sm" onClick={() => update(c.id, (cur) => ({ ...cur, data: { ...cur.data, uniforms: [...new Set([...(cur.data.uniforms || []), e.id])], dress: e.id } }))}>Wear</button>}</div>); })}</div>
        : <p className="dim small">Nobody yet. Assign an affiliation, a place or a rank.</p>}
    </div>
  );
}

// Wiki: a group's or a character's uniforms.
export function UniformsWiki({ e }) {
  const { ents } = useStudio();
  const list = e.type === 'character' ? givenTo(e, ents) : uniformsOfGroup(e.id, ents);
  return list.length > 0 && <section className="wsec"><h2>Uniforms</h2><div className="uni-list">{list.map((u) => <UniformCard key={u.id} u={u} note={e.type === 'character' ? undefined : [u.data.occasion || ON_DUTY, (u.data.ranks || []).map((r) => rankName(r, ents)).join(', ')].filter(Boolean).join(' · ')} />)}</div></section>;
}
