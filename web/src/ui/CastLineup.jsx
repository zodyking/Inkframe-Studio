// The whole cast standing together, true to height. Moving the cursor left or right walks along it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { lineup, heightCm } from '@shared/lineup.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { standee } from '../lib/sheet.js';

const frontOf = (c) => (c.data.views || []).find((v) => v.slot === 'Front' && v.asset)?.asset;
const ready = new Map(); // asset id -> { url, aspect }, or null when it can't be read

// Trimmed front pictures, a few at a time, in the order given.
function useStandees(ids) {
  const [, bump] = useState(0);
  const key = ids.join();
  useEffect(() => {
    let on = true;
    const todo = ids.filter((id) => !ready.has(id));
    const work = async () => { while (on && todo.length) { const id = todo.shift(); const s = await standee(assetUrl(id)).catch(() => null); ready.set(id, s); if (on) bump((n) => n + 1); } };
    work(); work(); work();
    return () => { on = false; };
  }, [key]);
}

const SPEED = 210; // px per second with the cursor at the very edge
const REST = 0.12; // half-width of the still zone in the middle

// Scroll slowly towards the side the cursor is on. Wheel, touch and keyboard scrolling keep working.
function useDrift(box) {
  useEffect(() => {
    const el = box.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let aim = 0, v = 0, x = 0, last = 0, raf = 0;
    const tick = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
      v += (aim - v) * Math.min(1, dt * 5);
      if (Math.abs(el.scrollLeft - x) > 2) x = el.scrollLeft; // moved by wheel or keyboard
      x = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, x + v * dt));
      el.scrollLeft = x;
      raf = aim || Math.abs(v) > 1 ? requestAnimationFrame(tick) : 0;
    };
    const move = (e) => {
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect(), p = ((e.clientX - r.left) / r.width) * 2 - 1, far = Math.max(0, Math.abs(p) - REST) / (1 - REST);
      aim = Math.sign(p) * far * SPEED;
      if (!raf && aim) { last = performance.now(); x = el.scrollLeft; raf = requestAnimationFrame(tick); }
    };
    const leave = () => { aim = 0; };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    return () => { cancelAnimationFrame(raf); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }, []);
}

const HALF = 'M20 0c-4.600 0-7.500 3.200-7.500 7.800 0 3.200 1.400 5.800 3.500 7.200v2.200c-5.500 1-9 3-10 8L2.300 49c-.4 2.700 3.300 3.500 4 .9L10.500 33l.7 17-1.300 46c-.1 2.400 1.300 4 3.600 4h2.400c2 0 3.200-1.200 3.300-3.200L20 62z';
const Shape = () => <svg viewBox="0 0 40 100" aria-hidden="true"><path d={HALF} /><path d={HALF} transform="matrix(-1 0 0 1 39.6 0)" /></svg>;

export function CastLineup({ chars, onOpen }) {
  const { ents } = useStudio();
  const box = useRef();
  const [at, setAt] = useState(null);
  const fronts = chars.map(frontOf);
  useStandees(fronts.filter(Boolean));
  useDrift(box);
  const art = (c) => { const f = frontOf(c); return f ? ready.get(f) : null; };
  const stamp = fronts.map((f) => ready.get(f)?.aspect || 0).join();
  const plan = useMemo(() => lineup(chars, ents, (c) => art(c)?.aspect || 0.4), [chars, ents, stamp]);
  const byId = Object.fromEntries(chars.map((c) => [c.id, c]));
  const u = (n) => `calc(var(--h) * ${n.toFixed(4)})`;
  const tag = at && plan.people.find((p) => p.id === at), who = tag && byId[at];
  return (
    <section className="cast-line" ref={box} aria-label="Character lineup" onScroll={(e) => e.currentTarget.style.setProperty('--sx', `${-e.currentTarget.scrollLeft * 0.35}px`)}>
      <div className="cl-sky" aria-hidden="true" />
      <div className="cl-track" style={{ width: u(plan.width) }}>
        {plan.people.map((p) => {
          const c = byId[p.id], f = frontOf(c), pic = art(c), wait = f && !ready.has(f);
          return (
            <button key={p.id} type="button" className={'cl-fig' + (p.behind ? ' behind' : '') + (wait ? ' wait' : '') + (at === p.id ? ' on' : '')} aria-label={c.name}
              style={{ left: u(p.x - p.width / 2), width: u(p.width), height: u(p.height) }}
              onClick={() => onOpen(c.id)} onFocus={() => setAt(p.id)} onBlur={() => setAt(null)}>
              {pic ? <img src={pic.url} alt="" draggable={false} /> : <Shape />}
              <i onPointerEnter={() => setAt(p.id)} onPointerLeave={() => setAt((x) => (x === p.id ? null : x))} />
            </button>);
        })}
        {plan.groups.map((g) => <span key={g.name} className="cl-group" style={{ left: u(g.x), maxWidth: u(g.width) }}>{g.name}</span>)}
        {who && <span className={'cl-tag' + (tag.behind ? ' behind' : '')} style={{ left: u(tag.x), '--t': u(tag.height) }}><b>{who.name}</b>{heightCm(who.data.height) ? who.data.height : 'No height set'}</span>}
      </div>
    </section>
  );
}
