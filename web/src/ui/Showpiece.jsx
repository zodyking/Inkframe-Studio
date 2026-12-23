// The picture section at the top of a page. Each one is drawn from what the page holds and opens it.
import './showpiece.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Play, Pause, Check, Sparkles, PenLine, Image as ImageIcon, Clapperboard, AudioLines } from 'lucide-react';
import { PAGE_LAYOUTS, TYPES } from '@shared/schema.js';
import { signatureHex } from '@shared/palette.js';
import { castOrder } from '@shared/casting.js';
import { arcsOf, arcOf, unitName, inOrder, hasDefaultName } from '@shared/story.js';
import { arcName } from '@shared/files.js';
import { boardOf } from '@shared/director.js';
import { nextFor, isFinished, currentStep, cutout } from '@shared/workflow.js';
import { plainLine } from '@shared/rich.js';
import { useStudio } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { portraitOf } from '../views/Record.jsx';
import { crestOf } from '@shared/emblem.js';
import { TypeIcon } from './icons.jsx';
import { frontOf, ready, useStandees, Shape } from './CastLineup.jsx';

const hash = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const arr = (v) => (Array.isArray(v) ? v : []);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const DYES = ['#b8382a', '#1f5fae', '#2d7d54', '#c98412', '#1d6f78', '#7a3e2b', '#39466b', '#a83f5b'];
const hexOf = (c) => (typeof c === 'string' ? c : c?.hex);
const dye = (e) => signatureHex(e.data) || DYES[hash(e.id) % DYES.length];
const inkOn = (hex) => { const n = parseInt(hex.slice(1, 7), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 150 ? '#171a1b' : '#ffffff'; };

// A row wider than its stage: moves by its buttons, a sideways swipe or the keyboard, never by itself.
function Row({ className, children, label }) {
  const ref = useRef(), [ends, setEnds] = useState([true, true]);
  const look = () => { const b = ref.current; if (b) setEnds((e) => { const n = [b.scrollLeft < 4, b.scrollLeft + b.clientWidth > b.scrollWidth - 4]; return n[0] === e[0] && n[1] === e[1] ? e : n; }); };
  useEffect(() => { look(); const o = new ResizeObserver(look); o.observe(ref.current); return () => o.disconnect(); });
  const go = (d) => ref.current.scrollBy({ left: d * ref.current.clientWidth * 0.7, behavior: still() ? 'auto' : 'smooth' });
  return <>
    <div className={'sp-row ' + (className || '')} ref={ref} onScroll={look} role="group" aria-label={label}>{children}</div>
    {!ends[0] && <button className="sp-go l" onClick={() => go(-1)} aria-label="Back"><ChevronLeft size={20} /></button>}
    {!ends[1] && <button className="sp-go r" onClick={() => go(1)} aria-label="Forward"><ChevronRight size={20} /></button>}
  </>;
}

// ---------- Codex ----------
const Hook = () => <svg className="hook" viewBox="0 0 120 44" aria-hidden="true"><path d="M60 24V17a7 7 0 1 0-7-7M60 23 10 41h100z" /></svg>;
// A uniform without a picture, sewn from its own colors.
export function Garment({ e }) {
  const own = arr(e.data.palette).map(hexOf).filter((h) => /^#[0-9a-f]{6}$/i.test(h || '')), [a = dye(e), b = '#e9e2cf', c = b] = own;
  return <svg className="garment" viewBox="0 0 140 170" aria-hidden="true">
    <path fill={a} d="M46 8 24 20Q12 27 10 42L2 104q-1 8 7 9l13 1 6-42 3 92q0 4 4 4h70q4 0 4-4l3-92 6 42 13-1q8-1 7-9l-8-62q-2-15-14-22L94 8z" />
    <path fill="#0002" d="m28 72 2-22 4 118h-1q-2 0-2-4zM112 72l-2-22-4 118h1q2 0 2-4z" />
    <path fill={b} d="M46 8 70 74 94 8l-9-3q-15 7-30 0z" /><path fill={a} d="M55 7 70 52 85 7q-15 7-30 0z" /><path fill="#0003" d="M55 7 70 52 85 7q-15 7-30 0z" />
    <path fill={c} d="M31 92h78v13H31zM3 96l22 3-1 8-22-3zM137 96l-22 3 1 8 22-3z" /><path fill="#0002" d="M69 105h2v63h-2z" />
  </svg>;
}

function Faces({ people, max = 4 }) {
  return people.length > 0 && <span className="faces">{people.slice(0, max).map((c) => { const p = portraitOf(c); return <i key={c.id} title={c.name}>{p ? <img src={assetUrl(p)} alt="" /> : c.name[0]}</i>; })}{people.length > max && <em>+{people.length - max}</em>}</span>;
}

function Members({ people, max = 4 }) {
  return <span className="troop">{people.slice(0, max).map((c) => { const f = frontOf(c), s = f && ready.get(f); return f && !ready.has(f) ? null : <i key={c.id}>{s ? <img src={s.url} alt="" /> : <Shape />}</i>; })}{people.length > max && <em>+{people.length - max}</em>}</span>;
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const LIMIT = 40; // more would only slow the row down; the list below has everything

// Clans hang as banners over their people, uniforms on a rail, items on stands, lore as books.
export function CodexHall({ type, list, onOpen }) {
  const { byType, ents } = useStudio(), chars = byType.character || [];
  const people = useMemo(() => new Map(list.slice(0, LIMIT).map((e) => [e.id, castOrder(chars.filter((c) => (type === 'faction' ? arr(c.data.affiliation).includes(e.id) : type === 'uniform' ? c.data.dress === e.id || arr(c.data.uniforms).includes(e.id) : c.id === e.data.owner || arr(c.data.gear).includes(e.id))))])), [list, chars, type]);
  const shown = useMemo(() => { const l = list.slice(0, LIMIT); return type === 'faction' ? [...l].sort((a, b) => people.get(b.id).length - people.get(a.id).length) : type === 'lore' ? [...l].sort((a, b) => String(a.data.category || '~').localeCompare(String(b.data.category || '~')) || a.name.localeCompare(b.name)) : l; }, [list, people, type]);
  useStandees(type === 'faction' ? shown.flatMap((e) => people.get(e.id).slice(0, 4).map(frontOf)).filter(Boolean) : []);
  const pic = (e) => { const p = portraitOf(e); return p && <img src={assetUrl(p)} alt="" loading="lazy" draggable={false} />; };
  const kind = ['faction', 'uniform', 'lore'].includes(type) ? type : 'item';
  const one = (e, i) => {
    const c = dye(e), who = people.get(e.id), b = { key: e.id, type: 'button', onClick: () => onOpen(e.id), 'aria-label': e.name };
    const vars = { '--c': c, '--ci': inkOn(c), '--i': Math.min(i, 12) };
    if (type === 'faction') return <button {...b} className="ban" style={{ ...vars, '--t': hexOf(arr(e.data.palette)[1]) || inkOn(c) }}><span className="cloth"><span className={'crest' + (crestOf(e) ? ' own' : '')}>{pic(e) || <b>{e.name[0]}</b>}</span><strong>{e.name}</strong><small>{who.length ? count(who.length, 'member') : e.data.kind || 'No members'}</small></span><Members people={who} /></button>;
    if (type === 'uniform') return <button {...b} className="hang" style={vars}><Hook /><span className="wear">{pic(e) || <Garment e={e} />}</span><strong>{e.name}</strong><Faces people={who} /></button>;
    if (type === 'lore') return <button {...b} className="tome" title={e.data.summary || e.name} style={{ ...vars, '--c': DYES[hash(e.data.category || '') % DYES.length], '--ci': '#fff', '--h': `${200 + (hash(e.id) % 5) * 13}px`, '--w': `${44 + (hash(e.name) % 3) * 8}px` }}><span>{e.name}</span></button>;
    return <button {...b} className="stand" style={vars}><span className="show">{pic(e) || <TypeIcon type={type} size={44} />}</span><span className="plinth"><strong>{e.name}</strong><small>{e.data.kind || e.data.category || TYPES[type]?.label}</small></span><Faces people={who} max={3} /></button>;
  };
  // Books stand together by category, with the category on the shelf's edge.
  const shelves = type === 'lore' && [...new Set(shown.map((e) => e.data.category || 'Other'))].map((k) => [k, shown.filter((e) => (e.data.category || 'Other') === k)]);
  return <section className={`sp-stage hall ${kind}`} aria-label={`${TYPES[type]?.plural || ''} display`}><Row className="hall-r" label={TYPES[type]?.plural}>{shelves ? shelves.map(([k, l]) => <div key={k} className="books"><div>{l.map(one)}</div><span>{k}</span></div>) : shown.map(one)}</Row></section>;
}

// ---------- Manga and Anime ----------
// Newest work first, but only once it has something to look at.
const latest = (list) => [...list].sort((a, b) => (boardOf(b).length > 0) - (boardOf(a).length > 0) || b.updated - a.updated)[0];

function UnitText({ e, list, onPick, children }) {
  const { series, nav } = useStudio(), n = nextFor(e), at = list.indexOf(e);
  return (
    <div className="unit-t">
      <span>{[unitName(e), arcOf(series, e)?.name].filter(Boolean).join(' · ')}</span>
      <h2>{hasDefaultName(e) ? unitName(e) : e.name}</h2>
      {e.data.synopsis && <p>{plainLine(e.data.synopsis)}</p>}
      <div className="row wrap"><button className="btn lg hi" onClick={() => nav(n.view, e.id, n.sub)}>{isFinished(e) ? 'Open' : n.label}<ArrowRight size={17} /></button>{children}</div>
      {list.length > 1 && <div className="unit-n"><button disabled={!at} onClick={() => onPick(list[at - 1])} aria-label="Previous"><ChevronLeft size={16} /></button><span>{at + 1} of {list.length}</span><button disabled={at === list.length - 1} onClick={() => onPick(list[at + 1])} aria-label="Next"><ChevronRight size={16} /></button></div>}
    </div>
  );
}

function usePicked(list) {
  const [id, setId] = useState(null), order = useMemo(() => inOrder(list), [list]);
  return [order.find((e) => e.id === id) || latest(list), order, (e) => setId(e.id)];
}

function Leaf({ p, no }) {
  if (!p) return null;
  const rects = PAGE_LAYOUTS[p.layout] || PAGE_LAYOUTS['4'];
  return <>{rects.map((r, i) => { const f = p.panels?.[i]; return <i key={i} className="pan" style={{ left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%` }}><b>{f?.image ? <img src={assetUrl(f.image)} alt="" /> : f?.action && <small>{f.action}</small>}</b></i>; })}<em>{no}</em></>;
}

// The chapter in hand, as an open book to leaf through.
export function MangaBook({ list }) {
  const { ents } = useStudio(), [e, order, pick] = usePicked(list), [at, setAt] = useState({ id: null, n: 0, d: 0 });
  const pages = e.data.pages || [], leaves = [null, ...pages.map((p, i) => ({ p, no: i + 1 }))], last = Math.max(0, Math.ceil(leaves.length / 2) - 1);
  const n = at.id === e.id ? Math.min(at.n, last) : 0, turn = (d) => setAt({ id: e.id, n: Math.max(0, Math.min(last, n + d)), d });
  const cast = arr(e.data.cast).map((c) => ents[c]).filter(Boolean).map(cutout).filter(Boolean).slice(0, 2);
  const side = (x, k) => (k === 0 && n === 0 ? <div className="cover"><small>{unitName(e)}</small><strong>{hasDefaultName(e) ? '' : e.name}</strong><span>{cast.map((c) => <img key={c} src={assetUrl(c)} alt="" />)}</span></div> : x ? <Leaf {...x} /> : pages.length ? null : <Leaf p={{ layout: '3' }} />);
  return (
    <section className="sp-stage unit manga" aria-label="Chapter in progress">
      <UnitText e={e} list={order} onPick={pick} />
      <div className="book3" key={e.id}>
        <button className={'leaf l' + (at.d < 0 ? ' turn' : '')} key={`l${n}`} onClick={() => turn(-1)} disabled={!n} aria-label="Previous pages">{side(leaves[n * 2], 0)}</button>
        <button className={'leaf r' + (at.d > 0 ? ' turn' : '')} key={`r${n}`} onClick={() => turn(1)} disabled={n >= last} aria-label="Next pages">{side(leaves[n * 2 + 1], 1)}</button>
      </div>
    </section>
  );
}

const Leader = () => <svg className="leader" viewBox="0 0 320 180" aria-hidden="true"><path d="M0 90h320M160 0v180" /><circle cx="160" cy="90" r="74" /><circle cx="160" cy="90" r="62" /><path className="sweep" d="M160 90V-90A180 180 0 0 1 340 90z" /><text x="160" y="112">3</text></svg>;

// The episode in hand on a cinema screen, with its shots as a strip of film to pick from.
export function AnimeScreen({ list }) {
  const [e, order, pick] = usePicked(list), [at, setAt] = useState({ id: null, i: 0 }), [play, setPlay] = useState(() => !still()), strip = useRef();
  const shots = useMemo(() => (e.data.scenes || []).flatMap((s, si) => (s.shots || []).map((f, i) => ({ ...f, no: `${si + 1}.${i + 1}` }))), [e]);
  const i = at.id === e.id ? Math.min(at.i, Math.max(0, shots.length - 1)) : 0, f = shots[i];
  useEffect(() => {
    if (!play || shots.length < 2) return;
    const t = setTimeout(() => setAt({ id: e.id, i: (i + 1) % shots.length }), 1000 * Math.min(5, Math.max(2, +f?.duration || 3)));
    return () => clearTimeout(t);
  }, [play, i, e.id, shots.length]);
  useEffect(() => { const s = strip.current, b = s?.children[i]; if (b) s.scrollTo({ left: b.offsetLeft - s.clientWidth / 2 + b.offsetWidth / 2, behavior: still() ? 'auto' : 'smooth' }); }, [i, e.id]);
  const line = f?.dialogue?.find((d) => d.text?.trim() && !['sfx'].includes(d.kind));
  return (
    <section className={'sp-stage unit anime' + (shots.length ? '' : ' bare')} aria-label="Episode in progress">
      <UnitText e={e} list={order} onPick={pick}>{shots.length > 1 && <button className="btn lg glass" onClick={() => setPlay(!play)}>{play ? <Pause size={16} /> : <Play size={16} />}{play ? 'Pause' : 'Play'}</button>}</UnitText>
      <div className="screen">{!f ? <Leader /> : <div key={`${e.id}${i}`} className={`frame m${i % 3}`}>{f.image ? <img src={assetUrl(f.image)} alt="" /> : <div className="slate"><b>{f.no}</b><p>{f.action || f.shot}</p></div>}{line && <p className="sub"><span>{line.text}</span></p>}</div>}</div>
      {shots.length > 0 && <div className="film"><div ref={strip}>{shots.map((s, k) => <button key={s.id || k} className={k === i ? 'on' : ''} onClick={() => { setPlay(false); setAt({ id: e.id, i: k }); }} title={s.action} aria-label={`Shot ${s.no}`}>{s.image ? <img src={assetUrl(s.image)} alt="" loading="lazy" /> : <b>{s.no}</b>}</button>)}</div></div>}
    </section>
  );
}

// Before there is anything to show: the same stages, waiting.
export const BlankBook = ({ title, children }) => <section className="sp-stage unit manga"><div className="unit-t"><h2>{title}</h2><div className="row wrap">{children}</div></div><div className="book3"><span className="leaf l"><Leaf p={{ layout: '3' }} /></span><span className="leaf r"><Leaf p={{ layout: '5' }} /></span></div></section>;
export const BlankScreen = ({ title, children }) => <section className="sp-stage unit anime bare"><div className="unit-t"><h2>{title}</h2><div className="row wrap">{children}</div></div><div className="screen"><Leader /></div></section>;

// ---------- Story ----------
const GAP = 104, PAD = 62, LINE = { chapter: 92, episode: 142 };
// The whole series as a line map: arcs are the districts, chapters run on one line and episodes on the other.
export function StoryMap({ here, blank }) {
  const { series, byType, nav } = useStudio(), arcs = arcsOf(series), box = useRef(), [room, setRoom] = useState(0);
  useEffect(() => { const o = new ResizeObserver(([r]) => setRoom(r.contentRect.width)); o.observe(box.current); return () => o.disconnect(); }, [!arcs.length]);
  const units = { chapter: inOrder(byType.chapter || []), episode: inOrder(byType.episode || []) }, any = units.chapter.length + units.episode.length;
  const zones = [...arcs.map((a, i) => ({ id: a.id, name: arcName(a, i) })), { id: '', name: 'No arc yet' }].map((z) => ({ ...z, chapter: units.chapter.filter((e) => (arcOf(series, e)?.id || '') === z.id), episode: units.episode.filter((e) => (arcOf(series, e)?.id || '') === z.id) })).filter((z) => z.id || z.chapter.length || z.episode.length);
  const wide = (z, k = 1) => (Math.max(1, z.chapter.length, z.episode.length) * GAP + PAD) * k, k = Math.max(1, room / zones.reduce((a, z) => a + wide(z), 0));
  const pos = {}; let x = 0;
  for (const z of zones) { z.x = x; z.w = wide(z, k); for (const t of ['chapter', 'episode']) z[t].forEach((e, i) => { pos[e.id] = [x + (PAD / 2 + GAP * (i + 0.5)) * k, LINE[t]]; }); x += z.w; }
  if (!zones.length) return <section ref={box} className="sp-stage map blank"><svg className="lines" viewBox="0 0 900 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path className="chapter" d="M-10 92H910" /><path className="episode" d="M-10 142H910" />{[90, 210, 330, 570, 690, 810].map((c, i) => <g key={c}><circle className="chapter" cx={c} cy="92" r="9" />{i % 2 > 0 && <circle className="episode" cx={c} cy="142" r="9" />}</g>)}</svg><div className="map-t"><b>Map out the story</b><div className="row">{blank}</div></div></section>;
  const track = (t) => { const p = units[t].map((e) => pos[e.id]); if (p.length < 2) return null; return <polyline className={t} points={[...p].sort((a, b) => a[0] - b[0]).map((q) => q.join()).join(' ')} />; };
  return (
    <section ref={box} className="sp-stage map" aria-label="Story map">
      <Row label="Arcs, chapters and episodes">
        <div className="map-w" style={{ width: x }}>
          {zones.map((z, i) => <div key={z.id || 'none'} className={'zone' + (i % 2 ? ' odd' : '') + (here === z.id && z.id ? ' on' : '')} style={{ left: z.x, width: z.w }}>{z.id ? <button onClick={() => nav('story', z.id)} title={z.name}>{z.name}</button> : <span>{z.name}</span>}</div>)}
          <svg className="lines" width={x} height="200" aria-hidden="true">
            {units.episode.flatMap((e) => arr(e.data.adapts).filter((c) => pos[c]).map((c) => <path key={e.id + c} className="link" d={`M${pos[c][0]} ${pos[c][1]}L${pos[e.id][0]} ${pos[e.id][1]}`} />))}
            {any > 0 && track('chapter')}{any > 0 && track('episode')}
          </svg>
          {[...units.chapter, ...units.episode].map((e) => { const done = isFinished(e), step = currentStep(e); return (
            <button key={e.id} className={`stop ${e.type}${done ? ' done' : step.id !== 'summary' ? ' now' : ''}`} style={{ left: pos[e.id][0], top: pos[e.id][1] }} onClick={() => nav('story', e.id, 'summary')} title={`${unitName(e)}${hasDefaultName(e) ? '' : `: ${e.name}`} · ${done ? 'Finished' : step.label}`}>
              <i>{done && <Check size={11} strokeWidth={4} />}</i><span>{hasDefaultName(e) ? unitName(e) : `${e.data.number ?? ''} ${e.name}`}</span></button>); })}
        </div>
      </Row>
      <div className="map-k"><span className="chapter">Manga</span><span className="episode">Anime</span></div>
    </section>
  );
}

// ---------- Media ----------
// The newest files, laid out like prints on a light table. Sound lies there as records.
export function LightTable({ kind, list, onOpen, unused, onUnused }) {
  const [on, setOn] = useState(null), player = useRef();
  useEffect(() => () => player.current?.pause(), []);
  const listen = (a) => { player.current?.pause(); if (on === a.id) { setOn(null); return; } const p = player.current = new Audio(assetUrl(a.id)); p.onended = () => setOn(null); p.play().catch(() => setOn(null)); setOn(a.id); };
  const top = list.slice(0, kind === 'audio' ? 9 : 18), tilt = (a, n) => (hash(a.id + n) % 100) / 50 - 1;
  const rows = kind === 'audio' || top.length < 7 ? [top] : [top.filter((_, i) => i % 2 === 0), top.filter((_, i) => i % 2)];
  return (
    <section className={`sp-stage table ${kind}`} aria-label="Newest files">
      {rows.map((r, k) => <div key={k} className={'prints' + (rows.length > 1 ? '' : ' one')}>{r.map((a) => (
        <button key={a.id} style={{ '--r': `${(tilt(a, 'r') * 4).toFixed(1)}deg`, '--y': `${(tilt(a, 'y') * 9).toFixed(0)}px`, '--c': DYES[hash(a.id) % DYES.length] }} className={on === a.id ? 'on' : ''} onClick={() => (kind === 'audio' ? listen(a) : onOpen(a))} aria-label={a.name}
          onPointerEnter={(ev) => ev.currentTarget.querySelector('video')?.play().catch(() => {})} onPointerLeave={(ev) => ev.currentTarget.querySelector('video')?.pause()}>
          {kind === 'image' ? <img src={assetUrl(a.id)} alt="" loading="lazy" /> : kind === 'video' ? <video src={assetUrl(a.id)} muted loop playsInline preload="metadata" /> : <span className="disc"><i>{on === a.id ? <Pause size={18} /> : <Play size={18} />}</i></span>}
          {kind === 'audio' && <small className="ell">{a.name}</small>}
        </button>))}</div>)}
      <div className="table-n"><b>{count(list.length, { image: 'image', video: 'clip', audio: 'sound' }[kind])}</b>{unused > 0 && <button onClick={onUnused}>{unused} not used</button>}</div>
    </section>
  );
}

// ---------- Settings ----------
const JOBS = [['Assistant', Sparkles], ['Writing', PenLine], ['Images', ImageIcon], ['Video', Clapperboard], ['Audio', AudioLines]];
// What does which job: every kind of work, wired to the connection that does it.
export function SignalBoard({ settings, onJob, onSource }) {
  const [routes, setRoutes] = useState({});
  const jobs = useMemo(() => JOBS.map(([g, Icon]) => ({ g, Icon, t: Object.entries(settings.tasks).find(([, i]) => i.group === g)?.[0] })).filter((j) => j.t), [settings.tasks]);
  useEffect(() => { let on = true; Promise.all(jobs.map((j) => api.get(`/route/${j.t}`).then((r) => [j.g, r]).catch(() => [j.g, null]))).then((r) => on && setRoutes(Object.fromEntries(r))); return () => { on = false; }; }, [jobs, settings.providers, settings.routing]);
  const from = Object.entries(settings.providers).filter(([id]) => ['chatgpt', 'openrouter'].includes(id)), at = (i, n) => ((i + 0.5) / n) * 100;
  return (
    <section className="sp-stage board3" aria-label="What runs what">
      <div className="ends">{from.map(([id, p]) => <button key={id} className={p.connected ? 'live' : ''} onClick={onSource}><i /><span><b>{p.name}</b><small>{p.connected ? 'Connected' : 'Not connected'}</small></span></button>)}</div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{jobs.map((j, i) => { const k = from.findIndex(([id]) => id === routes[j.g]?.provider), b = at(i, jobs.length); return k < 0 ? <path key={j.g} className="off" d={`M62 ${b}H100`} /> : <g key={j.g} className={`p${k}`}><path d={`M0 ${at(k, from.length)}C50 ${at(k, from.length)} 50 ${b} 100 ${b}`} /><path className="flow" style={{ animationDelay: `${-i * 0.7}s` }} d={`M0 ${at(k, from.length)}C50 ${at(k, from.length)} 50 ${b} 100 ${b}`} /></g>; })}</svg>
      <div className="ends jobs">{jobs.map(({ g, Icon }) => { const r = routes[g]; return <button key={g} className={r ? 'live' : ''} onClick={() => (r ? onJob(g) : onSource())}><Icon size={18} /><span><b>{g}</b><small className="ell">{r ? r.model : 'Needs a connection'}</small></span></button>; })}</div>
    </section>
  );
}
