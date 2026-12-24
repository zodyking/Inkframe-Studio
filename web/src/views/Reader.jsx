// Read a chapter as a book: pages that turn, zoom, and the project's reading order.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize, Minimize, BookOpen, File } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { MangaPage, OrderPicker } from '../ui/MangaPage.jsx';
import { PAGE, orderOf, spreads } from '@shared/pages.js';
import { inOrder, unitName, hasDefaultName } from '@shared/story.js';

const RATIO = PAGE.w / PAGE.h, MAX = 5, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export default function MangaReader({ e }) {
  const { series, byType, nav } = useStudio();
  const pages = e.data.pages || [], order = orderOf(series, e), rtl = order === 'rtl', scroll = order === 'scroll';
  const memo = `ink.read.${e.id}`, [page, setPage] = useState(() => clamp(+localStorage.getItem(memo) || 0, 0, Math.max(0, pages.length - 1)));
  const [pair, setPair] = useState(() => localStorage.getItem('ink.read.pair') !== '0'), [view, setView] = useState({ z: 1, x: 0, y: 0 }), [full, setFull] = useState(false);
  const root = useRef();
  const next = useMemo(() => { const l = inOrder(byType.chapter || []); return l.slice(l.findIndex((c) => c.id === e.id) + 1).find((c) => c.data.pages?.length); }, [byType.chapter, e.id]);
  useEffect(() => { try { localStorage.setItem(memo, page); } catch { /* storage is full */ } }, [page]);
  useEffect(() => { const f = () => setFull(!!root.current && document.fullscreenElement === root.current); document.addEventListener('fullscreenchange', f); return () => { document.removeEventListener('fullscreenchange', f); if (document.fullscreenElement && document.fullscreenElement !== document.documentElement) document.exitFullscreen().catch(() => {}); }; }, []);
  useEffect(() => { root.current?.focus(); }, []);
  const close = () => nav('manga', e.id, 'board', true);
  const screen = () => (document.fullscreenElement === root.current ? document.exitFullscreen() : root.current.requestFullscreen()).catch(() => {});
  // Zoom around a point of the stage, measured from its middle.
  const zoom = useCallback((to, at = { x: 0, y: 0 }) => setView((v) => { const z = clamp(typeof to === 'function' ? to(v.z) : to, 1, MAX), k = z / v.z; return z === 1 ? { z, x: 0, y: 0 } : { z, x: at.x - (at.x - v.x) * k, y: at.y - (at.y - v.y) * k }; }), []);
  const book = useRef(null); // what the open book can do: turn(±1), go(page)
  const keys = (ev) => {
    if (ev.altKey || ev.metaKey || (ev.ctrlKey && !['+', '=', '-', '0'].includes(ev.key)) || document.querySelector('.menu') || (ev.target.matches('input') && ev.key.startsWith('Arrow'))) return;
    const k = ev.key, on = (f) => { ev.preventDefault(); ev.stopPropagation(); f(); };
    if (k === 'Escape') return on(close);
    if (k === '+' || k === '=') return on(() => zoom((z) => z * 1.25));
    if (k === '-') return on(() => zoom((z) => z / 1.25));
    if (k === '0') return on(() => zoom(1));
    if (k === 'f') return on(screen);
    if (k === 'Home') return on(() => book.current?.go(0));
    if (k === 'End') return on(() => book.current?.go(pages.length - 1));
    if (scroll) return;
    if (k === 'ArrowRight') return on(() => book.current?.turn(rtl ? -1 : 1));
    if (k === 'ArrowLeft') return on(() => book.current?.turn(rtl ? 1 : -1));
    if ((k === ' ' && !ev.target.matches('button')) || k === 'PageDown' || k === 'ArrowDown') return on(() => book.current?.turn(ev.shiftKey ? -1 : 1));
    if (k === 'PageUp' || k === 'ArrowUp') return on(() => book.current?.turn(-1));
  };
  // On the window: focus can be anywhere, such as nowhere after a menu closes.
  const press = useRef(); press.current = keys;
  useEffect(() => { const f = (ev) => press.current(ev); addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true); }, []);
  const [shown, setShown] = useState([page]);
  const props = { e, pages, rtl, page, setPage, view, setView, zoom, book, setShown };
  const last = shown.at(-1) >= pages.length - 1;
  return (
    <div className="mr" ref={root} tabIndex={-1} style={{ outline: 'none' }} role="dialog" aria-label={`Read ${e.name}`} onClick={(ev) => { if (ev.detail && !ev.target.closest('.menu')) root.current?.focus(); /* so Space turns the page after a click */ }}>
      <div className="mr-top">
        <button className="mr-b" onClick={close} aria-label="Close the reader"><ArrowLeft size={18} /></button>
        <h1>{hasDefaultName(e) ? unitName(e) : `${unitName(e)}: ${e.name}`}</h1><span className="sp" />
        <OrderPicker className="mr-b" />
        {!scroll && <div className="row hide" style={{ gap: 2 }}>{[[true, BookOpen, 'Two pages'], [false, File, 'One page']].map(([v, Icon, label]) => <button key={label} className={'mr-b' + (pair === v ? ' on' : '')} aria-pressed={pair === v} title={label} aria-label={label} onClick={() => { setPair(v); localStorage.setItem('ink.read.pair', v ? '1' : '0'); }}><Icon size={17} /></button>)}</div>}
        <div className="mr-zoom"><button className="mr-b" onClick={() => zoom((z) => z / 1.25)} disabled={view.z <= 1} aria-label="Zoom out"><ZoomOut size={17} /></button><output>{Math.round(view.z * 100)}%</output><button className="mr-b" onClick={() => zoom((z) => z * 1.25)} disabled={view.z >= MAX} aria-label="Zoom in"><ZoomIn size={17} /></button></div>
        <button className="mr-b hide" onClick={screen} aria-label={full ? 'Leave full screen' : 'Full screen'}>{full ? <Minimize size={17} /> : <Maximize size={17} />}</button>
      </div>
      {scroll ? <Strip {...props} /> : <Book {...props} pair={pair} />}
      <div className="mr-foot">
        <span className="small">{shown.length > 1 ? `Pages ${shown[0] + 1} and ${shown[1] + 1}` : `Page ${shown[0] + 1}`} of {pages.length}</span>
        <input type="range" min="0" max={Math.max(0, pages.length - 1)} value={page} dir={rtl ? 'rtl' : 'ltr'} aria-label="Page" onChange={(ev) => book.current?.go(+ev.target.value)} />
        {last && next && <button className="mr-b next" onClick={() => nav('manga', next.id, 'read', true)}>Next chapter</button>}
      </div>
    </div>
  );
}

