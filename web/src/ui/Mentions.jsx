// Names in the text: the card that opens over one, and the row above a page with everyone and everything in it.
import './mentions.css';
import { createContext, useCallback, useContext, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, ArrowDown, Plus } from 'lucide-react';
import { COMMANDS, mentionables, presence } from '@shared/mentions.js';
import { TYPES, fieldsOf, isEmpty } from '@shared/schema.js';
import { lockedOf } from '@shared/palette.js';
import { placeArt } from '@shared/world.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { useMarker } from '../lib/marks.js';
import { portraitOf, Value } from '../views/Record.jsx';
import { Row } from './Showpiece.jsx';
import { viewFor } from './fields.jsx';
import { Picker, useMenu } from './kit.jsx';
import { RefIcon } from './Slash.jsx';

const cmdOf = (id) => COMMANDS.find((c) => c.id === id);
const picOf = (m) => (m.it ? [].concat(m.it.image || []).find((x) => x?.asset)?.asset : m.cmd === 'location' ? placeArt(m.e) : portraitOf(m.e));
const Blank = ({ m, size }) => (m.cmd === 'character' ? <strong>{[...m.name][0]}</strong> : <RefIcon id={m.cmd} size={size} />);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A name's record as it is now, by the key its highlight carries.
const useRefs = () => { const { ents } = useStudio(); return useMemo(() => new Map(mentionables(ents).map((m) => [m.key, m])), [ents]); };

// Goes to the next place a name stands on the page, starting over after the last.
const steps = { key: null, i: -1 };
function jump(root, key) {
  const all = [...root.querySelectorAll('.st-doc [data-nm]')].filter((x) => x.dataset.nm === key); if (!all.length) return;
  steps.i = steps.key === key ? (steps.i + 1) % all.length : 0; steps.key = key;
  const el = all[steps.i];
  el.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
  el.animate([{ boxShadow: '0 0 0 3px var(--acc)' }, { boxShadow: '0 0 0 3px var(--acc)', offset: 0.7 }, { boxShadow: '0 0 0 3px transparent' }], 1600);
}

// ---------- The card ----------
const SKIP = new Set(['aliases', 'pronunciation', 'status', 'gender', 'summary', 'kind', 'role', 'category', 'birthday', 'height', 'epithet']);
function facts(m) {
  if (m.it) {
    const type = m.e.type, list = fieldsOf(type).find((f) => f.k === cmdOf(m.cmd).sub)?.of || [];
    return list.filter((f) => ['text', 'select'].includes(f.t) && f.k !== 'name' && !isEmpty(m.it[f.k])).map((f) => [f.label, m.it[f.k]]);
  }
  return fieldsOf(m.e.type).filter((f) => ['text', 'select', 'ref', 'refs', 'tags'].includes(f.t) && !SKIP.has(f.k) && !isEmpty(m.e.data[f.k])).map((f) => [f.label, <Value f={f} v={m.e.data[f.k]} />]);
}
function Card({ m, spot, n, onNext, onEnter, onLeave, onClose }) {
  const { ents, nav } = useStudio(), box = useRef(), [at, setAt] = useState(null), d = m.it || m.e.data, pic = picOf(m), c = cmdOf(m.cmd);
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = box.current, below = spot.bottom + 8 + h < innerHeight || spot.top < h + 16;
    setAt({ left: Math.max(8, Math.min(spot.left - 12, innerWidth - w - 8)), top: Math.max(8, below ? Math.min(spot.bottom + 8, innerHeight - h - 8) : spot.top - h - 8) });
  }, [m.key, spot]);
  const kind = m.it ? `${c.label} · ${m.owner}` : [m.e.data.role || m.e.data.kind || m.e.data.category || TYPES[m.e.type].label, m.e.data.epithet].filter(Boolean).join(' · ');
  const text = m.it ? ['description', 'appearance', 'effects', 'visual'].map((k) => m.it[k]).find(Boolean) : d.summary || d.concept || d.description;
  const ties = m.cmd === 'character' ? (d.relations || []).filter((r) => r?.is && ents[r.target]).slice(0, 2).map((r) => `${r.is} of ${ents[r.target].name}`) : [];
  const moves = m.cmd === 'character' ? (d.abilities || []).map((a) => a?.name).filter(Boolean).slice(0, 3) : [];
  return createPortal(
    <div ref={box} className={`nmc k-${m.cmd}${m.cmd === 'location' ? ' wide' : ''}`} style={at || { visibility: 'hidden' }} role="dialog" aria-label={m.name} onPointerEnter={onEnter} onPointerLeave={onLeave}>
      <div className="nmc-p">{pic ? <img src={assetUrl(pic)} alt="" /> : <Blank m={m} size={34} />}</div>
      <div className="nmc-b">
        <span className="nmc-k">{kind}</span>
        <h3>{m.name}</h3>
        {m.cmd === 'character' && lockedOf(d).length > 0 && <div className="nmc-c">{lockedOf(d).slice(0, 7).map((x, i) => <i key={i} style={{ background: x.hex }} title={[x.part, x.name].filter(Boolean).join(': ')} />)}</div>}
        {text && <p>{text}</p>}
        <dl>{[...facts(m).slice(0, 3), ...(ties.length ? [['Ties', ties.join(', ')]] : []), ...(moves.length ? [['Abilities', moves.join(', ')]] : [])].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="row"><button className="btn sm" onClick={() => { onClose(); nav(viewFor(m.e.type), m.e.id); }}>Open<ArrowRight size={14} /></button>{n > 1 && <button className="btn sm ghost" onClick={onNext}><ArrowDown size={14} />Next mention</button>}</div>
      </div>
    </div>, document.body);
}

