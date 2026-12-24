// Everything in the workspace that moves: the narrator on the screen, two cables with weight, and the toys.
// It runs outside React on one frame loop; props only say what should be happening.
import { useEffect, useRef } from 'react';
import Room, { SOCKET, STROKE } from './Room.jsx';
import { sound } from './sounds.js';

const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HANG = { brain: [880, 236], hands: [1482, 236] }, IDS = ['brain', 'hands'];
const SEAT = 6; // how far above its socket a plug rests
const TOYS = [[820, 0], [1180, 1], [1500, 2]], FLOOR = 874, BIN = [700, 790];
const CORD = [836, 338], TUG = 74; // the string for the light, and how far it has to be pulled
const pose = (id) => ({ x: HANG[id][0], y: -190, vx: 0, vy: 0, r: 0 });

const ICON = {
  brain: <path d="M-3-17c-9-6-20 1-18 10-8 5-6 16 1 18 1 9 12 11 17 5zM3-17c9-6 20 1 18 10 8 5 6 16-1 18-1 9-12 11-17 5z" fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" />,
  hands: <g transform="translate(-31 -31)"><path d={STROKE} fill="currentColor" /></g>,
};
// A cartoon glove: thick white lines over thicker ink ones.
const FINGERS = 'M-20-6L-24-52M0-10V-60M20-6L25-50M-26 18L-50-2';
export function Glove({ flip, children }) {
  return <g transform={flip ? 'scale(-1 1)' : undefined}>{children}
    <path d={FINGERS} stroke="#171a1b" strokeWidth="32" strokeLinecap="round" /><circle cy="14" r="37" fill="#171a1b" />
    <path d={FINGERS} stroke="#fff" strokeWidth="20" strokeLinecap="round" /><circle cy="14" r="31" fill="#fff" /><path d="M-24 46h48" stroke="#171a1b" strokeWidth="24" strokeLinecap="round" /><path d="M-24 46h48" stroke="#fff" strokeWidth="12" strokeLinecap="round" /></g>;
}

