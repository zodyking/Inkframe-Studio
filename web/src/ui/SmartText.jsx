// Text box with "/" references: type "/" to pick a character, item, ability, place… and insert its name in line.
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { User, Swords, Zap, Sparkles, Shirt, MapPin, Flag, Globe, ScrollText, ChevronRight, ChevronLeft } from 'lucide-react';
import { COMMANDS, mentionables, matchCommands, searchMentions } from '@shared/mentions.js';
import { useStudio } from '../lib/store.jsx';

const ICON = { character: User, item: Swords, ability: Zap, form: Sparkles, outfit: Shirt, uniform: Shirt, location: MapPin, faction: Flag, world: Globe, lore: ScrollText };
const ic = (id) => { const I = ICON[id] || User; return <I size={14} />; };

// Screen position of a caret index inside a textarea (mirror element).
function caretXY(ta, pos) {
  const cs = getComputedStyle(ta);
  const m = document.createElement('div');
  for (const k of ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'wordSpacing', 'tabSize']) m.style[k] = cs[k];
  Object.assign(m.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', top: '0', left: '-9999px' });
  m.textContent = ta.value.slice(0, pos);
  const s = document.createElement('span'); s.textContent = '\u200b'; m.appendChild(s);
  document.body.appendChild(m);
  const r = ta.getBoundingClientRect();
  const x = r.left + s.offsetLeft - ta.scrollLeft, y = r.top + s.offsetTop - ta.scrollTop, h = s.offsetHeight || parseFloat(cs.lineHeight) || 20;
  m.remove();
  return { x, y, h };
}

// The "/token" just before the caret, if any.
function tokenAt(v, caret) {
  const before = v.slice(0, caret);
  const i = before.lastIndexOf('/');
  if (i < 0 || (i > 0 && !/\s|[([{"'“]/.test(before[i - 1]))) return null;
  const q = before.slice(i + 1);
  if (/[\n/]/.test(q) || q.length > 32 || /\s\s/.test(q)) return null;
  return { start: i, q };
}

export function SmartText({ value, onChange, className = 'ta', rows = 1, style, onKeyDown, onBlur, inputRef, ...p }) {
  const { ents } = useStudio();
  const ref = useRef();
  const [tok, setTok] = useState(null); // { start, q }
  const [cmd, setCmd] = useState(null); // chosen command: search box mode
  const [q2, setQ2] = useState('');
  const [hi, setHi] = useState(0);
  const [shut, setShut] = useState(-1); // start index the user dismissed
  const all = useMemo(() => mentionables(ents), [ents]);

  useLayoutEffect(() => { const t = ref.current; if (!t) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }, [value]);

  const live = !!tok && tok.start !== shut;
  const items = useMemo(() => {
    if (!live) return [];
    if (cmd) return searchMentions(all, q2, cmd.id).slice(0, 60).map((m) => ({ kind: 'ref', m }));
    const cmds = matchCommands(tok.q).map((c) => ({ kind: 'cmd', c }));
    const refs = tok.q.trim() ? searchMentions(all, tok.q).slice(0, 30).map((m) => ({ kind: 'ref', m })) : [];
    return [...cmds, ...refs];
  }, [live, cmd, q2, tok, all]);
  const open = live && (!!cmd || items.length > 0);

  const close = () => { if (tok) setShut(tok.start); setCmd(null); setQ2(''); setHi(0); };
  const sync = (t) => { const k = tokenAt(t.value, t.selectionStart); setTok(k); if (!k || k.start !== tok?.start) { setCmd(null); setQ2(''); } setHi(0); };

  const insert = (m) => {
    const t = ref.current, v = String(value || '');
    const end = t ? Math.max(t.selectionStart, tok.start + 1 + tok.q.length) : tok.start + 1 + tok.q.length;
    const after = v.slice(end);
    const text = m.name + (/^[\s.,!?;:)]/.test(after) ? '' : ' ');
    const next = v.slice(0, tok.start) + text + after;
    onChange(next);
    const at = tok.start + text.length;
    setTok(null); setCmd(null); setQ2(''); setHi(0);
    requestAnimationFrame(() => { const x = ref.current; if (x) { x.focus(); x.setSelectionRange(at, at); } });
  };
  const choose = (it) => { if (!it) return; if (it.kind === 'cmd') { setCmd(it.c); setQ2(''); setHi(0); } else insert(it.m); };

  const keys = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, items.length - 1)); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); return true; }
    if ((e.key === 'Enter' || e.key === 'Tab') && items.length) { e.preventDefault(); e.stopPropagation(); choose(items[hi]); return true; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (cmd) { setCmd(null); ref.current?.focus(); } else close(); return true; }
    return false;
  };

  const pos = open && ref.current ? caretXY(ref.current, tok.start) : null;
  const W = 300;
  const below = pos && pos.y + pos.h + 330 < innerHeight;
  const box = pos && { left: Math.max(8, Math.min(pos.x, innerWidth - W - 8)), ...(below ? { top: pos.y + pos.h + 4 } : { bottom: innerHeight - pos.y + 4 }), width: W };

  return (
    <>
      <textarea ref={(el) => { ref.current = el; if (inputRef) inputRef.current = el; }} rows={rows} className={className} value={value || ''}
        style={style}
        onChange={(e) => { onChange(e.target.value); sync(e.target); }}
        onSelect={(e) => { if (!cmd) sync(e.target); }}
        onKeyDown={(e) => { if (open && !cmd && keys(e)) return; onKeyDown?.(e); }}
        onBlur={(e) => { onBlur?.(e); setTimeout(() => { if (!document.activeElement?.closest?.('.slash-menu')) { setTok(null); setCmd(null); } }); }}
        {...p} />
      {open && box && createPortal(
        <div className="menu slash-menu" style={{ ...box, position: 'fixed' }} onMouseDown={(e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }}>
          {cmd && <>
            <div className="slash-h"><button className="icon-btn" onClick={() => { setCmd(null); ref.current?.focus(); }} aria-label="Back"><ChevronLeft size={14} /></button>{ic(cmd.id)}<b>{cmd.label}</b></div>
            <input autoFocus className="inp" placeholder="Search…" value={q2} onChange={(e) => { setQ2(e.target.value); setHi(0); }} onKeyDown={keys}
              onBlur={() => setTimeout(() => { if (!document.activeElement?.closest?.('.slash-menu') && document.activeElement !== ref.current) { setTok(null); setCmd(null); } })} />
          </>}
          {items.map((it, k) => (
            <Fragment key={it.kind === 'cmd' ? 'c' + it.c.id : it.m.key}>
              {!cmd && it.kind === 'ref' && items[k - 1]?.kind !== 'ref' && <div className="menu-group">Insert</div>}
              <button className={k === hi ? 'hi' : ''} onMouseEnter={() => setHi(k)} onClick={() => choose(it)}>
                {it.kind === 'cmd'
                  ? <>{ic(it.c.id)}<span style={{ flex: 1 }}>{it.c.label}</span><ChevronRight size={14} className="mute" /></>
                  : <>{ic(it.m.cmd)}<span style={{ flex: 1 }}>{it.m.name}</span>{(it.m.owner || !cmd) && <span className="mute small">{it.m.owner || COMMANDS.find((c) => c.id === it.m.cmd).label}</span>}</>}
              </button>
            </Fragment>
          ))}
          {!items.length && <div className="mute small" style={{ padding: 10 }}>No matches</div>}
        </div>, document.body)}
    </>
  );
}
