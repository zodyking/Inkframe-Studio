// A character's life across the series: the Timeline tab in the editor, the dates in the wiki's side panel, and the life events on chapters.
import { useMemo, useState } from 'react';
import { ArrowUpRight, Bandage, ChevronDown, ChevronsUp, Circle, DoorOpen, Eye, FastForward, Gem, Ghost, HeartPulse, Link2, Lock, LockOpen, LogOut, MapPinOff, Plus, Skull, Swords, Trash2, Undo2, UserPlus, X, Zap, ZapOff } from 'lucide-react';
import { EVENTS, LIFE, groupsAt, isGone, lifeOf, statusAt, storyOf } from '@shared/life.js';
import { appearances, entrance } from '@shared/casting.js';
import { inOrder } from '@shared/story.js';
import { isEmpty } from '@shared/schema.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { RefField } from '../ui/fields.jsx';
import { SmartText } from '../ui/SmartText.jsx';
import { AutoText, Menu, Picker, useMenu } from '../ui/kit.jsx';
import { Ref, Refs, portraitOf, unlockText } from './Record.jsx';
import './life.css';

const TRACKS = [['manga', 'Manga', 'Chapter'], ['anime', 'Anime', 'Episode']];
const numbered = (list) => list.filter((e) => +e.data.number);
const both = (fn) => Object.fromEntries(TRACKS.map(([t]) => [t, fn(t) || undefined]));

// Everything the pages below need to know about one character, up to point when given.
export function useLife(e, point) {
  const { ents } = useStudio();
  return useMemo(() => {
    if (e.type !== 'character') return null;
    const all = Object.values(ents), upto = (t, n) => !point || (point.track === t && n <= point.at);
    const seen = both((t) => numbered(appearances(e.id, all, t)).filter((u) => upto(t, +u.data.number)));
    const first = both((t) => { const n = entrance(e, t) || +seen[t][0]?.data.number; return n && upto(t, n) ? n : 0; });
    const last = both((t) => +seen[t].at(-1)?.data.number);
    const died = both((t) => { const s = lifeOf(e, all, t).filter((x) => x.status && upto(t, x.at)).at(-1); return s?.event === 'Dies' ? s.at : 0; });
    const deaths = both((t) => lifeOf(e, all, t).filter((s) => s.event === 'Dies').map((s) => s.at));
    // Manga and anime can be at different points of the same story.
    const [m, a] = TRACKS.map(([t]) => statusAt(e, all, { track: t, at: Infinity }));
    const split = !point && m !== a && all.some((x) => x.type === 'chapter') && all.some((x) => x.type === 'episode');
    const groups = groupsAt(e, all, point), story = storyOf(e, all, point);
    return { seen, first, last, died, deaths, split, now: statusAt(e, all, point), status: split ? `${m} in the manga, ${a.toLowerCase()} in the anime` : statusAt(e, all, point), groups, story, former: [...new Set(story.filter((s) => s.event === 'Leaves' && s.group && !groups.includes(s.group)).map((s) => s.group))] };
  }, [ents, e, point?.track, point?.at]);
}

const has = (u) => !!(u?.manga || u?.anime);
const lastDeath = (life) => life.findLastIndex((x) => x.event === 'Dies');
const uid = () => Math.random().toString(36).slice(2, 12);

const ICON = {
  Dies: Skull, Revived: HeartPulse, 'Presumed dead': Ghost, 'Goes missing': MapPinOff, Returns: Undo2, Captured: Link2, Sealed: Lock, Freed: LockOpen,
  Joins: UserPlus, Leaves: LogOut, Betrays: Swords, Promoted: ChevronsUp, Injured: Bandage, 'Awakens power': Zap, 'Loses power': ZapOff, Marries: Gem, 'Secret revealed': Eye, 'Time skip': FastForward, Other: Circle,
};
const iconOf = (event) => ICON[event] || Circle;
const tone = (event) => (LIFE[event] === 'Alive' ? ' good' : LIFE[event] ? ' bad' : '');
const titleOf = (event) => (event === 'Dies' ? 'Killed off' : event);
const WHO = { Dies: 'Killed by', Captured: 'Captured by', Sealed: 'Sealed by', Freed: 'Freed by', Revived: 'Revived by', Injured: 'Injured by', Betrays: 'Betrays', Marries: 'Marries' };
const GROUPS = ['Joins', 'Leaves', 'Betrays', 'Promoted'];
const HOW = { Dies: 'How they die' };

