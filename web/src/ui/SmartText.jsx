// Text box with "/" references: type "/" to pick a character, item, ability, place… and insert its name in line.
import { useLayoutEffect, useRef, useState } from 'react';
import { tokenAt, useSlash } from './Slash.jsx';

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

export function SmartText({ value, onChange, className = 'ta', rows = 1, style, onKeyDown, onBlur, inputRef, ...p }) {
  const ref = useRef();
  const [tok, setTok] = useState(null); // { start, q }

  useLayoutEffect(() => { const t = ref.current; if (!t) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }, [value]);

  const sync = (t) => setTok(tokenAt(t.value.slice(0, t.selectionStart)));
  const insert = (name) => {
    const t = ref.current, v = String(value || '');
    const end = t ? Math.max(t.selectionStart, tok.start + 1 + tok.q.length) : tok.start + 1 + tok.q.length;
    const after = v.slice(end);
    const text = name + (/^[\s.,!?;:)]/.test(after) ? '' : ' ');
    onChange(v.slice(0, tok.start) + text + after);
    const at = tok.start + text.length;
    setTok(null);
    requestAnimationFrame(() => { const x = ref.current; if (x) { x.focus(); x.setSelectionRange(at, at); } });
  };
  const slash = useSlash({ token: tok, clear: () => setTok(null), insert, focus: () => ref.current?.focus(), where: () => ref.current && caretXY(ref.current, tok.start) });

  return (
    <>
      <textarea ref={(el) => { ref.current = el; if (inputRef) inputRef.current = el; }} rows={rows} className={className} value={value || ''}
        style={style}
        onChange={(e) => { onChange(e.target.value); sync(e.target); }}
        onSelect={(e) => { if (!slash.picking) sync(e.target); }}
        onKeyDown={(e) => { if (!slash.picking && slash.keys(e)) return; onKeyDown?.(e); }}
        onBlur={(e) => { onBlur?.(e); slash.left(); }}
        {...p} />
      {slash.menu}
    </>
  );
}