// plugs: { brain, hands } each up | hang | ask | in | live. light: dark | torch | glow | on. cord: the string hangs there.
export default function Stage({ guide, plugs, light, mood, awake, cord, onPlug, onCord }) {
  const root = useRef(), top = useRef(), now = useRef(), S = useRef(null);
  now.current = { guide, plugs, onPlug, awake, cord, onCord };
  S.current ||= { p: { brain: pose('brain'), hands: pose('hands') }, balls: TOYS.map(([x]) => ({ x, y: FLOOR, vx: 0, vy: 0, r: x, in: false })), at: { brain: 'up', hands: 'up' }, cord: { x: CORD[0], y: -80, vx: 0, vy: 0 }, drag: null, ptr: { x: 760, y: 420 }, bits: [], score: 0 };

  useEffect(() => {
    const s = S.current, el = root.current, svg = top.current, $ = (q) => svg.querySelector(q), $$ = (q) => [...svg.querySelectorAll(q)];
    const ui = { pupils: $$('.wl-pupil'), mouth: $('.wl-mouth'), balls: [...el.querySelectorAll('.wl-ball')], bits: $('.wl-bits'), cord: $('.wl-cord'), ...Object.fromEntries(IDS.map((id) => [id, { g: $(`.wl-plug.is-${id}`), c: $$(`.wl-cable.is-${id} path`) }])) };
    const point = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return { x: p.x, y: p.y }; };
    // Sparks, stars and scraps of paper.
    const burst = (x, y, n, colors, force = 9) => { if (quiet) return; for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = force * (0.35 + Math.random()); const c = document.createElementNS('http://www.w3.org/2000/svg', 'path'); c.setAttribute('d', 'M0-13L3-3 13 0 3 3 0 13-3 3-13 0-3-3z'); c.setAttribute('fill', colors[i % colors.length]); ui.bits.append(c); s.bits.push({ c, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - force * 0.4, r: 0, life: 1, k: 0.6 + Math.random() }); } };
    s.burst = burst;
    const move = (e) => {
      s.ptr = point(e); el.style.setProperty('--mx', `${e.clientX}px`); el.style.setProperty('--my', `${e.clientY}px`);
      const d = s.drag; if (!d) return;
      const t = performance.now(), k = Math.max(8, t - d.t); d.vx = d.vx * 0.5 + ((s.ptr.x - d.x) / k) * 8; d.vy = d.vy * 0.5 + ((s.ptr.y - d.y) / k) * 8; d.x = s.ptr.x; d.y = s.ptr.y; d.t = t;
    };
    const down = (e) => {
      const h = e.target.closest?.('[data-grab]'); if (!h || e.button) return;
      const id = h.dataset.grab; if (id === 'cord' && !now.current.cord) return; if (IDS.includes(id) && !['hang', 'ask'].includes(now.current.plugs[id])) return;
      e.preventDefault(); s.ptr = point(e); s.drag = { id, from: s.ptr, ...s.ptr, vx: 0, vy: 0, t: performance.now() }; el.classList.add('grab'); sound(IDS.includes(id) || id === 'cord' ? 'grab' : 'paper');
      if (!IDS.includes(id) && id !== 'cord') s.balls[+id].in = false;
    };
    const up = () => {
      const d = s.drag; if (!d) return; s.drag = null; el.classList.remove('grab');
      if (d.id === 'cord') { if (Math.hypot(d.x - d.from.x, d.y - d.from.y) < 6) { s.cord.vy += 26; s.tug = 1; } else sound('boing'); return; } // a click is a pull too
      if (!IDS.includes(d.id)) { const b = s.balls[+d.id], old = performance.now() - d.t > 90; b.vx = old ? 0 : Math.max(-34, Math.min(34, d.vx)); b.vy = old ? 0 : Math.max(-34, Math.min(34, d.vy)); return; }
      const p = s.p[d.id], [sx, sy] = SOCKET[d.id];
      if (now.current.plugs[d.id] === 'ask' && Math.hypot(p.x - sx, p.y + 90 - sy) < 120) now.current.onPlug(d.id); else sound('boing');
    };
    addEventListener('pointermove', move); el.addEventListener('pointerdown', down); addEventListener('pointerup', up); addEventListener('pointercancel', up);

    let f, last = performance.now(), blink = 1.5, lid = 1, talk = 0;
    const frame = (t) => {
      f = requestAnimationFrame(frame);
      const dt = Math.min(2.5, (t - last) / 16.67); last = t;
      const { guide, plugs, awake, cord } = now.current;
      // The face looks at whatever is going on.
      const look = Math.atan2(s.ptr.y - 440, s.ptr.x - 1180), far = Math.min(1, Math.hypot(s.ptr.x - 1180, s.ptr.y - 440) / 260);
      ui.pupils.forEach((c) => c.setAttribute('transform', `translate(${Math.cos(look) * far * 13} ${Math.sin(look) * far * 17})`));
      blink -= dt / 60; if (blink < 0) blink = blink < -0.13 ? 1.6 + Math.random() * 3.4 : blink;
      lid += ((awake ? (blink < 0 ? 0.06 : 1) : 0) - lid) * Math.min(1, 0.4 * dt); svg.style.setProperty('--lid', lid.toFixed(3));
      talk += ((guide.key ? guide.level() : 0) - talk) * 0.5; const o = 4 + talk * 46, w = 34 + talk * 10; ui.mouth.setAttribute('d', `M${-w} 0C${-w * 0.6} ${10 + o} ${w * 0.6} ${10 + o} ${w} 0C${w * 0.5} ${8 - o * 0.1} ${-w * 0.5} ${8 - o * 0.1} ${-w} 0Z`);

      const c = s.cord, pulled = s.drag?.id === 'cord', cy = cord ? CORD[1] : -90;
      if (cord && !s.hung) { s.hung = true; sound('drop'); }
      if (pulled) { c.x += (Math.max(CORD[0] - 90, Math.min(CORD[0] + 90, s.ptr.x)) - c.x) * 0.4; c.y += (Math.max(CORD[1] - 30, Math.min(CORD[1] + 120, s.ptr.y)) - c.y) * 0.4; c.vx = c.vy = 0; }
      else { c.vx = (c.vx + (CORD[0] + (cord && !quiet ? Math.sin(t / 700) * 14 : 0) - c.x) * 0.05 * dt) * 0.9 ** dt; c.vy = (c.vy + (cy - c.y) * 0.05 * dt) * 0.86 ** dt; c.x += c.vx * dt; c.y += c.vy * dt; }
      if (cord && ((pulled && c.y > CORD[1] + TUG) || s.tug)) { s.drag = null; el.classList.remove('grab'); s.tug = 0; burst(c.x, c.y, 10, ['#ffd23f', '#fff'], 7); now.current.onCord(); }
      ui.cord.children[0].setAttribute('d', `M${CORD[0]} -40Q${CORD[0]} ${c.y / 2} ${c.x.toFixed(1)} ${(c.y - 20).toFixed(1)}`); ui.cord.children[1].setAttribute('transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) rotate(${((CORD[0] - c.x) * 0.3).toFixed(1)})`);

      for (const id of IDS) {
        const p = s.p[id], st = plugs[id], held = s.drag?.id === id, [sx, sy] = SOCKET[id], home = st === 'in' || st === 'live';
        if (st !== s.at[id]) { if (st === 'hang' && s.at[id] === 'up') sound('drop'); if (s.at[id] === 'in' && !home) { p.vy = -26; p.vx = id === 'brain' ? -9 : 9; burst(sx, sy, 8, ['#aeb6b7', '#fff'], 6); sound('pop'); } if (!home) { p.on = false; ui[id].g.removeAttribute('data-on'); } s.at[id] = st; }
        const [tx, ty] = held ? [s.ptr.x, s.ptr.y - 40] : home ? [sx, sy - SEAT] : [HANG[id][0], st === 'up' ? -190 : HANG[id][1] + (st === 'ask' && !quiet ? Math.sin(t / 420) * 16 : 0)];
        const k = held ? 0.3 : home ? 0.09 : 0.02, drag = held ? 0.5 : home ? 0.74 : 0.955;
        if (p.on) { p.x = sx + (st === 'in' && !quiet ? Math.sin(t / 26) * 1.6 : 0); p.y = sy - SEAT; p.r = 0; }
        else {
          p.vx = (p.vx + (tx - p.x) * k * dt) * drag ** dt; p.vy = (p.vy + (ty - p.y) * k * dt) * drag ** dt; p.x += p.vx * dt; p.y += p.vy * dt;
          p.r += (Math.max(-38, Math.min(38, home ? 0 : (HANG[id][0] - p.x) * 0.11 - p.vx * 1.6)) - p.r) * 0.25 * dt;
          if (home && Math.hypot(p.x - sx, p.y + SEAT - sy) < 9) { p.on = true; ui[id].g.setAttribute('data-on', ''); sound('plug'); burst(sx, sy, 18, ['#ffd23f', '#fff', '#82b1ff'], 11); el.classList.remove('jolt'); void el.offsetWidth; el.classList.add('jolt'); }
        }
        if (p.on && st === 'in' && Math.random() < 0.035 * dt) burst(sx + (Math.random() - 0.5) * 60, sy - 20, 3, ['#ffd23f', '#fff'], 6);
        ui[id].g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.r.toFixed(1)})`);
        const a = (p.r * Math.PI) / 180, cx = p.x + Math.sin(a) * 62, cy = p.y - Math.cos(a) * 62, out = home ? (id === 'brain' ? -120 : 120) : 0, d = `M${HANG[id][0]} -40C${HANG[id][0] + out} ${cy * 0.4} ${cx + Math.sin(a) * 160 + out * 0.4} ${cy - 150} ${cx} ${cy}`;
        ui[id].c.forEach((c) => c.setAttribute('d', d));
      }

      s.balls.forEach((b, i) => {
        if (s.drag?.id === String(i)) { b.x += (s.ptr.x - b.x) * 0.5; b.y += (s.ptr.y - b.y) * 0.5; b.r += 2 * dt; }
        else if (!b.in && (b.y < FLOOR || b.vx || b.vy)) {
          const was = b.y; b.vy += 0.9 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vx * 2 * dt;
          if (was < BIN[1] && b.y >= BIN[1] && Math.abs(b.x - BIN[0]) < 56) { b.in = true; b.vx = b.vy = 0; b.x = BIN[0] + (i - 1) * 24; b.y = BIN[1] - 4; s.score++; burst(BIN[0], BIN[1] - 20, 16, ['#ffd23f', '#e0412a', '#fff', '#1f66cc'], 10); sound('score'); if (s.score >= 3) el.classList.add('proud'); }
          const left = Math.max(30, 1600 - svg.clientWidth / Math.max(svg.clientWidth / 1600, svg.clientHeight / 900) + 30);
          if (b.x < left || b.x > 1570) { b.x = Math.max(left, Math.min(1570, b.x)); b.vx *= -0.6; }
          if (b.y > FLOOR) { if (b.vy > 5) sound('paper'); b.y = FLOOR; b.vy = b.vy > 3 ? -b.vy * 0.45 : 0; b.vx = Math.abs(b.vx) < 0.4 ? 0 : b.vx * 0.72; }
        }
        ui.balls[i].setAttribute('transform', `translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.r.toFixed(0)})`);
      });
      s.bits = s.bits.filter((b) => { b.vy += 0.35 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vx * 3 * dt; b.life -= 0.022 * dt; if (b.life <= 0) { b.c.remove(); return false; } b.c.setAttribute('transform', `translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.r.toFixed(0)}) scale(${(b.k * Math.min(1, b.life * 2)).toFixed(2)})`); return true; });
    };
    f = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(f); removeEventListener('pointermove', move); el.removeEventListener('pointerdown', down); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); s.bits.forEach((b) => b.c.remove()); s.bits = []; };
  }, []);
  useEffect(() => { if (light === 'on') S.current.burst?.(1180, 320, 46, ['#ffd23f', '#e0412a', '#1f66cc', '#fff'], 19); }, [light]);
  const poke = (e) => { const c = e.currentTarget; c.classList.remove('up'); void c.getBoundingClientRect(); c.classList.add('up'); sound('meow'); };

  return <div ref={root} className={`wl-stage l-${light} m-${mood || 'calm'}`}>
    <div className="wl-gray"><Room id="wlg" /></div>
    <div className="wl-color"><Room id="wlc" /></div>
    <svg className="wl-things" viewBox="0 0 1600 900" preserveAspectRatio="xMaxYMax slice">
      <g className="wl-cat" onClick={poke} role="img" aria-label="Cat"><g stroke="#171a1b" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round">
        <path className="wl-tail" d="M1546 632c34-4 36-44 14-52" fill="none" strokeWidth="15" /><path d="M1494 640c-6-42 14-64 40-64s34 30 24 64z" fill="#fff" />
        <g className="wl-cat-h"><path d="M1468 598c-4-14-4-30 0-42l14 12c8-3 18-3 26 0l14-12c4 12 4 28 0 42-4 18-16 24-27 24s-23-6-27-24z" fill="#fff" /><path d="M1508 568l14-12c3 9 3 20 1 30-9-2-15-8-15-18z" fill="#f29e38" strokeWidth="3" />
          <path className="shut" d="M1477 594c3 4 8 4 11 0M1502 594c3 4 8 4 11 0" fill="none" strokeWidth="4" /><g className="open" stroke="none"><circle cx="1483" cy="592" r="6" /><circle cx="1507" cy="592" r="6" /></g><path d="M1492 604l3 3 3-3" fill="none" strokeWidth="4" /></g></g>
        <g className="wl-zzz"><text x="1530" y="556">z</text><text x="1546" y="530">z</text></g></g>
      {TOYS.map(([x], i) => <g key={x} className="wl-ball" data-grab={i}><path d="M-22-6L-10-21 6-23 21-10 24 7 12 21-7 23-22 11z" fill="#fff" stroke="#171a1b" strokeWidth="5" strokeLinejoin="round" /><path d="M-10-21L-3-4-22 11M21-10L-3-4 12 21" fill="none" stroke="#171a1b" strokeWidth="3" /></g>)}
    </svg>
    <div className="wl-dark" />
    <svg ref={top} className="wl-live" viewBox="0 0 1600 900" preserveAspectRatio="xMaxYMax slice">
      {IDS.map((id) => <g key={id} className={`wl-cable is-${id} is-${plugs[id]}`}><path /><path /></g>)}
      <g className={'wl-cord' + (cord ? ' is-on' : '')} data-grab="cord"><path /><g><circle className="wl-cord-hit" r="60" /><path d="M-13-20h26l9 50q-22 14-44 0z" /><path className="wl-tip" d="M0 62v40m-14-15l14 15 14-15" /></g></g>
      <g className="wl-arm left"><path d="M956 480C900 500 884 450 880 420" /><g transform="translate(878 380)"><g className="wl-hand"><Glove /></g></g></g>
      <g className="wl-arm right"><path d="M1404 480C1460 500 1476 450 1480 420" /><g transform="translate(1482 380)"><g className="wl-hand"><Glove flip><g transform="translate(-88 -112) scale(2.6) rotate(-18 32 32)"><path d={STROKE} fill="#ffd23f" stroke="#171a1b" strokeWidth="2" strokeLinejoin="round" /></g></Glove></g></g></g>
      <rect className="wl-screen" x="982" y="322" width="396" height="258" rx="16" />
      <g className="wl-face" transform="translate(1180 432)">
        {[-68, 68].map((x) => <g key={x} transform={`translate(${x} 0)`}><g className="wl-eye"><ellipse rx="31" ry="43" fill="#fff" /><g className="wl-pupil"><ellipse rx="14" ry="19" fill="#171a1b" /><circle cx="5" cy="-8" r="5" fill="#fff" /></g></g><path className={`wl-brow ${x < 0 ? 'l' : 'r'}`} d="M-28-58q28-14 56 0" /></g>)}
        <g transform="translate(0 72)"><path className="wl-mouth" /></g></g>
      <g className="wl-ideas" aria-hidden="true">{['!', '?', '★', '♥', '!?', '♪'].map((c, i) => <text key={i} x={1020 + i * 62} y="286" style={{ '--i': i }}>{c}</text>)}</g>
      {IDS.map((id) => { const [x, y] = SOCKET[id]; return <g key={id} className={`wl-ring is-${id} is-${plugs[id]}`}><rect x={x - 74} y={y - 64} width="148" height="122" rx="22" /><path d={`M${x} ${y - 132}v34m-15-14l15 15 15-15`} /></g>; })}
      {IDS.map((id) => <g key={id} className={`wl-plug is-${id} is-${plugs[id]}`} data-grab={id}>
        <g stroke="#171a1b" strokeWidth="6" strokeLinejoin="round"><path className="wl-prong" d="M-24 52v42h12V52M12 52v42h12V52" fill="#cdd2d2" /><rect x="-12" y="-66" width="24" height="26" rx="6" fill="#566061" /><rect x="-44" y="-44" width="88" height="100" rx="24" className="wl-body" /></g><g className="wl-icon" transform="translate(0 5)">{ICON[id]}</g></g>)}
      <g className="wl-bits" />
    </svg>
  </div>;
}