function EventMenu({ anchor, onClose, value, onPick, none }) {
  const pick = (v) => { onPick(v); onClose(); };
  const row = (v) => { const I = iconOf(v); return <button key={v} className={v === value ? 'hi' : ''} onClick={() => pick(v)}><I size={15} className="mute" />{titleOf(v)}</button>; };
  return <Menu anchor={anchor} onClose={onClose} width={210}>
    {none && value && <button onClick={() => pick('')}><X size={15} className="mute" />None</button>}
    <div className="menu-group">Changes their status</div>{EVENTS.filter((v) => LIFE[v]).map(row)}
    <div className="menu-group">Turning points</div>{EVENTS.filter((v) => !LIFE[v]).map(row)}
  </Menu>;
}

// ---------- Editor ----------
// Chapter and episode as two small numbers. Applied when finished, so a row never jumps while it is typed in.
export function When({ value = {}, found = {}, onChange }) {
  return <div className="lf-when">{TRACKS.map(([t, , w]) => <Num key={t} short={w === 'Chapter' ? 'Ch.' : 'Ep.'} label={w} value={value?.[t]} found={found[t]} onChange={(v) => onChange({ ...value, [t]: v })} />)}</div>;
}
function Num({ short, label, value, found, onChange }) {
  const [v, setV] = useState(null);
  const done = () => { if (v != null && (+v || undefined) !== (value || undefined)) onChange(+v || undefined); setV(null); };
  return <label className={value ? 'on' : ''}><span>{short}</span><input inputMode="numeric" aria-label={label} placeholder={found || '–'} value={v ?? value ?? ''} onChange={(e) => setV(e.target.value.replace(/\D/g, '').slice(0, 5))} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} /></label>;
}

const Row = ({ when, icon: I, tone: t = '', children }) => <li className={'lf-row' + t}>{when}<span className="lf-dot"><I size={15} /></span><div className="lf-body">{children}</div></li>;
const Tie = ({ label, ...p }) => <div className="lf-tie"><span>{label}</span><RefField {...p} add="Choose" /></div>;

function EventRow({ e, it, found, ghost, onChange, onEvent, onRemove }) {
  const m = useMenu();
  return (
    <Row when={<When value={it.unlock} found={found} onChange={(v) => onChange('unlock', v)} />} icon={iconOf(it.event)} tone={tone(it.event) + (ghost ? ' ghost' : '')}>
      <div className="lf-top">
        {ghost ? <b>{titleOf(it.event)}</b> : <button className="lf-name" onClick={m.open}>{titleOf(it.event) || 'Choose an event'}<ChevronDown size={14} /></button>}
        {!ghost && <button className="btn ghost sm icon lf-x" title="Remove" aria-label={`Remove ${titleOf(it.event)}`} onClick={onRemove}><Trash2 size={14} /></button>}
        {m.anchor && <EventMenu anchor={m.anchor} onClose={m.close} value={it.event} onPick={onEvent} />}
      </div>
      <AutoText className="lf-text" value={it.detail} onChange={(v) => onChange('detail', v)} placeholder={HOW[it.event] || 'What happens'} aria-label={HOW[it.event] || 'What happens'} />
      <div className="lf-ties">
        {(GROUPS.includes(it.event) || it.group) && <Tie label="Group" type="faction" value={it.group} onChange={(v) => onChange('group', v)} />}
        <Tie label={WHO[it.event] || 'With'} type="character" value={it.who} onChange={(v) => onChange('who', v)} exclude={e.id} />
        <Tie label="Where" type="location" value={it.place} onChange={(v) => onChange('place', v)} />
      </div>
    </Row>
  );
}

