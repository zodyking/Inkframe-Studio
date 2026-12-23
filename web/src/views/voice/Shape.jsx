import { useEffect, useRef } from 'react';
import { AGES, GENDERS, PACES, PITCHES, TONES, toneList, toneMap, hzOf } from '@shared/voices.js';
import { assetUrl } from '../../lib/api.js';
import { usePlaying } from '../../lib/voiceplay.js';

export const HUE = { Male: 'var(--acc2)', Female: 'var(--acc)', Androgynous: 'var(--ok)' };
const at = (list, v) => Math.max(0, list.indexOf(v));

// The voice as a shape: size is pitch, colour is gender, edges are roughness, glow is breath. It moves when it speaks.
export function Orb({ t, size = 76, live }) {
  const on = usePlaying(), { on: tone } = toneMap(t.tone), level = live && on.key ? on.level : 0, step = at(PITCHES, t.pitch);
  const rough = (tone.Gravelly || 0) * 0.035 + (tone.Husky || 0) * 0.022 + (tone.Sharp || 0) * 0.03, waves = 3 + step, r0 = 33 - step * 1.7, time = live && on.key ? on.at : 0;
  const pts = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2, wob = Math.sin(a * waves + time * 5) * (0.035 + level * 0.16) + Math.sin(a * (waves * 5 + 1) - time * 9) * rough * (1 + level);
    const r = r0 * (1 + wob + level * 0.12); return `${(50 + Math.cos(a) * r).toFixed(2)},${(50 + Math.sin(a) * r).toFixed(2)}`;
  }).join(' ');
  return (
    <svg className="orb" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" style={{ color: HUE[t.gender] }}>
      <circle cx="50" cy="50" r={r0 + 7 + (tone.Breathy || 0) * 2.5 + level * 6} fill="currentColor" opacity={0.1 + (tone.Breathy || 0) * 0.05} />
      <polygon points={pts} fill="currentColor" opacity={tone.Soft || tone.Breathy ? 0.82 : 1} strokeLinejoin="round" />
      <circle cx="50" cy="50" r={r0 * (0.32 + (tone.Rich || 0) * 0.07)} fill="var(--hi)" opacity={0.35 + (tone.Warm || 0) * 0.2} />
      <circle cx={50 - r0 * 0.35} cy={50 - r0 * 0.38} r={3 + (tone.Bright || 0) * 1.6} fill="#fff" opacity={0.25 + (tone.Bright || 0) * 0.22} />
    </svg>
  );
}

const drag = (el, move) => (e) => {
  if (e.button) return; e.preventDefault(); el.current.setPointerCapture?.(e.pointerId); move(e);
  const m = (x) => move(x), up = () => { el.current?.removeEventListener('pointermove', m); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  el.current.addEventListener('pointermove', m); addEventListener('pointerup', up); addEventListener('pointercancel', up);
};

// Pitch across, age down. The rest of the cast stands where they sound, so voices that would be mixed up show at once.
export function VoiceMap({ t, set, others = [], onOpen }) {
  const el = useRef(), x = at(PITCHES, t.pitch), y = at(AGES, t.age);
  const place = (e) => {
    const r = el.current.getBoundingClientRect(), i = Math.min(6, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * 7))), j = Math.min(5, Math.max(0, Math.floor(((e.clientY - r.top) / r.height) * 6)));
    if (PITCHES[i] !== last.current.pitch || AGES[j] !== last.current.age) { last.current = { pitch: PITCHES[i], age: AGES[j] }; set(last.current); }
  };
  const last = useRef(t); last.current = t;
  const key = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); set({ pitch: PITCHES[Math.min(6, Math.max(0, x + d[0]))], age: AGES[Math.min(5, Math.max(0, y + d[1]))] }); };
  const spots = {}; for (const o of others) (spots[`${at(PITCHES, o.t.pitch)},${at(AGES, o.t.age)}`] ||= []).push(o);
  return (
    <div className="vmap">
      <div className="vmap-y">{AGES.map((a) => <span key={a} className={a === t.age ? 'on' : ''}>{a}</span>)}</div>
      <div ref={el} className="vmap-in" tabIndex={0} role="application" aria-label={`Pitch ${t.pitch}, age ${t.age}. Use the arrow keys.`} onPointerDown={(e) => { if (!e.target.closest('button')) drag(el, place)(e); }} onKeyDown={key}>
        {Object.entries(spots).map(([k, list]) => { const [i, j] = k.split(',').map(Number), mine = i === x && j === y;
          return list.slice(0, 4).map((o, n) => <button key={o.id} className="vdot" title={o.name} onClick={() => onOpen(o.id)} style={{ left: `${((i + 0.5) / 7) * 100}%`, top: `${((j + 0.5) / 6) * 100}%`, '--dx': `${mine ? 30 + n * 14 : (n - (Math.min(4, list.length) - 1) / 2) * 17}px`, borderColor: HUE[o.t.gender] }}>{o.pic ? <img src={assetUrl(o.pic)} alt="" /> : o.name[0]}</button>); })}
        <i className="vline v" style={{ left: `${((x + 0.5) / 7) * 100}%` }} /><i className="vline h" style={{ top: `${((y + 0.5) / 6) * 100}%` }} />
        <span className="vme" style={{ left: `${((x + 0.5) / 7) * 100}%`, top: `${((y + 0.5) / 6) * 100}%` }}><Orb t={t} size={58} live /></span>
      </div>
      <div className="vmap-x">{PITCHES.map((p) => <span key={p} className={p === t.pitch ? 'on' : ''}>{p}<small>{hzOf({ ...t, pitch: p })} Hz</small></span>)}</div>
    </div>
  );
}

