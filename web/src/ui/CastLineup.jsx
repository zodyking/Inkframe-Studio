// The whole cast standing together, true to height. Moving the cursor left or right walks along it,
// pinching zooms, and the shot opens up by itself when a giant comes into view.
import { useEffect, useMemo, useRef, useState } from 'react';
import { lineup } from '@shared/lineup.js';
import { heightCm, heightText } from '@shared/height.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { standee } from '../lib/sheet.js';
import { useCamera, UNIT } from '../lib/camera.js';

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

const HALF = 'M20 0c-4.600 0-7.500 3.200-7.500 7.800 0 3.200 1.400 5.800 3.500 7.200v2.200c-5.500 1-9 3-10 8L2.300 49c-.4 2.700 3.300 3.500 4 .9L10.500 33l.7 17-1.300 46c-.1 2.400 1.300 4 3.600 4h2.400c2 0 3.200-1.200 3.300-3.200L20 62z';
const Shape = () => <svg viewBox="0 0 40 100" aria-hidden="true"><path d={HALF} /><path d={HALF} transform="matrix(-1 0 0 1 39.6 0)" /></svg>;

const CLOUDS = 'M60 78h210a17 17 0 0 0 0-34h-34a24 24 0 0 0-46-10 34 34 0 0 0-62 10H60a17 17 0 0 0 0 34zM470 132h300a16 16 0 0 0 0-32h-70a30 30 0 0 0-56-14 40 40 0 0 0-74 14H470a16 16 0 0 0 0 32zM190 226h250a15 15 0 0 0 0-30h-50a26 26 0 0 0-49-10 34 34 0 0 0-63 10h-88a15 15 0 0 0 0 30zM640 282h180a14 14 0 0 0 0-28h-44a22 22 0 0 0-42-8 28 28 0 0 0-52 8h-42a14 14 0 0 0 0 28z';
const FAR = 'M30 170h150a11 11 0 0 0 0-22h-28a19 19 0 0 0-36-8 25 25 0 0 0-46 8H30a11 11 0 0 0 0 22zM360 60h170a11 11 0 0 0 0-22h-36a18 18 0 0 0-35-7 24 24 0 0 0-44 7h-55a11 11 0 0 0 0 22zM820 196h130a10 10 0 0 0 0-20h-24a16 16 0 0 0-31-6 21 21 0 0 0-38 6h-37a10 10 0 0 0 0 20z';
// One 900px stretch of sky, repeated far enough to cover any window while it loops and slides.
const Clouds = ({ d, id }) => <svg width="7200" height="332" aria-hidden="true"><defs><pattern id={id} width="900" height="332" patternUnits="userSpaceOnUse"><path d={d} /><path d={d} transform="translate(-900 0)" /></pattern></defs><rect width="7200" height="332" fill={`url(#${id})`} /></svg>;
const LEAVES = [[12, 17, 0], [28, 22, -9], [43, 19, -14], [57, 25, -4], [71, 18, -11], [86, 21, -17], [102, 23, -7]];

export function CastLineup({ chars, onOpen }) {
  const { ents } = useStudio();
  const box = useRef(), world = useRef(), far = useRef(), near = useRef(), floor = useRef();
  const [at, setAt] = useState(null);
  const fronts = chars.map(frontOf);
  useStandees(fronts.filter(Boolean));
  const art = (c) => { const f = frontOf(c); return f ? ready.get(f) : null; };
  const stamp = fronts.map((f) => ready.get(f)?.aspect || 0).join();
  const plan = useMemo(() => lineup(chars, ents, (c) => art(c)?.aspect || 0.4), [chars, ents, stamp]);
  const camera = useCamera({ box, world, far, near, floor }, plan);
  const byId = Object.fromEntries(chars.map((c) => [c.id, c]));
  const u = (n) => `${(n * UNIT).toFixed(1)}px`;
  const tag = at && plan.people.find((p) => p.id === at), who = tag && byId[at];
  // Whoever stands next to the picked character leans aside a little.
  const lean = (p) => { const d = tag ? p.x - tag.x : 0, reach = tag ? tag.height * 0.45 : 0; return d && Math.abs(d) < reach ? `${(Math.sign(d) * 2.2 * (1 - Math.abs(d) / reach)).toFixed(2)}deg` : undefined; };
  return (
    <section className="cast-line" ref={box} aria-label="Character lineup">
      <div className="cl-clouds far" ref={far} aria-hidden="true"><Clouds id="cl-far" d={FAR} /></div>
      <div className="cl-clouds" ref={near} aria-hidden="true"><Clouds id="cl-near" d={CLOUDS} /></div>
      <div className="cl-floor" ref={floor} />
      {LEAVES.map(([l, s, d]) => <span key={l} className="cl-leaf" aria-hidden="true" style={{ '--l': `${l}%`, '--s': `${s}s`, '--d': `${d}s` }} />)}
      <div className="cl-world" ref={world}>
        {plan.people.map((p, i) => {
          const c = byId[p.id], f = frontOf(c), pic = art(c), wait = f && !ready.has(f);
          return (
            <button key={p.id} type="button" className={'cl-fig' + (p.behind ? ' behind' : '') + (wait ? ' wait' : '') + (at === p.id ? ' on' : '')} aria-label={c.name}
              style={{ left: u(p.x - p.width / 2), width: u(p.width), height: u(p.height), '--ph': u(p.height), '--lean': lean(p), '--w': `${Math.min(i, 14) * 45}ms`, '--b': `${(3.4 * Math.sqrt(p.height / plan.frame) + (i % 5) * 0.23).toFixed(2)}s`, '--o': `${-((i * 1.37) % 4).toFixed(2)}s` }}
              onClick={() => { if (!camera.current.dragged()) onOpen(c.id); }} onFocus={(e) => { if (e.target.matches(':focus-visible')) { setAt(p.id); camera.current.show(p.x); } }} onBlur={() => setAt(null)}>
              <span className="cl-in">{pic ? <img src={pic.url} alt="" draggable={false} /> : <Shape />}</span>
              <i onPointerEnter={() => setAt(p.id)} onPointerLeave={() => setAt((x) => (x === p.id ? null : x))} />
            </button>);
        })}
        {plan.groups.map((g) => <span key={g.name} className="cl-group" style={{ left: u(g.x), '--gw': u(g.width) }}>{g.name}</span>)}
        {who && <div key={at} className="cl-tag" style={{ left: u(tag.x), '--t': `${tag.height * UNIT + (tag.behind ? 20 : 0)}px` }}><span><b>{who.name}</b>{heightCm(who.data.height) ? heightText(who.data.height) : 'No height set'}</span></div>}
      </div>
    </section>
  );
}
