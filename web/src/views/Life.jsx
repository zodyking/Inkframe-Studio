// A character's life across the series: the Timeline tab in the editor, and the dates and events in the wiki.
import { useMemo } from 'react';
import { LIFE, groupsAt, lifeOf, statusAt, storyOf } from '@shared/life.js';
import { appearances, entrance } from '@shared/casting.js';
import { fieldOf, isEmpty } from '@shared/schema.js';
import { useStudio } from '../lib/store.jsx';
import { Field, FieldInput, Unlock } from '../ui/fields.jsx';
import { Linked, Ref, Refs, unlockText } from './Record.jsx';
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
    // Manga and anime can be at different points of the same story.
    const [m, a] = TRACKS.map(([t]) => statusAt(e, all, { track: t, at: Infinity }));
    const split = !point && m !== a && all.some((x) => x.type === 'chapter') && all.some((x) => x.type === 'episode');
    const groups = groupsAt(e, all, point), story = storyOf(e, all, point);
    return { seen, first, last, died, now: statusAt(e, all, point), status: split ? `${m} in the manga, ${a} in the anime` : statusAt(e, all, point), groups, story, former: [...new Set(story.filter((s) => s.event === 'Leaves' && s.group && !groups.includes(s.group)).map((s) => s.group))] };
  }, [ents, e, point?.track, point?.at]);
}

const has = (u) => !!(u?.manga || u?.anime);
const lastDeath = (life) => life.findLastIndex((x) => x.event === 'Dies');

// ---------- Editor ----------
export function LifeTab({ e }) {
  const { setField, ents, nav } = useStudio(), x = useLife(e);
  const life = e.data.life || [], i = lastDeath(life), death = life[i] || {}, f = fieldOf('character', 'life'), sub = (k) => f.of.find((s) => s.k === k);
  // Killed off is an event like any other, kept in one place so it is never missed.
  const setDeath = (k, v) => {
    const next = { id: Math.random().toString(36).slice(2, 12), event: 'Dies', ...death, [k]: v };
    const blank = ['who', 'place', 'group', 'detail'].every((s) => isEmpty(next[s])) && !has(next.unlock);
    setField(e.id, 'life', blank ? life.filter((_, j) => j !== i) : i < 0 ? [...life, next] : life.map((y, j) => (j === i ? next : y)));
  };
  const told = x.story.filter((s) => s.unit && s.event);
  const Box = ({ label, children }) => <div className="fld"><div className="f-h"><label className="f">{label}</label></div>{children}</div>;
  return (
    <>
      <div className="grid2">
        {Box({ label: 'First introduced', children: <Unlock value={e.data.entrance || {}} found={x.first} onChange={(v) => setField(e.id, 'entrance', v)} /> })}
        {Box({ label: 'Last seen', children: <div className="life-ro">{unlockText(x.last) || '—'}</div> })}
        {Box({ label: 'Status now', children: <div className="life-ro">{x.status || '—'}</div> })}
      </div>
      <div className="grid2 life-end">
        {Box({ label: 'Killed off', children: <Unlock value={death.unlock || {}} found={x.died} onChange={(v) => setDeath('unlock', v)} /> })}
        {Box({ label: 'Killed by', children: <FieldInput f={sub('who')} value={death.who} onChange={(v) => setDeath('who', v)} entity={e} /> })}
        {Box({ label: 'Where they die', children: <FieldInput f={sub('place')} value={death.place} onChange={(v) => setDeath('place', v)} entity={e} /> })}
        <div style={{ gridColumn: '1/-1' }}>{Box({ label: 'How they die', children: <FieldInput f={sub('detail')} value={death.detail} onChange={(v) => setDeath('detail', v)} entity={e} /> })}</div>
      </div>
      <h4 className="life-h">Events</h4>
      <Field f={f} value={life} onChange={(v) => setField(e.id, 'life', v)} entity={e} />
      {told.length > 0 && <><h4 className="life-h">From the story</h4>
        <ul className="life-told">{told.map((s) => <li key={s.id}><button onClick={() => nav('story', s.unit, 'summary')}><b>{unlockText(s.at)}</b><span className={chip(s.event)}>{s.event}</span><span className="ell">{s.text || ents[s.unit]?.name}</span></button></li>)}</ul></>}
    </>
  );
}

const chip = (event) => 'chip' + (LIFE[event] && LIFE[event] !== 'Alive' ? ' life-off' : LIFE[event] ? ' life-on' : '');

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

export const LifeList = ({ story }) => <ul className="life-list">{story.map((s) => {
  const ties = [s.group && <Ref key="g" id={s.group} />, s.who && <span key="w">{LIFE[s.event] ? 'by' : 'with'} <Ref id={s.who} /></span>, s.place && <span key="p">at <Ref id={s.place} /></span>].filter(Boolean);
  return <li key={s.id}><b>{unlockText(s.at) || '—'}</b><div>{s.event && <span className={chip(s.event)}>{s.event}</span>}{ties.length > 0 && <span className="dim life-ties">{ties}</span>}{s.text && <Linked text={s.text} />}</div></li>;
})}</ul>;
