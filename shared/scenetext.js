// The code of a scene, as people and the AI read and write it. It is only data: nothing in it is ever run.
//
//   box "Water tank" at 4 -3 size 2 2.4 2 turn 20 color dark
//   prop "Sword" stick size 0.05 0.05 1.1
//     0 held by "Kaede"
//   person "Kaede"
//     0 at -3 0 faces "Goro" guard
//     2 at -0.8 0 dash
//   shot 1 from 0 lens 35
//     0 at 2 5 up 1.4 look "Kaede"
//
// "at" is x then z, "up" is height. Times under people and props are seconds on the scene's clock; times under a shot
// count from that shot's first frame.
import { SHAPES, THINGS, PACES, emptyBlocking } from './blocking.js';
import { POSE_NAMES, PARTS } from './poses.js';
import { asExtra, extraLabel, isExtra } from './filler.js';

const num = (v) => String(Math.round(v * 100) / 100 + 0), q = (s) => `"${String(s).replace(/["\n]/g, "'")}"`;
const low = (s) => String(s ?? '').trim().toLowerCase();

// people: { [id]: name } for everyone who may appear. frames: [{ id, label }] in order.
export function printScene(b, { people = {}, frames = [], still } = {}) {
  const name = (id) => q(people[id] || extraLabel(id) || id), thing = (id) => q((b.props || []).find((p) => p.id === id)?.name || id), out = [];
  const target = (to) => (to === 'ahead' || to === 'camera' ? to : to.who ? `${name(to.who)}${to.part && to.part !== 'head' ? ` ${to.part}` : ''}` : to.prop ? thing(to.prop) : `${num(to.x)} ${num(to.z)}${to.y != null ? ` up ${num(to.y)}` : ''}`);
  const at = (k) => `at ${num(k.x)} ${num(k.z)}${k.y != null ? ` up ${num(k.y)}` : ''}`;
  for (const s of b.set || []) out.push(`${s.k} ${q(s.name)} ${at({ ...s, y: s.y || undefined })} size ${num(s.w)} ${num(s.h)} ${num(s.d)}${s.turn ? ` turn ${num(s.turn)}` : ''}${s.color ? ` color ${s.color}` : ''}`);
  for (const p of b.props || []) {
    if (out.length) out.push('');
    out.push(`prop ${q(p.name)} ${p.k} size ${num(p.w)} ${num(p.h)} ${num(p.d)}${p.color ? ` color ${p.color}` : ''}`);
    for (const k of p.keys || []) out.push(`  ${num(k.t)} ${k.gone ? 'gone' : k.by ? `held by ${name(k.by)}${k.hand === 'left' ? ' left' : ''}` : `${at(k)}${k.turn ? ` turn ${num(k.turn)}` : ''}${k.fly ? ` flies ${num(k.fly)}` : ''}`}`);
  }
  for (const [id, p] of Object.entries(b.people || {})) {
    if (out.length) out.push(''); out.push(`person ${name(id)}`);
    for (const k of p.keys || []) out.push(`  ${[num(k.t), k.x != null && at(k), k.pace, k.leap && `leap ${num(k.leap)}`, k.pose, k.face != null && `faces ${typeof k.face === 'number' ? num(k.face) : target(k.face)}`, k.look !== undefined && `looks ${target(k.look)}`].filter(Boolean).join(' ')}`);
  }
  const word = still ? 'panel' : 'shot';
  frames.forEach((f, i) => {
    const s = b.shots?.[f.id]; if (!s) return; if (i === 0 || s.cam?.length || !still) { if (out.length && out.at(-1) !== '') out.push(''); }
    out.push([word, f.label || i + 1, s.from != null && `from ${num(s.from)}`, s.rate != null && `rate ${num(s.rate)}`, s.lens && `lens ${num(s.lens)}`, s.roll && `roll ${num(s.roll)}`, s.shake && `shake ${num(s.shake)}`, s.ride && `with ${name(s.ride)}`, s.still != null && `picture ${num(s.still)}`].filter(Boolean).join(' '));
    for (const k of s.cam || []) out.push(`  ${[num(k.t), `at ${num(k.x)} ${num(k.z)} up ${num(k.y ?? 1.5)}`, k.look && `look ${target(k.look)}`, k.lens && `lens ${num(k.lens)}`, k.roll != null && `roll ${num(k.roll)}`].filter(Boolean).join(' ')}`);
  });
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

const words = (line) => [...line.matchAll(/"([^"]*)"|#.*$|[^\s"]+/g)].filter((m) => !m[0].startsWith('#') || /^#[0-9a-f]{6}\b/i.test(m[0])).map((m) => (m[1] !== undefined ? { name: m[1].trim() } : { w: m[0].replace(/[,;:]$/, '') }));
const isNum = (t) => t && t.w !== undefined && /^[-+]?(\d+\.?\d*|\.\d+)s?$/i.test(t.w);
const SYN = { facing: 'faces', face: 'faces', looks: 'looks', look: 'looks', looking: 'looks', height: 'up', y: 'up', standing: 'stand', sitting: 'sit', kneeling: 'kneel', crouching: 'crouch', lying: 'lie', running: 'run', walking: 'walk', dashes: 'dash', dashing: 'dash', walks: 'walk', runs: 'run', slides: 'slide', backs: 'back', backward: 'back', leaps: 'leap', jump: 'leap', jumps: 'leap', handheld: 'shake', ride: 'with', follow: 'with', rides: 'with', colour: 'color', holds: 'stay', fight: 'guard', strike: 'slash' };

// Text back into a scene. errors: [{ line, text }]; the scene holds everything that could be read.
// ids for the set and props are kept from `was` by name, so undo and drags keep working.
export function parseScene(text, { people = {}, frames = [], was } = {}) {
  const b = { ...emptyBlocking() }, errors = [], byName = new Map(Object.entries(people).map(([id, n]) => [low(n), id])), byFirst = new Map();
  for (const [id, n] of Object.entries(people)) { const f = low(n).split(/\s+/)[0]; byFirst.set(f, byFirst.has(f) ? null : id); }
  const later = []; // names that may be declared further down
  let on = null, count = 0; const lines = String(text || '').replace(/^```\w*\s*$/gm, '').split(/\r?\n/);
  const who = (n) => byName.get(low(n)) || byFirst.get(low(n)) || Object.keys(b.people).find((id) => isExtra(id) && low(extraLabel(id)) === low(n));
  lines.forEach((raw, li) => {
    const t = words(raw); if (!t.length || (t.length === 1 && ['set', 'props', 'people', 'shots', 'panels', 'scene', 'auto', 'cast'].includes(low(t[0].w)))) return;
    const bad = (m) => errors.push({ line: li + 1, text: m });
    let i = 0; const peek = () => t[i], word = () => { const w = low(t[i]?.w); return SYN[w] || w; }, more = () => i < t.length;
    const n = (what, dflt) => { if (isNum(t[i])) return parseFloat(t[i++].w); if (dflt === undefined) bad(`${what} needs a number`); return dflt; };
    const target = () => {
      const x = peek(); if (!x) { bad('Look at what?'); return undefined; }
      if (isNum(x)) { const X = n(), Z = n('A point'); let Y; if (word() === 'up') { i++; Y = n('up'); } return { x: X, z: Z, ...(Y != null ? { y: Y } : {}) }; }
      if (x.w && ['ahead', 'forward', 'camera', 'nothing'].includes(low(x.w))) { i++; return low(x.w) === 'camera' ? 'camera' : 'ahead'; }
      i++; const nm = x.name ?? x.w, ref = {}; let part = '';
      if (t[i]?.w) { const two = `${low(t[i].w)} ${low(t[i + 1]?.w)}`; if (PARTS.includes(two)) { part = two; i += 2; } else if (PARTS.includes(low(t[i].w).replace(/^face$/, 'head'))) { part = low(t[i].w).replace(/^face$/, 'head'); i++; } }
      later.push({ ref, nm, part, line: li + 1 }); return ref;
    };
    const color = () => { const x = t[i++]; return x?.w || x?.name; };
    const head = word();
    if (SHAPES.includes(head) || (head === 'cylinder' || head === 'sphere')) {
      const k = head === 'cylinder' ? 'pillar' : head === 'sphere' ? 'ball' : head; i++; const s = { k, name: t[i]?.name !== undefined ? t[i++].name : `${k} ${b.set.length + 1}`, x: 0, z: 0, w: 1, h: 1, d: 1 };
      while (more()) { const w = word(); i++; if (w === 'at') { s.x = n('at', 0); s.z = n('at', 0); } else if (w === 'up') s.y = n('up', 0); else if (w === 'size') { s.w = n('size', 1); s.h = n('size', s.w); s.d = n('size', k === 'wall' ? 0.2 : s.w); } else if (w === 'turn') s.turn = n('turn', 0); else if (w === 'color') s.color = color(); else { bad(`"${t[i - 1].name ?? t[i - 1].w}" is not part of a ${k}`); break; } }
      for (const d of ['w', 'h', 'd']) s[d] = Math.min(400, Math.max(0.02, Math.abs(s[d]) || 0.02));
      b.set.push(s); on = null; return;
    }
    if (head === 'prop') {
      i++; const p = { name: t[i]?.name !== undefined ? t[i++].name : `prop ${b.props.length + 1}`, k: 'box', w: 0.3, h: 0.3, d: 0.3, keys: [] };
      while (more()) { const w = word(); i++; if (THINGS.includes(w)) p.k = w; else if (w === 'size') { p.w = n('size', 0.3); p.h = n('size', p.w); p.d = n('size', p.w); } else if (w === 'color') p.color = color(); else if (w === 'held') { if (word() === 'by') i++; const r = {}; later.push({ ref: r, nm: peek()?.name ?? peek()?.w, line: li + 1, hold: p }); i++; p.keys.push({ t: 0, r }); if (word() === 'left') { i++; p.keys[0].hand = 'left'; } } else { bad(`"${t[i - 1].name ?? t[i - 1].w}" is not part of a prop`); break; } }
      for (const d of ['w', 'h', 'd']) p[d] = Math.max(0.01, Math.abs(p[d]) || 0.01);
      b.props.push(p); on = { prop: p }; return;
    }
    if (head === 'person') {
      i++; const x = t[i++], nm = x?.name ?? x?.w; if (!nm) return bad('Who?');
      const id = who(nm) || asExtra(nm); if (!b.people[id]) b.people[id] = { keys: [] }; byName.set(low(nm), id); on = { person: b.people[id] };
      if (more()) bad('Put what they do on the lines below'); return;
    }
    if (head === 'shot' || head === 'panel') {
      i++; const label = isNum(t[i]) || t[i]?.w ? t[i++].w : '', f = frames.find((x) => x.label === label) || (head === 'shot' ? frames[parseInt(label, 10) - 1] : undefined) || (label ? undefined : frames[count]);
      count++; if (!f) { on = { skip: true }; return bad(`There is no ${head} ${label}`); }
      const s = {}; b.shots[f.id] = s; on = { shot: s };
      while (more()) { const w = word(); i++; if (w === 'from') s.from = Math.max(0, n('from', 0)); else if (w === 'rate') s.rate = Math.max(0, Math.min(8, n('rate', 1))); else if (w === 'lens') s.lens = Math.max(6, Math.min(400, n('lens', 35))); else if (w === 'roll') s.roll = n('roll', 0); else if (w === 'shake') s.shake = Math.min(3, Math.abs(n('shake', 0.4))); else if (w === 'picture') s.still = Math.max(0, n('picture', 0)); else if (w === 'with') { const r = {}; later.push({ ref: r, nm: peek()?.name ?? peek()?.w, line: li + 1, ride: s }); i++; } else if (w === 'auto') continue; else { bad(`"${t[i - 1].name ?? t[i - 1].w}" is not part of a ${head}`); break; } }
      return;
    }
    if (!isNum(t[0])) return bad(`"${t[0].name ?? t[0].w}" is not a scene word`);
    if (!on) return bad('Nobody named above this line');
    if (on.skip) return;
    const k = { t: Math.max(0, Math.min(3600, n())) };
    if (on.shot) {
      if (word() === 'auto') return;
      while (more()) { const w = word(); i++; if (w === 'at') { k.x = n('at', 0); k.z = n('at', 0); } else if (w === 'up') k.y = n('up', 1.5); else if (w === 'looks') { if (word() === 'at') i++; k.look = target(); } else if (w === 'lens') k.lens = Math.max(6, Math.min(400, n('lens', 35))); else if (w === 'roll') k.roll = n('roll', 0); else { bad(`"${t[i - 1].name ?? t[i - 1].w}" is not a camera word`); break; } }
      const last = on.shot.cam?.at(-1); if (k.x == null) { if (!last) return bad('The first camera line needs a place: at x z'); k.x = last.x; k.z = last.z; k.y ??= last.y; }
      k.y ??= last?.y ?? 1.5; if (!k.look) { if (!last?.look) return bad('Look at what?'); k.look = last.look; k.same = true; }
      (on.shot.cam ||= []).push(k); return;
    }
    if (on.prop) {
      while (more()) { const w = word(); i++; if (w === 'at') { k.x = n('at', 0); k.z = n('at', 0); } else if (w === 'up') k.y = n('up', 0); else if (w === 'turn') k.turn = n('turn', 0); else if (w === 'gone') k.gone = true; else if (w === 'flies') k.fly = Math.max(0.05, n('flies', 0.6)); else if (w === 'held') { if (word() === 'by') i++; k.r = {}; later.push({ ref: k.r, nm: peek()?.name ?? peek()?.w, line: li + 1, key: k }); i++; } else if (w === 'left' || w === 'right') { if (w === 'left') k.hand = 'left'; } else { bad(`"${t[i - 1].name ?? t[i - 1].w}" is not a prop word`); break; } }
      if (k.x == null && !k.r && !k.gone) return bad('Say where it is: at x z, or held by somebody'); on.prop.keys.push(k); return;
    }
    while (more()) {
      const x = peek(), w = word(); i++;
      if (w === 'at') { k.x = n('at', 0); k.z = n('at', 0); } else if (w === 'up') k.y = n('up', 0); else if (w === 'leap') k.leap = Math.max(0.05, n('leap', 0.5)); else if (w === 'faces') { if (isNum(peek()) && !isNum(t[i + 1])) k.face = n(); else k.face = target(); } else if (w === 'looks') { if (word() === 'at') i++; k.look = target(); } else if (PACES.includes(w)) k.pace = w; else if (POSE_NAMES.includes(w)) k.pose = w; else if (w === 'stay') continue; else { bad(`"${x.name ?? x.w}" is not a pose or a move`); break; }
    }
    if (k.face === 'ahead') delete k.face;
    on.person.keys.push(k);
  });
  // Names, now that everything has been read.
  for (const { ref, nm, part, line, ride, key, hold } of later) {
    const p = who(nm), th = b.props.find((x) => low(x.name) === low(nm)), sh = b.set.find((x) => low(x.name) === low(nm));
    if (p && b.people[p]) { if (ride) ride.ride = p; else if (key || hold) ref.by = p; else { ref.who = p; if (part && part !== 'head') ref.part = part; } } else if (th && !ride && !key && !hold) ref.prop = th; else if (sh && !ride && !key && !hold) Object.assign(ref, { x: sh.x, z: sh.z, y: Math.round(((sh.y || 0) + sh.h / 2) * 100) / 100 }); else { errors.push({ line, text: `Nobody and nothing here is called "${nm ?? ''}"` }); if (!key && !hold && !ride) Object.assign(ref, { x: 0, z: 0, y: 1.2 }); }
  }
  const old = (list, x) => list?.find((y) => low(y.name) === low(x.name))?.id, taken = new Set();
  const fresh = (x, list, pre, i) => { let id = old(list, x); if (!id || taken.has(id)) { let k = i + 1; id = `${pre}${k}`; while (taken.has(id) || list?.some((y) => y.id === id)) id = `${pre}${++k}`; } taken.add(id); return id; };
  b.set = b.set.map((s, i) => ({ id: fresh(s, was?.set, 's', i), ...s }));
  b.props = b.props.map((p, i) => ({ id: fresh(p, was?.props, 'p', i), ...p }));
  for (const { ref } of later) if (ref.prop) ref.prop = b.props.find((p) => p.name === ref.prop.name)?.id;
  for (const p of b.props) p.keys = p.keys.map(({ r, ...k }) => (r ? (r.by ? { ...k, by: r.by } : null) : k)).filter(Boolean).sort((a, z) => a.t - z.t);
  for (const p of Object.values(b.people)) p.keys = p.keys.sort((a, z) => a.t - z.t).filter((k, i, all) => all[i + 1]?.t !== k.t || (Object.assign(all[i + 1], { ...k, ...all[i + 1] }), false));
  for (const s of Object.values(b.shots)) { if (s.cam) s.cam = s.cam.map(({ same: _, ...k }) => k).sort((a, z) => a.t - z.t); }
  return { blocking: JSON.parse(JSON.stringify(b)), errors: errors.sort((a, z) => a.line - z.line) };
}

// Told to the AI. One page, with an example.
export const SCENE_LANGUAGE = `The scene language. Meters, seconds, degrees. "at x z" is a place on the floor: +x is right and +z is toward the opening camera, so -z is deeper into the set. "up y" is height above the ground. Heading 0 looks along +z (toward the opening camera), 90 looks along +x.
SET, one line each: KIND "Name" at x z size width height depth [up y] [turn degrees] [color grey|light|dark|wood|stone|water|green]
  kinds: ${SHAPES.join(', ')}. People stand on top of platforms, steps and ramps by themselves; steps and ramps rise toward -z before turning. A room is walls with the side toward the cameras left open, or cameras kept inside.
PROPS that matter: prop "Name" ${THINGS.join('|')} size w h d [color]   then lines: TIME held by "Person" [left] | TIME at x z [up y] [turn d] [flies seconds] | TIME gone
PEOPLE: person "Name"   then lines in time order: TIME [at x z] [up y] [pace] [leap height] [pose] [faces "Person"|degrees|x z] [looks "Person"|"Prop"|x z up y|ahead]
  A line says where they ARE and how they look at that second. They travel from the line before to this one and arrive exactly then, turning into their path by themselves. To stand still for a while, repeat the place at both ends. A line without "at" stays put.
  paces: walk and run come from the speed, so leave them out; dash is an inhuman burst; slide moves without steps (skidding, thrown, gliding); back walks backwards while facing the way given.
  leap 1.2 means they arrive by jumping, 1.2 m high on the way.
  poses, held until another one is named: ${POSE_NAMES.join(', ')}. Quick ones (punch, kick, slash, block, recoil, fall) hit exactly on their line; put windup or guard before and guard or stand after.
SHOTS, in order: shot N from TIME [rate R] [lens mm] [roll d] [shake 0.2-1] [with "Person"] [picture s]
  from: the second of the scene at which this shot begins. The shot plays its own length from there. Continuous action means the next shot starts where this one ended. rate 0.3 is slow motion.
  with "Person": the camera travels along with them; its places are where it stands as the shot begins.
  Then camera lines, times counted from the shot's own start: TIME at x z up y look "Person" [head|eyes|chest|hips|hand|feet] | look x z up y [lens mm] [roll d]. One line is a locked camera; two or more move it. Without camera lines the shot is framed from its size, angle and move.
Example, two shots of 2 s:
platform "Dojo floor" at 0 0 size 12 0.2 10
wall "Back wall" at 0 -5 size 12 3.4 0.2
prop "Sword" stick size 0.04 0.04 1
  0 held by "Kaede"
person "Kaede"
  0 at -2.6 0 guard faces "Goro"
  2 at -2.6 0 windup
  2.8 at -0.7 0 dash slash
  4 at -0.7 0 guard
person "Goro"
  0 at 1.8 0.2 stand faces "Kaede"
  2.7 block
  3.4 at 2.6 0.2 slide guard
shot 1 from 0 lens 28
  0 at 0 6.4 up 1.5 look 0 0 up 1
shot 2 from 2 lens 35
  0 at 4 2.2 up 1.6 look "Kaede"
  2 at 3.6 2.6 up 1.3 look "Kaede" chest`;
export const PANEL_LANGUAGE = SCENE_LANGUAGE.replace('SHOTS, in order: shot N from TIME', 'PANELS, in order: panel P.N from TIME').replace('The shot plays its own length from there. Continuous action means the next shot starts where this one ended. rate 0.3 is slow motion.', 'A panel is that one instant, so give each the strongest moment. Several panels can share a second, seen from different places. One camera line each, at time 0.').replace(/shot 1 from/, 'panel 1.1 from').replace(/shot 2 from 2 /, 'panel 1.2 from 2.8 ').replace(/\n {2}2 at 3\.6 2\.6.*$/, '').replace('two shots of 2 s', 'two panels');