const C = 150, R = 96, dir = (i) => { const a = (i / TONES.length) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a), Math.sin(a)]; }, dist = (n) => 16 + (n / 3) * (R - 16);
export function ToneWheel({ t, set }) {
  const el = useRef(), { on, other } = toneMap(t.tone), last = useRef('');
  const put = (name, n) => { const next = { ...on }; if (n) next[name] = n; else delete next[name]; const l = toneList({ on: next, other }); if (l.join() !== last.current) { last.current = l.join(); set({ tone: l }); } };
  useEffect(() => { last.current = (t.tone || []).join(); }, [t.tone]);
  const place = (axis) => (e) => { const r = el.current.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 300 - C, y = ((e.clientY - r.top) / r.height) * 300 - C, [dx, dy] = dir(axis), d = x * dx + y * dy; put(TONES[axis], Math.min(3, Math.max(0, Math.round(((d - 16) / (R - 16)) * 3)))); };
  const down = (e) => { if (e.target.closest('text')) return; const r = el.current.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 300 - C, y = ((e.clientY - r.top) / r.height) * 300 - C; const i = Math.round(((Math.atan2(y, x) + Math.PI / 2) / (Math.PI * 2)) * TONES.length + TONES.length) % TONES.length; drag(el, place(i))(e); };
  const p = TONES.map((name, i) => { const [x, y] = dir(i), d = dist(on[name] || 0); return [C + x * d, C + y * d]; });
  return (
    <svg ref={el} className="wheel" viewBox="0 0 300 300" onPointerDown={down}>
      {[3, 2, 1].map((n) => <circle key={n} cx={C} cy={C} r={dist(n)} className="vring" />)}
      {TONES.map((name, i) => { const [x, y] = dir(i); return <line key={name} x1={C + x * 16} y1={C + y * 16} x2={C + x * R} y2={C + y * R} className="spoke" />; })}
      <polygon points={p.join(' ')} className="blob" />
      {TONES.map((name, i) => { const [x, y] = dir(i), n = on[name] || 0, lx = C + x * (R + 17), ly = C + y * (R + 17);
        return <g key={name}>
          <circle cx={p[i][0]} cy={p[i][1]} r={n ? 6.5 : 4} className={'grip' + (n ? ' on' : '')} />
          <text x={lx} y={ly + 4} textAnchor={Math.abs(x) < 0.2 ? 'middle' : x > 0 ? 'start' : 'end'} className={n ? 'on' : ''} role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={3} aria-valuenow={n} onClick={() => put(name, (n + 1) % 4)}
            onKeyDown={(e) => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); put(name, Math.min(3, Math.max(0, n + d))); } }}>{name}</text>
        </g>; })}
    </svg>
  );
}
export const PacePick = ({ value, onPick }) => <div className="pace" role="radiogroup" aria-label="Pace"><span>Pace</span>{PACES.map((p) => <button key={p} role="radio" aria-checked={p === value} aria-label={p} className={p === value ? 'on' : ''} title={p} onClick={() => onPick(p)}><i /></button>)}<b>{value}</b></div>;
export const GenderPick = ({ t, set }) => <div className="seg gender">{GENDERS.map((g) => <button key={g} className={t.gender === g ? 'on' : ''} onClick={() => set({ gender: g })}><i style={{ background: HUE[g] }} />{g}</button>)}</div>;