const Layer = createContext({ go() {} });

// Wraps a page of writing. Resting on any highlighted name inside opens its card.
export function NameLayer({ className, children }) {
  const refs = useRefs(), root = useRef(), [open, setOpen] = useState(null), timer = useRef(), over = useRef(null), was = useRef('');
  const stop = () => clearTimeout(timer.current);
  const close = useCallback(() => { stop(); over.current = null; setOpen(null); }, []);
  const later = () => { stop(); timer.current = setTimeout(close, 220); };
  useEffect(() => stop, []);
  useEffect(() => {
    if (!open) return;
    const key = (e) => { if (e.key === 'Escape' || !e.ctrlKey && !e.metaKey && e.key.length === 1) close(); }, away = (e) => { if (!e.target.closest?.('.nmc')) close(); };
    addEventListener('keydown', key, true); addEventListener('mousedown', away, true); addEventListener('scroll', away, true);
    return () => { removeEventListener('keydown', key, true); removeEventListener('mousedown', away, true); removeEventListener('scroll', away, true); };
  }, [open]);
  const move = (e) => {
    // The page moving under a resting pointer, as it does while typing, is not a visit.
    const here = `${e.clientX},${e.clientY}`; if (e.buttons || here === was.current) return; was.current = here;
    const inside = (r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    // In a plain text box the highlights lie behind the text and never see the pointer themselves.
    const el = e.target.tagName === 'TEXTAREA' ? [...(e.target.parentElement.querySelectorAll('.nm-back [data-nm]') || [])].find((x) => [...x.getClientRects()].some(inside)) : e.target.closest('[data-nm]');
    if (el === over.current) return;
    if (!el) { over.current = null; return later(); }
    stop(); over.current = el;
    const key = el.dataset.nm, spot = [...el.getClientRects()].find(inside) || el.getBoundingClientRect();
    timer.current = setTimeout(() => setOpen({ key, spot }), open ? 90 : 260);
  };
  const go = useCallback((key) => { close(); jump(root.current, key); }, []);
  const ctx = useMemo(() => ({ go }), [go]), m = open && refs.get(open.key);
  const n = m ? [...root.current.querySelectorAll('.st-doc [data-nm]')].filter((x) => x.dataset.nm === m.key).length : 0;
  return <Layer.Provider value={ctx}><div ref={root} className={className} onMouseMove={move} onMouseDown={stop} onKeyDown={stop} onMouseLeave={() => { over.current = null; later(); }}>{children}</div>
    {m && <Card m={m} spot={open.spot} n={n} onEnter={stop} onLeave={later} onClose={close} onNext={() => go(m.key)} />}</Layer.Provider>;
}

// ---------- The row above the page ----------
const track = (at) => [...new Set(at.map((x) => Math.round(x * 96) + 2))].map((x) => `M${x} 0V6`).join('');
function Tile({ m, at, n, onClick, title }) {
  const pic = picOf(m);
  return <button type="button" className={`nt k-${m.cmd}${at ? '' : ' off'}`} data-nm={m.key} onClick={onClick} aria-label={title}>
    <span className="nt-p">{pic ? <img src={assetUrl(pic)} alt="" loading="lazy" draggable={false} /> : <Blank m={m} size={28} />}{at ? n > 1 && <em>{n}</em> : <em className="add"><Plus size={13} strokeWidth={3} /></em>}</span>
    {at && <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><path d={track(at)} /></svg>}
    <b title={m.name}>{m.name}</b>
  </button>;
}

// segs: the text in order, see presence(). expected: records that belong here and may still be missing. api: the editor to insert into.
export function InText({ label, segs, expected = [], api }) {
  const { ents } = useStudio(), mark = useMarker(), { go } = useContext(Layer), add = useMenu();
  const late = useDeferredValue(segs), found = useMemo(() => presence(late, mark, ents), [late, mark, ents]);
  const here = new Set(found.map((f) => f.key)), missing = expected.filter((id) => ents[id] && !here.has(id)).slice(0, 12);
  const items = useMemo(() => (add.anchor ? COMMANDS.flatMap((c) => mentionables(ents).filter((m) => m.cmd === c.id).map((m) => ({ id: m.key, label: m.name, group: c.label, hint: m.owner, name: m.name }))) : []), [add.anchor, ents]);
  if (!found.length && !missing.length) return null;
  const put = (name) => api.current?.insert(name);
  const groups = [found.filter((f) => f.m.cmd === 'character'), found.filter((f) => f.m.cmd === 'location'), found.filter((f) => !['character', 'location'].includes(f.m.cmd))].filter((l) => l.length);
  return (
    <section className="intext" aria-label={label}>
      <div className="intext-h"><h2>{label}</h2><button className="btn sm ghost" onMouseDown={(e) => e.preventDefault()} onClick={add.open}><Plus size={14} />Insert</button></div>
      <div className="intext-r"><Row label={label}>
        {groups.map((l, i) => <div key={i} className="nt-g">{l.slice(0, 40).map((f) => <Tile key={f.key} {...f} onClick={() => go(f.key)} title={`${f.m.name}, go to next mention`} />)}</div>)}
        {missing.length > 0 && <div className="nt-g off"><span>Not in yet</span>{missing.map((id) => { const e = ents[id]; return <Tile key={id} m={{ key: id, cmd: e.type, name: e.name, e }} onClick={() => put(e.name)} title={`Insert ${e.name}`} />; })}</div>}
      </Row></div>
      {add.anchor && <Picker anchor={add.anchor} onClose={add.close} width={280} limit={80} items={items} onPick={(x) => put(x.name)} />}
    </section>
  );
}
