import { useRef, useState } from 'react';
import { X, Plus, ArrowLeft, ArrowRight, Power, Ban, Phone, Radio, RadioTower, Megaphone, Speaker, Disc3, DoorOpen, DoorClosed, Building2, Church, Mountain, Waves, Flame, PawPrint, Footprints, Bird, Ghost, Eye, Sun, Bot, Cpu, Brain, History, Moon, Volume1, Shirt, HardHat, Fan, SlidersHorizontal, Star } from 'lucide-react';
import { EFFECTS, FX_PRESETS, effect, presetFx, strength } from '@shared/sfx.js';
import { Menu, useMenu } from '../../ui/kit.jsx';

const show = (v, p) => `${p.step >= 1 ? Math.round(v) : p.step >= 0.1 ? +v.toFixed(1) : v.toFixed(2)}${p.unit}`;
const LOG = (p) => p.min > 0 && p.max / p.min > 50;
const to = (v, p) => (LOG(p) ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min));
const from = (x, p) => { const v = LOG(p) ? p.min * (p.max / p.min) ** x : p.min + x * (p.max - p.min); return Math.min(p.max, Math.max(p.min, +(Math.round(v / p.step) * p.step).toFixed(3))); };

// Drag up or down, arrow keys, double-click for the usual value.
export function Knob({ p, value, onChange, big }) {
  const start = useRef(), x = to(value, p), a = (-135 + x * 270) * (Math.PI / 180), zero = p.min < 0 && p.max > 0 ? to(0, p) : 0, r = 20;
  const arc = (m, n) => { if (Math.abs(n - m) < 0.002) return ''; const [lo, hi] = m < n ? [m, n] : [n, m], q = (y) => { const b = (-135 + y * 270) * (Math.PI / 180); return `${26 + Math.sin(b) * r} ${26 - Math.cos(b) * r}`; }; return `M${q(lo)}A${r} ${r} 0 ${(hi - lo) * 270 > 180 ? 1 : 0} 1 ${q(hi)}`; };
  const down = (e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); start.current = { y: e.clientY, x }; };
  const move = (e) => { if (!start.current) return; const v = from(Math.min(1, Math.max(0, start.current.x + (start.current.y - e.clientY) / (e.shiftKey ? 600 : 160))), p); if (v !== value) onChange(v); };
  const key = (e) => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); onChange(LOG(p) ? from(Math.min(1, Math.max(0, x + d * 0.01)), p) : Math.min(p.max, Math.max(p.min, +(value + d * p.step).toFixed(3)))); } };
  return (
    <div className={'knob' + (big ? ' big' : '')}>
      <svg viewBox="0 0 52 52" role="slider" tabIndex={0} aria-label={p.label} aria-valuemin={p.min} aria-valuemax={p.max} aria-valuenow={value} aria-valuetext={show(value, p)} onPointerDown={down} onPointerMove={move} onPointerUp={() => { start.current = null; }} onPointerCancel={() => { start.current = null; }} onDoubleClick={() => onChange(p.def)} onKeyDown={key}>
        <path d={arc(0, 1)} className="track" /><path d={arc(zero, x)} className="fill" /><circle cx="26" cy="26" r="13.5" className="knob-c" /><line x1={26 + Math.sin(a) * 5} y1={26 - Math.cos(a) * 5} x2={26 + Math.sin(a) * 11.5} y2={26 - Math.cos(a) * 11.5} className="tick" />
      </svg>
      <b>{show(value, p)}</b><span>{p.label}</span>
    </div>
  );
}