// Every chapter and episode as a cell: yellow where they are in it, crossed out once they are gone.
function Presence({ e, x }) {
  const { byType, ents, nav } = useStudio();
  const rows = TRACKS.map(([t, label, w]) => ({ t, label, w, units: numbered(inOrder(byType[w.toLowerCase()] || [])) })).filter((r) => r.units.length);
  if (!rows.length) return null;
  const all = Object.values(ents);
  return <div className="lf-map">{rows.map(({ t, label, w, units }) => { const here = new Set(x.seen[t].map((u) => u.id)); return <div key={t}><span>{label}</span><div>{units.map((u) => {
    const n = +u.data.number, off = isGone(statusAt(e, all, { track: t, at: n })), dies = x.deaths[t].includes(n), on = here.has(u.id);
    return <button key={u.id} className={(on ? 'on' : '') + (off ? ' off' : '')} title={`${w} ${n}: ${u.name}`} aria-label={`${w} ${n}, ${on ? 'in it' : 'not in it'}`} onClick={() => nav('story', u.id, 'summary')}>{dies ? <Skull size={13} /> : units.length <= 40 ? n : ''}</button>;
  })}</div></div>; })}</div>;
}

export function LifeTab({ e }) {
  const { setField, ents, nav, discard } = useStudio(), x = useLife(e), m = useMenu();
  const life = e.data.life || [], i = lastDeath(life), save = (v) => setField(e.id, 'life', v);
  const edit = (it, k, v) => save(life.map((y) => (y === it ? { ...y, [k]: v } : y)));
  // Killed off always has its row. It becomes an event with the first thing filled in, and stops being one when emptied.
  const setDeath = (k, v) => {
    const next = { id: uid(), event: 'Dies', ...life[i], [k]: v };
    const blank = ['who', 'place', 'group', 'detail'].every((s) => isEmpty(next[s])) && !has(next.unlock);
    save(blank ? life.filter((_, j) => j !== i) : i < 0 ? [...life, next] : life.map((y, j) => (j === i ? next : y)));
  };
  const at = (u) => +u?.manga || (+u?.anime ? 1e5 + +u.anime : 1e8);
  const rows = [
    ...life.map((it, j) => ({ key: j === i ? 'death' : it.id || j, n: at(it.unlock) + (j === i ? .5 : 0), it, death: j === i })),
    ...x.story.filter((s) => s.unit && s.event).map((s) => ({ key: s.id, n: at(s.at), told: s })),
    ...(i < 0 && !has(x.died) ? [{ key: 'death', n: 1e9, it: { event: 'Dies' }, death: true, ghost: true }] : []),
  ].sort((a, b) => a.n - b.n);
  return (
    <div className="lf">
      <div className="lf-now"><span className={'lf-status' + (x.split ? '' : x.now && x.now !== 'Alive' ? ' bad' : x.now ? ' good' : '')}>{x.status || 'No status'}</span><span>Last seen <b>{unlockText(x.last) || '–'}</b></span></div>
      <Presence e={e} x={x} />
      <ol className="lf-rail">
        <Row when={<When value={e.data.entrance} found={x.first} onChange={(v) => setField(e.id, 'entrance', v)} />} icon={DoorOpen} tone=" first"><div className="lf-top"><b>First introduced</b></div></Row>
        {rows.map((r) => (r.told
          ? <Row key={r.key} when={<div className="lf-when still">{unlockText(r.told.at)}</div>} icon={iconOf(r.told.event)} tone={tone(r.told.event)}><div className="lf-top"><b>{titleOf(r.told.event)}</b><button className="lf-src" onClick={() => nav('story', r.told.unit, 'summary')}>{ents[r.told.unit]?.name}<ArrowUpRight size={13} /></button></div>{r.told.text && <p>{r.told.text}</p>}</Row>
          : <EventRow key={r.key} e={e} it={r.it} ghost={r.ghost} found={r.death ? x.died : undefined} onChange={(k, v) => (r.death ? setDeath(k, v) : edit(r.it, k, v))} onEvent={(v) => edit(r.it, 'event', v)}
            onRemove={() => discard(r.it, titleOf(r.it.event), () => save(life.filter((y) => y !== r.it)))} />))}
        <li className="lf-row add"><span /><button className="lf-dot" onClick={m.open} aria-label="Add event"><Plus size={16} /></button><button className="lf-add" onClick={m.open}>Add event</button></li>
      </ol>
      {m.anchor && <EventMenu anchor={m.anchor} onClose={m.close} onPick={(event) => save([...life, { id: uid(), event }])} />}
    </div>
  );
}

