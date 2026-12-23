// The "/" menu, shared by plain text boxes and the story editor: writing blocks (editor only),
// then characters, items, abilities, places… by name.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { User, Swords, Zap, Sparkles, Shirt, MapPin, Flag, Globe, ScrollText, Flame, PawPrint, ChevronRight, ChevronLeft } from 'lucide-react';
import { COMMANDS, mentionables, matchCommands, searchMentions } from '@shared/mentions.js';
import { useStudio } from '../lib/store.jsx';

const ICON = { character: User, item: Swords, ability: Zap, form: Sparkles, outfit: Shirt, uniform: Shirt, location: MapPin, faction: Flag, world: Globe, lore: ScrollText, power: Flame, creature: PawPrint };
export const RefIcon = ({ id, size = 14 }) => { const I = ICON[id] || User; return <I size={size} />; };
const ic = (id) => <RefIcon id={id} />;

// The "/token" at the end of the text before the caret, if any.
export function tokenAt(before) {
  const i = before.lastIndexOf('/');
  if (i < 0 || (i > 0 && !/\s|[([{"'“]/.test(before[i - 1]))) return null;
  const q = before.slice(i + 1);
  if (/[\n/]/.test(q) || q.length > 32 || /\s\s/.test(q)) return null;
  return { start: i, q };
}

// token: { start, q } or null. where(): screen position { x, y, h } of the token. insert(name) and focus() act on the text.
// blocks: [{ id, label, icon, alias, run }], offered before the references.
export function useSlash({ token, clear, where, insert, focus, blocks }) {
  const { ents } = useStudio();
  const [cmd, setCmd] = useState(null); // chosen command: search box mode
  const [q2, setQ2] = useState('');
  const [hi, setHi] = useState(0);
  const [shut, setShut] = useState(-1); // start index the user dismissed
  const box = useRef();
  const all = useMemo(() => mentionables(ents), [ents]);
  const live = !!token && token.start !== shut;
  const start = token?.start, q = token?.q;
  useEffect(() => { setCmd(null); setQ2(''); if (start === undefined) setShut(-1); }, [start]);
  useEffect(() => setHi(0), [start, q]);

  const items = useMemo(() => {
    if (!live) return [];
    if (cmd) return searchMentions(all, q2, cmd.id).slice(0, 60).map((m) => ({ kind: 'ref', key: m.key, m }));
    const s = q.trim().toLowerCase();
    const own = (blocks || []).filter((b) => !s || [b.label, ...(b.alias || [])].some((w) => w.toLowerCase().startsWith(s))).map((b) => ({ kind: 'block', key: 'b' + b.id, b }));
    const cmds = matchCommands(q).map((c) => ({ kind: 'cmd', key: 'c' + c.id, c }));
    const refs = s ? searchMentions(all, q).slice(0, 30).map((m) => ({ kind: 'ref', key: m.key, m })) : [];
    return [...own, ...cmds, ...refs];
  }, [live, cmd, q2, q, all, blocks]);
  const open = live && (!!cmd || items.length > 0);
  useEffect(() => { box.current?.querySelector('button.hi')?.scrollIntoView({ block: 'nearest' }); }, [hi]);

  const choose = (it) => { if (!it) return; if (it.kind === 'cmd') { setCmd(it.c); setQ2(''); setHi(0); } else if (it.kind === 'block') it.b.run(); else insert(it.m.name); };
  // Returns true when the key was for the menu.
  const keys = (e) => {
    if (!open) return false;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, items.length - 1)); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); return true; }
    if ((e.key === 'Enter' || e.key === 'Tab') && items.length) { e.preventDefault(); e.stopPropagation(); choose(items[hi]); return true; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (cmd) { setCmd(null); focus(); } else setShut(token.start); return true; }
    return false;
  };
  // Close when focus goes anywhere but the menu.
  const left = () => setTimeout(() => { if (!document.activeElement?.closest?.('.slash-menu')) clear(); });

  const pos = open ? where() : null, W = 300;
  const under = pos ? innerHeight - pos.y - pos.h - 12 : 0, below = under > 330 || under > (pos?.y || 0) - 12;
  const at = pos && { left: Math.max(8, Math.min(pos.x, innerWidth - W - 8)), ...(below ? { top: pos.y + pos.h + 4 } : { bottom: innerHeight - pos.y + 4 }), width: W, maxHeight: Math.min(400, below ? under : pos.y - 12) };
  const group = (it) => (cmd ? '' : it.kind === 'block' ? 'Write' : it.kind === 'ref' || blocks ? 'Insert' : '');
  const menu = at && createPortal(
    <div ref={box} className="menu slash-menu" style={{ ...at, position: 'fixed' }} onMouseDown={(e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }}>
      {cmd && <>
        <div className="slash-h"><button className="icon-btn" onClick={() => { setCmd(null); focus(); }} aria-label="Back"><ChevronLeft size={14} /></button>{ic(cmd.id)}<b>{cmd.label}</b></div>
        <input autoFocus className="inp" placeholder="Search…" value={q2} onChange={(e) => { setQ2(e.target.value); setHi(0); }} onKeyDown={keys} onBlur={left} />
      </>}
      {items.map((it, k) => (
        <Fragment key={it.key}>
          {group(it) && (!k || group(items[k - 1]) !== group(it)) && <div className="menu-group">{group(it)}</div>}
          <button className={k === hi ? 'hi' : ''} onMouseMove={() => setHi(k)} onClick={() => choose(it)}>
            {it.kind === 'cmd' ? <>{ic(it.c.id)}<span style={{ flex: 1 }}>{it.c.label}</span><ChevronRight size={14} className="mute" /></>
              : it.kind === 'block' ? <><it.b.icon size={14} /><span style={{ flex: 1 }}>{it.b.label}</span>{it.b.hint && <span className="mute small">{it.b.hint}</span>}</>
              : <>{ic(it.m.cmd)}<span style={{ flex: 1 }}>{it.m.name}</span>{(it.m.owner || !cmd) && <span className="mute small">{it.m.owner || COMMANDS.find((c) => c.id === it.m.cmd).label}</span>}</>}
          </button>
        </Fragment>
      ))}
      {!items.length && <div className="mute small" style={{ padding: 10 }}>No matches</div>}
    </div>, document.body);
  return { open, picking: !!cmd, keys, menu, left };
}