// What is cut from the bottom and the top of the voice, on the scale we hear.
const LO = EFFECTS.highpass.params[0], HI = EFFECTS.lowpass.params[0], W = 420, H = 96, fx = (hz) => (Math.log(hz / 20) / Math.log(1000)) * W, hz = (x) => 20 * 1000 ** (Math.min(W, Math.max(0, x)) / W);
function Curve({ list, put }) {
  const el = useRef(), hold = useRef(), lo = list.find((x) => x.type === 'highpass' && x.enabled)?.params.cutoff_frequency_hz || 20, hi = list.find((x) => x.type === 'lowpass' && x.enabled)?.params.cutoff_frequency_hz || 20000;
  const gain = (f) => (lo > 20 ? 1 / (1 + (lo / f) ** 4) : 1) * (hi < 20000 ? 1 / (1 + (f / hi) ** 4) : 1), y = (g) => 16 - Math.max(-34, 20 * Math.log10(g)) * 2.1;
  const line = Array.from({ length: 85 }, (_, i) => `${i * 5} ${y(gain(hz(i * 5))).toFixed(1)}`).join('L');
  const move = (e) => { if (!hold.current) return; const r = el.current.getBoundingClientRect(), f = Math.round(hz(((e.clientX - r.left) / r.width) * W)); if (hold.current === 'highpass') put('highpass', f <= 24 ? null : { cutoff_frequency_hz: Math.min(LO.max, f, hi / 1.5) }); else put('lowpass', f >= 18500 ? null : { cutoff_frequency_hz: Math.max(HI.min, f, lo * 1.5) }); };
  return (
    <svg ref={el} className="curve" viewBox={`0 0 ${W} ${H}`} onPointerDown={(e) => { const r = el.current.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W; hold.current = Math.abs(x - fx(lo)) < Math.abs(x - fx(hi)) ? 'highpass' : 'lowpass'; el.current.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move} onPointerUp={() => { hold.current = null; }}>
      {[100, 1000, 10000].map((f) => <g key={f}><line x1={fx(f)} x2={fx(f)} y1="0" y2={H} className="spoke" /><text x={fx(f) + 5} y={H - 6}>{f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`}</text></g>)}
      <rect x={fx(85)} y="0" width={fx(3400) - fx(85)} height={H} className="speech" /><path d={`M0 ${H}L${line}L${W} ${H}Z`} className="blob" /><path d={`M${line}`} className="edge" />
      <circle cx={Math.max(7, fx(lo))} cy={y(gain(Math.max(lo, 20)))} r="6.5" className="grip on" /><circle cx={Math.min(W - 7, fx(hi))} cy={y(gain(Math.min(hi, 20000)))} r="6.5" className="grip on" />
    </svg>
  );
}

const MAIN = ['pitch_shift', 'size', 'gain'], ICON = { Phone, Radio, 'Walkie-talkie': RadioTower, Megaphone, Intercom: Speaker, 'Old recording': Disc3, 'Small room': DoorOpen, Hall: Building2, Cathedral: Church, Cave: Mountain, 'Behind a door': DoorClosed, Underwater: Waves, Demon: Flame, Monster: PawPrint, Giant: Footprints, 'Tiny creature': Bird, Ghost, Possessed: Eye, Deity: Sun, Robot: Bot, Android: Cpu, 'Inner thought': Brain, Memory: History, Dream: Moon, Whisper: Volume1, 'Cloth mask': Shirt, Helmet: HardHat, 'Gas mask': Fan };
export default function Effects({ v, set, mine, onSave }) {
  const [name, much = 1] = v.look || [], list = v.fx, [fine, setFine] = useState(!v.look && list.length > 0);
  const base = name && (presetFx(name) || mine.find((m) => m.name === name)?.fx), pick = (n, fx, k = 1) => set({ fx: strength(fx, k), look: [n, k] });
  const tile = (n, fx, Icon, m) => <div key={n + !!m} className={'fx-t' + (n === name ? ' on' : '')}><button aria-pressed={n === name} onClick={() => pick(n, fx)}><Icon size={19} /><span>{n}</span></button>{m && <button className="fx-x" aria-label={`Remove ${n}`} onClick={() => onSave(null, m)}><X size={12} /></button>}</div>;
  return (<>
    <section className="vcard">
      <div className="row fx-bar"><b>{name || (list.length ? 'Your own mix' : 'No effect')}</b>
        {base && <label className="fx-much"><span>Strength</span><input type="range" min="0.2" max="1.5" step="0.05" value={much} onChange={(e) => pick(name, base, +e.target.value)} /><i>{Math.round(much * 100)}%</i></label>}<span className="sp" />
        {list.length > 0 && <button className="btn ghost sm" onClick={() => onSave(list)}><Star size={13} />Save</button>}
        <button className={'btn sm' + (fine ? ' on' : '')} aria-expanded={fine} onClick={() => setFine(!fine)}><SlidersHorizontal size={14} />Fine-tune</button></div>
      {fine && <Rack list={list} save={(fx) => set({ fx, look: undefined })} />}
    </section>
    <section className="vcard">
      {Object.entries({ ...(mine.length ? { Saved: mine.map((m) => [m.name, m.fx, m]) } : {}), ...FX_PRESETS }).map(([group, l], i) => <div key={group} className="fx-g"><h4>{group}</h4><div>{i === 0 && <div className={'fx-t' + (list.length ? '' : ' on')}><button aria-pressed={!list.length} onClick={() => set({ fx: [], look: undefined })}><Ban size={19} /><span>None</span></button></div>}{l.map(([n, fx, m]) => tile(n, fx, m ? Star : ICON[n], m))}</div></div>)}
    </section>
  </>);
}

function Rack({ list, save }) {
  const menu = useMenu();
  // params null takes the effect out. Pitch goes first in the chain, and volume last.
  const put = (type, params) => { const i = list.findIndex((x) => x.type === type); if (!params) return i >= 0 && save(list.filter((_, n) => n !== i)); if (i >= 0) return save(list.map((x, n) => (n === i ? { ...x, enabled: true, params: { ...x.params, ...params } } : x))); save(type === 'gain' ? [...list, effect(type, params)] : [effect(type, params), ...list]); };
  const one = (type) => list.find((x) => x.type === type)?.params[EFFECTS[type].params[0].k] ?? 0;
  const rest = list.map((x, i) => [x, i]).filter(([x]) => ![...MAIN, 'highpass', 'lowpass'].includes(x.type)), edit = (i, x) => save(list.map((y, n) => (n === i ? x : y)));
  const swap = (i, d) => { const j = rest[rest.findIndex(([, n]) => n === i) + d]?.[1]; if (j == null) return; const l = [...list]; [l[i], l[j]] = [l[j], l[i]]; save(l); };
  return (<>
      <div className="fx-main">
        <Knob big p={{ ...EFFECTS.pitch_shift.params[0], label: 'Pitch' }} value={one('pitch_shift')} onChange={(n) => put('pitch_shift', n ? { semitones: n } : null)} />
        <Knob big p={{ ...EFFECTS.size.params[0], label: 'Body size', def: 0 }} value={one('size')} onChange={(n) => put('size', n ? { semitones: n } : null)} />
        <Knob big p={{ ...EFFECTS.gain.params[0], label: 'Volume', min: -20, max: 20 }} value={one('gain')} onChange={(n) => put('gain', n ? { gain_db: n } : null)} />
        <Curve list={list} put={put} />
      </div>
      <div className="fx-rack">
        {rest.map(([x, i], n) => (
          <div key={i} className={'fx' + (x.enabled ? '' : ' off')}>
            <div className="fx-h"><button className="btn ghost icon sm" aria-label={x.enabled ? 'Turn off' : 'Turn on'} onClick={() => edit(i, { ...x, enabled: !x.enabled })}><Power size={13} /></button><b>{EFFECTS[x.type].name}</b>
              {n > 0 && <button className="btn ghost icon sm" aria-label="Earlier" onClick={() => swap(i, -1)}><ArrowLeft size={13} /></button>}{n < rest.length - 1 && <button className="btn ghost icon sm" aria-label="Later" onClick={() => swap(i, 1)}><ArrowRight size={13} /></button>}
              <button className="btn ghost icon sm" aria-label="Remove" onClick={() => save(list.filter((_, k) => k !== i))}><X size={13} /></button></div>
            <div className="knobs">{EFFECTS[x.type].params.map((p) => <Knob key={p.k} p={p} value={x.params[p.k]} onChange={(val) => edit(i, { ...x, params: { ...x.params, [p.k]: val } })} />)}</div>
          </div>))}
        <button className="fx add" onClick={menu.open}><Plus size={16} />Effect</button>
        {menu.anchor && <Menu anchor={menu.anchor} onClose={menu.close} width={180}>{Object.entries(EFFECTS).filter(([k]) => ![...MAIN, 'highpass', 'lowpass'].includes(k)).map(([k, e]) => <button key={k} onClick={() => { save([...list, effect(k)]); menu.close(); }}>{e.name}</button>)}</Menu>}
      </div>
  </>);
}