// One line of "Afterwards" on a chapter or episode: who, what changed, and the life event it is, if any.
export function AfterRow({ c, n, people, onChange, onRemove }) {
  const { ents } = useStudio(), who = useMenu(), ev = useMenu(), p = ents[c.who], pic = p && portraitOf(p), I = iconOf(c.event);
  return (
    <li>
      <button className="aft-who" onClick={who.open} aria-label={`Character ${n}`}><span className="aft-face">{pic ? <img src={assetUrl(pic)} alt="" /> : p ? p.name[0] : <Plus size={14} />}</span><span className="ell">{p?.name || 'Character'}</span></button>
      <SmartText names className="ta bare" value={c.text} onChange={(v) => onChange({ text: v })} placeholder="What is different for them now" aria-label={`Change ${n}`} />
      <button className={'aft-ev' + (c.event ? ' on' + tone(c.event) : '')} onClick={ev.open} aria-label={`Life event ${n}`}>{c.event ? <I size={14} /> : <Plus size={14} />}{c.event ? titleOf(c.event) : 'Life event'}</button>
      <button className="btn sm ghost icon danger aft-x" title="Delete" onClick={onRemove}><Trash2 size={14} /></button>
      {who.anchor && <Picker anchor={who.anchor} onClose={who.close} placeholder="Search characters…" selected={[c.who]} items={people.map((x) => ({ id: x.id, label: x.name, hint: x.data.role }))} onPick={(x) => onChange({ who: x.id })} />}
      {ev.anchor && <EventMenu anchor={ev.anchor} onClose={ev.close} value={c.event} none onPick={(event) => onChange({ event })} />}
    </li>
  );
}

// ---------- Wiki ----------
// Side panel rows, only for what is known: [{ k, label, value }]. The PDF shows the same ones.
export function lifeRows(x, e) {
  const at = (track, n) => x.seen[track].find((u) => +u.data.number === n);
  const death = has(x.died) && (e.data.life || [])[lastDeath(e.data.life || [])];
  return [
    ...TRACKS.flatMap(([t, label, w]) => (x.first[t] ? [{ k: 'in-' + t, label: `${label} debut`, value: <>{w} {x.first[t]}{at(t, x.first[t]) && <>: <Ref id={at(t, x.first[t]).id} /></>}</> }] : [])),
    x.former.length > 0 && { k: 'former', label: 'Formerly in', value: <Refs ids={x.former} /> },
    TRACKS.some(([t]) => x.last[t] > x.first[t]) && { k: 'last', label: 'Last seen', value: unlockText(x.last) },
    has(x.died) && { k: 'died', label: 'Died', value: <>{unlockText(x.died)}{death?.place && <>, <Ref id={death.place} /></>}</> },
    death?.who && { k: 'by', label: 'Killed by', value: <Ref id={death.who} /> },
  ].filter(Boolean);
}