function useSize() {
  const ref = useRef(), [size, setSize] = useState(null);
  useLayoutEffect(() => { const f = () => setSize({ w: ref.current.clientWidth, h: ref.current.clientHeight }); f(); const ro = new ResizeObserver(f); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  return [ref, size];
}

function Book({ e, pages, rtl, page, setPage, pair: wanted, view, setView, zoom, book, setShown }) {
  const [stage, size] = useSize(), pair = wanted && (!size || size.w > size.h * 0.95);
  // One sheet per step: two sides when lying open, one page at a time otherwise.
  const sheets = useMemo(() => (pair ? spreads(pages.length) : pages.map((_, i) => [i])), [pair, pages.length]);
  const at = Math.max(0, sheets.findIndex((s) => s.includes(page)));
  const [turn, setTurn] = useState(null), anim = useRef(0), live = useRef(); // turn: { dir, t 0..1 }
  live.current = { at, sheets, turn, view };
  const open = (i) => setPage(sheets[i].find((x) => x != null) ?? 0);
  useEffect(() => { setShown(sheets[at]?.filter((x) => x != null) || [0]); }, [at, sheets]);
  useEffect(() => () => cancelAnimationFrame(anim.current), []);
  useEffect(() => { cancelAnimationFrame(anim.current); setTurn(null); }, [rtl, pair]);
  const run = (dir, from, to) => {
    cancelAnimationFrame(anim.current);
    const end = () => { setTurn(null); if (to) open(live.current.at + dir); };
    if (still()) return end();
    const t0 = performance.now(), ms = 560 * Math.abs(to - from) + 60;
    const step = (now) => { const k = clamp((now - t0) / ms, 0, 1); if (k === 1) return end(); setTurn({ dir, t: from + (to - from) * ease(k) }); anim.current = requestAnimationFrame(step); };
    setTurn({ dir, t: from }); anim.current = requestAnimationFrame(step);
  };
  const can = (dir) => live.current.at + dir >= 0 && live.current.at + dir < live.current.sheets.length;
  book.current = {
    turn: (dir) => {
      const now = live.current.turn;
      if (now) { cancelAnimationFrame(anim.current); setTurn(null); if (now.dir === dir && can(dir)) { open(live.current.at + dir); } return; } // pressed again mid-turn: finish at once
      if (can(dir)) { setView((v) => (v.z === 1 ? v : { ...v, x: 0, y: 0 })); run(dir, 0, 1); }
    },
    go: (p) => { cancelAnimationFrame(anim.current); setTurn(null); setPage(clamp(p, 0, pages.length - 1)); },
  };

  // Drag turns the page, or moves it around when zoomed in. Two fingers pinch.
  const drag = useRef(null), fingers = useRef(new Map());
  const fromMiddle = (ev) => { const r = stage.current.getBoundingClientRect(); return { x: ev.clientX - r.left - r.width / 2, y: ev.clientY - r.top - r.height / 2 }; };
  const down = (ev) => {
    if (ev.button || ev.target.closest('button')) return;
    stage.current.setPointerCapture(ev.pointerId); fingers.current.set(ev.pointerId, fromMiddle(ev));
    if (fingers.current.size === 2) { const [a, b] = [...fingers.current.values()]; drag.current = { pinch: Math.hypot(a.x - b.x, a.y - b.y), z: view.z }; setTurn(null); return; }
    if (turn) return;
    drag.current = { x: ev.clientX, y: ev.clientY, view, when: ev.timeStamp };
  };
  const move = (ev) => {
    if (fingers.current.has(ev.pointerId)) fingers.current.set(ev.pointerId, fromMiddle(ev));
    const d = drag.current; if (!d) return;
    if (d.pinch) { if (fingers.current.size < 2) return; const [a, b] = [...fingers.current.values()]; zoom((d.z * Math.hypot(a.x - b.x, a.y - b.y)) / d.pinch, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); return; }
    const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
    if (d.view.z > 1) { setView({ ...d.view, x: d.view.x + dx, y: d.view.y + dy }); d.moved = true; return; }
    if (!d.moved && Math.abs(dx) < 8) return;
    d.moved = true;
    const dir = d.dir || (d.dir = (dx < 0) !== rtl ? 1 : -1);
    if (!can(dir)) return;
    const pulled = (dir > 0) !== rtl ? -dx : dx;
    d.t = clamp(pulled / (w * (pair ? 1.7 : 1)), 0, 0.98); setTurn({ dir, t: d.t });
  };
  const up = (ev) => {
    fingers.current.delete(ev.pointerId);
    const d = drag.current; drag.current = null;
    if (!d || d.pinch) return;
    if (d.t != null) { const quick = d.t > 0.06 && ev.timeStamp - d.when < 260; return run(d.dir, d.t, ev.type !== 'pointercancel' && (d.t > 0.3 || quick) ? 1 : 0); }
    if (d.moved || view.z > 1 || ev.type === 'pointercancel') return;
    const { x } = fromMiddle(ev), side = x < -size.w * 0.18 ? -1 : x > size.w * 0.18 ? 1 : 0; // the middle is for double-click zoom
    if (side) book.current.turn(rtl ? -side : side);
  };
  const twice = (ev) => { if (ev.target.closest('button')) return; const p = fromMiddle(ev); if (view.z > 1) zoom(1); else if (Math.abs(p.x) <= size.w * 0.18) zoom(2.2, p); };
  useEffect(() => {
    const el = stage.current; let sum = 0, rest = 0;
    const f = (ev) => {
      ev.preventDefault();
      if (ev.ctrlKey || ev.metaKey) return zoom((z) => z * Math.exp(-ev.deltaY * 0.0022 * (ev.deltaMode ? 16 : 1)), fromMiddle(ev));
      if (live.current.view.z > 1) return setView((v) => ({ ...v, x: v.x - ev.deltaX, y: v.y - ev.deltaY }));
      // One page per flick, however long the wheel keeps rolling.
      if (ev.timeStamp - rest < 420) return; sum += ev.deltaY + ev.deltaX * (rtl ? -1 : 1);
      if (Math.abs(sum) > 60) { book.current.turn(sum > 0 ? 1 : -1); sum = 0; rest = ev.timeStamp; }
    };
    el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f);
  }, [rtl]);

  const sides = pair ? 2 : 1, height = size ? Math.max(120, Math.min(size.h - 12, (size.w - 24) / sides / RATIO)) : 0, w = height * RATIO;
  // Keep some of the page in sight.
  const lx = size ? Math.max(0, (w * sides * view.z - size.w) / 2 + 60) : 0, ly = size ? Math.max(0, (height * view.z - size.h) / 2 + 60) : 0, x = clamp(view.x, -lx, lx), y = clamp(view.y, -ly, ly);
  useEffect(() => { if (size && (x !== view.x || y !== view.y)) setView((v) => ({ ...v, x, y })); }, [x, y, view.x, view.y]);

  const order = rtl ? 'rtl' : 'ltr', here = sheets[at] || [0];
  const paper = (i, k) => (i != null ? <MangaPage page={pages[i]} order={order} words /> : k === 0 && pair ? <div className="mr-title"><small>{unitName(e)}</small><strong>{hasDefaultName(e) ? '' : e.name}</strong></div> : null);
  const left = (k) => (k === 0) !== rtl; // is the side read first or second on the left
  const Side = (i, k, key) => <div key={key} className={`mr-side ${left(k) ? 'l' : 'r'}${i == null && k ? ' blank' : ''}`} style={{ width: w, left: left(k) ? 0 : w }}>{paper(i, k)}</div>;
  let inside;
  if (!pair) {
    const to = turn && sheets[at + turn.dir], under = turn ? (turn.dir > 0 ? to : here) : here, over = turn && (turn.dir > 0 ? here : to), t = turn ? (turn.dir > 0 ? turn.t : 1 - turn.t) : 0;
    inside = <>
      <div className="mr-side one" style={{ width: w, left: 0 }}>{paper(under[0], 1)}{turn && <i className="mr-shade" style={{ opacity: 0.35 * (1 - t) }} />}</div>
      {turn && <div className="mr-leaf" style={{ width: w, left: 0, transformOrigin: rtl ? '100% 50%' : '0 50%', transform: `rotateY(${(rtl ? 1 : -1) * t * 105}deg)`, opacity: t > 0.8 ? (1 - t) * 5 : 1 }}><div>{paper(over[0], 1)}<i className="mr-shade" style={{ opacity: t * 0.3 }} /></div><div /></div>}
    </>;
  } else if (!turn) inside = <>{Side(here[0], 0, 'a')}{Side(here[1], 1, 'b')}</>;
  else {
    // The sheet between the two openings turns over the spine.
    const [a, b] = turn.dir > 0 ? [here, sheets[at + 1]] : [sheets[at - 1], here], t = turn.dir > 0 ? turn.t : 1 - turn.t, lit = Math.sin(Math.PI * t);
    inside = <>
      {Side(a[0], 0, 'a')}{Side(b[1], 1, 'b')}
      <div className="mr-leaf" style={{ width: w, left: left(1) ? 0 : w, transformOrigin: rtl ? '100% 50%' : '0 50%', transform: `rotateY(${(rtl ? 1 : -1) * t * 180}deg)` }}>
        <div>{paper(a[1], 1)}<i className="mr-shade" style={{ opacity: lit * 0.32 }} /></div><div>{paper(b[0], 0)}<i className="mr-shade" style={{ opacity: lit * 0.22 }} /></div>
      </div>
    </>;
  }
  const go = (side) => { const dir = rtl ? -side : side; return <button className={`mr-go ${side < 0 ? 'l' : 'r'}`} disabled={!can(dir)} onClick={() => book.current.turn(dir)} aria-label={dir > 0 ? 'Next page' : 'Previous page'}>{side < 0 ? <ChevronLeft size={24} /> : <ChevronRight size={24} />}</button>; };
  return (
    <div className={'mr-stage' + (view.z > 1 ? ' far' : '')} ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={twice}>
      {size && <div className="mr-book" style={{ width: w * sides, height, marginLeft: (-w * sides) / 2, marginTop: -height / 2, transform: `translate(${x}px, ${y}px) scale(${view.z})` }}>{inside}</div>}
      {go(-1)}{go(1)}
    </div>
  );
}

// A webtoon runs on in one long strip.
function Strip({ pages, page, setPage, view, book, setShown }) {
  const box = useRef(), start = useRef(page);
  const go = (p) => { const el = box.current?.firstChild.children[p]; if (el) box.current.scrollTop = el.offsetTop - box.current.offsetTop; };
  book.current = { turn: (d) => go(page + d), go };
  useLayoutEffect(() => go(start.current), []);
  // Zooming keeps the place on the page.
  const was = useRef(view.z);
  useLayoutEffect(() => { const el = box.current; el.scrollTop *= view.z / was.current; was.current = view.z; el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; }, [view.z]);
  useEffect(() => { setShown([page]); }, [page]);
  const seen = () => { const el = box.current, mid = el.scrollTop + el.offsetTop + el.clientHeight / 2, i = [...el.firstChild.children].findLastIndex((x) => x.offsetTop <= mid); if (i >= 0 && i !== page) setPage(i); };
  return <div className="mr-scroll" ref={box} onScroll={seen} tabIndex={0}><div style={{ width: `calc(min(680px, 100%) * ${view.z})` }}>{pages.map((p) => <div key={p.id}><MangaPage page={p} words /></div>)}</div></div>;
}
