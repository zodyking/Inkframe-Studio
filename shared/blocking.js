// A coded scene: the set, the people and the things in it, all moving on one clock in seconds. Shots and panels are
// only cameras on that clock, so a cut changes where we look from and never what happened.
// Meters and degrees, the same space as stage.js: +x screen right, +z toward the opening camera, heading 0 looks along +z.
//
// { v, set: [{ id, k, name, x, z, y, w, h, d, turn, color }],
//   props: [{ id, name, k, w, h, d, color, keys: [{ t, x, z, y, turn } | { t, by, hand } | { t, gone }] }],
//   people: { [id]: { keys: [{ t, x, z, y, face, pose, pace, leap, look }] } },
//   shots: { [frameId]: { from, rate, lens, roll, shake, ride, still, cam: [{ t, x, y, z, look, lens, roll }] } } }
// A target (face, look) is { who, part } | { prop } | { x, y, z } | 'ahead' | 'camera'; a face can also be a number.
import { basis, cameraFor, eye, moveOf, norm, projector, ASPECT, lensOf } from './stage.js';
import { bodyOf, poseOf, GROUNDED } from './poses.js';
import { panelAspect } from './pages.js';

const rad = (d) => (d * Math.PI) / 180, deg = (r) => (r * 180) / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, p) => a + (b - a) * p, smooth = (p) => p * p * (3 - 2 * p);
const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 0.03;
const lastAt = (keys, t) => { let i = -1; while (i + 1 < keys.length && keys[i + 1].t <= t + 1e-6) i++; return i; };

export const SHAPES = ['box', 'wall', 'pillar', 'platform', 'steps', 'ramp', 'ball'];
export const WALKABLE = new Set(['platform', 'steps', 'ramp']);
export const THINGS = ['box', 'stick', 'ball'];
export const PACES = ['walk', 'run', 'dash', 'slide', 'back'];
export const emptyBlocking = () => ({ v: 1, set: [], props: [], people: {}, shots: {} });
export const lengthOf = (f) => Math.max(0.2, +f?.duration || 3);

// ---------- The clock ----------
// frames: the shots of the scene in order, or the panels it covers. Each says what stretch of the scene it shows.
export function clockOf(b, frames, still) {
  const out = new Map(); let next = 0;
  for (const f of frames) {
    const s = b.shots?.[f.id] || {}, rate = s.rate ?? 1, from = s.from ?? next, len = still ? 0 : lengthOf(f);
    out.set(f.id, { from, rate, len, to: from + len * rate });
    next = still ? from + 1 : from + len * rate;
  }
  return out;
}

// ---------- The floor ----------
// Height of what somebody standing at x, z stands on.
export function floorAt(set, x, z, top = Infinity) {
  let y = 0;
  for (const s of set || []) {
    if (!WALKABLE.has(s.k)) continue;
    const a = rad(s.turn || 0), dx = x - s.x, dz = z - s.z, lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a);
    if (Math.abs(lx) > s.w / 2 || Math.abs(lz) > s.d / 2) continue;
    // Steps and ramps rise toward their back (-z before turning).
    const up = 0.5 - lz / s.d, n = Math.max(1, Math.round(s.h / 0.18)), h = (s.y || 0) + (s.k === 'platform' ? s.h : s.k === 'ramp' ? s.h * up : (s.h * Math.min(n, Math.floor(up * n) + 1)) / n);
    if (h <= top) y = Math.max(y, h);
  }
  return y;
}

// ---------- Walking ----------
const RAMP = 0.4; // seconds to get going or come to a stop
function track(keys, set) {
  const k = keys.map((x) => ({ ...x })).sort((a, b) => a.t - b.t);
  let x = 0, z = 0;
  for (const q of k) { if (q.x == null) { q.x = x; q.z = z; q.stay = true; } x = q.x; z = q.z; q.high = q.y ?? floorAt(set, q.x, q.z); }
  const v = k.map((q, i) => {
    const a = k[i - 1], b = k[i + 1]; if (!a || !b || near(a, q) || near(q, b) || q.leap || b.leap) return null;
    const A = [(q.x - a.x) / (q.t - a.t || 1), (q.z - a.z) / (q.t - a.t || 1)], B = [(b.x - q.x) / (b.t - q.t || 1), (b.z - q.z) / (b.t - q.t || 1)];
    // Turning right around means stopping first.
    if (A[0] * B[0] + A[1] * B[1] < 0) return null;
    const T = b.t - a.t || 1, m = [(b.x - a.x) / T, (b.z - a.z) / T], most = 1.4 * Math.min(Math.hypot(...A), Math.hypot(...B)), now = Math.hypot(...m) || 1, s = Math.min(1, most / now);
    return m.map((c) => c * s);
  });
  let far = 0;
  const legs = k.slice(1).map((b, i) => {
    const a = k[i], T = Math.max(1e-3, b.t - a.t), moves = !near(a, b), chord = [b.x - a.x, b.z - a.z];
    const ease = b.pace === 'dash' ? 0.08 : RAMP, r0 = v[i] ? 0 : Math.min(ease, T / 2) / T, r1 = v[i + 1] ? 0 : Math.min(ease, T / 2) / T, flat = 1 - (r0 + r1) / 2, run = T * flat;
    const go = (u) => (r0 && u < r0 ? (u * u) / (2 * r0) : r1 && u > 1 - r1 ? flat - ((1 - u) ** 2) / (2 * r1) : u - r0 / 2) / flat;
    const m0 = v[i] ? v[i].map((c) => c * run) : chord, m1 = v[i + 1] ? v[i + 1].map((c) => c * run) : chord;
    const spot = (s) => { const s2 = s * s, s3 = s2 * s, h0 = 2 * s3 - 3 * s2 + 1, h1 = s3 - 2 * s2 + s, h2 = 3 * s2 - 2 * s3, h3 = s3 - s2; return [h0 * a.x + h1 * m0[0] + h2 * b.x + h3 * m1[0], h0 * a.z + h1 * m0[1] + h2 * b.z + h3 * m1[1]]; };
    const at = (t) => spot(go(clamp((t - a.t) / T, 0, 1)));
    // Distance walked, so steps land where the feet are.
    const cum = [0]; if (moves) for (let j = 1, p = at(a.t); j <= 16; j++) { const q = at(a.t + (T * j) / 16); cum.push(cum[j - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); p = q; }
    const leg = { a, b, T, moves, at, base: far, len: cum.at(-1), dist: (t) => { const u = clamp((t - a.t) / T, 0, 1) * 16, j = Math.min(15, Math.floor(u)); return moves ? mix(cum[j], cum[j + 1], u - j) : 0; } };
    far += leg.len; return leg;
  });
  return { keys: k, legs };
}
const legAt = (tr, t) => tr.legs.find((l) => t >= l.a.t && t < l.b.t);
function spotAt(tr, t) {
  const first = tr.keys[0], last = tr.keys.at(-1); if (!first) return { x: 0, z: 0, y: 0, speed: 0, dist: 0 };
  if (t <= first.t) return { x: first.x, z: first.z, y: first.high, speed: 0, dist: 0 };
  const l = legAt(tr, t); if (!l) return { x: last.x, z: last.z, y: last.high, speed: 0, dist: (tr.legs.at(-1)?.base || 0) + (tr.legs.at(-1)?.len || 0) };
  const u = (t - l.a.t) / l.T, [x, z] = l.at(t), e = 0.02, p = l.at(Math.max(l.a.t, t - e)), q = l.at(Math.min(l.b.t, t + e)), dt = Math.min(l.b.t, t + e) - Math.max(l.a.t, t - e);
  const vx = (q[0] - p[0]) / dt, vz = (q[1] - p[1]) / dt;
  return { x, z, leg: l, u, y: null, air: l.b.leap ? 4 * l.b.leap * u * (1 - u) : 0, speed: l.moves ? Math.hypot(vx, vz) : 0, way: l.moves ? deg(Math.atan2(vx, vz)) : null, dist: l.base + l.dist(t) };
}

// ---------- Everybody at a moment ----------
const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);
const kept = new WeakMap();
// heights: { [id]: meters }. frames: see clockOf. still: panels of a page, each one instant.
// shapes: width over height of the frames that are not 16:9.
export function openScene(b, { frames = [], heights = {}, still = false, shapes = {} } = {}) {
  const tag = [still, ...frames, ...frames.map((f) => shapes[f.id]), ...Object.keys(b.people || {}).map((id) => heights[id] || 1.7)], was = kept.get(b);
  const hit = was?.find((x) => same(x.tag, tag)); if (hit) return hit.scene;
  const scene = makeScene(b, frames, heights, still, shapes); kept.set(b, [{ tag, scene }, ...(was || [])].slice(0, 3)); return scene;
}
function makeScene(b, frames, heights, still, shapes) {
  const set = b.set || [], ids = Object.keys(b.people || {}), clock = clockOf(b, frames, still);
  const tracks = Object.fromEntries(ids.map((id) => [id, track(b.people[id]?.keys || [], set)]));
  const tall = (id) => heights[id] || 1.7;
  const spot = (id, t) => { const tr = tracks[id]; if (!tr) return null; const s = spotAt(tr, t); if (s.y == null) { const { a, b: q } = s.leg; s.y = q.leap || a.y != null || q.y != null ? mix(a.high, q.high, s.u) : floorAt(set, s.x, s.z); s.y += s.air; } return s; };
  const thing = (ref) => (b.props || []).find((p) => p.id === ref || p.name === ref);
  // A target as a point. Heads are found without posing anybody, so two people can look at each other.
  const point = (to, t, rough) => {
    if (!to || typeof to === 'string') return null;
    if (to.who) { if (!tracks[to.who]) return null; if (!rough) { const p = person(to.who, t).parts; return p[to.part || 'head'] || p.head; } const s = spot(to.who, t), pose = stance(to.who, t); return [s.x, s.y + tall(to.who) * (GROUNDED[pose] ?? (to.part === 'feet' ? 0.05 : to.part === 'chest' ? 0.75 : 0.92)), s.z]; }
    if (to.prop) { const p = thing(to.prop), q = p && prop(p, t, rough); return q ? q.mid : null; }
    return [to.x || 0, to.y ?? 1.4, to.z || 0];
  };
  const stance = (id, t) => { const k = tracks[id].keys; let i = Math.max(0, lastAt(k, t)); while (i > 0 && !k[i].pose) i--; return k[i]?.pose || 'stand'; };
  const toward = (id, to, t) => { if (typeof to === 'number') return to; const p = point(to, t, true), s = p && spot(id, t); return !p || Math.hypot(p[0] - s.x, p[2] - s.z) < 0.05 ? null : deg(Math.atan2(p[0] - s.x, p[2] - s.z)); };
  // The heading somebody holds at key i: what they were told to face, else the way they came, else as before.
  const headings = {};
  const faceKey = (id, i) => {
    const known = (headings[id] ||= {}); if (known[i] != null) return known[i];
    const { keys, legs } = tracks[id], k = keys[i]; if (!k) return 0;
    let h = k.face != null ? toward(id, k.face, k.t) : null;
    if (h == null && i > 0) { const l = legs[i - 1]; h = l.moves && !['back', 'slide'].includes(k.pace) && !k.leap ? spotAt(tracks[id], k.t - Math.min(0.02, l.T / 4)).way : faceKey(id, i - 1); }
    if (h == null && legs[0]?.moves && !['back', 'slide'].includes(legs[0].b.pace)) h = spotAt(tracks[id], k.t + 0.02).way;
    return (known[i] = h ?? 0);
  };
  const heading = (id, t) => {
    const { keys } = tracks[id], i = lastAt(keys, t); if (i < 0) return faceKey(id, 0);
    const k = keys[i], n = keys[i + 1], live = k.face != null && typeof k.face !== 'number' ? toward(id, k.face, t) ?? faceKey(id, i) : faceKey(id, i); if (!n) return live;
    const turn = (from, to, p) => from + norm(to - from) * smooth(clamp(p, 0, 1)), l = tracks[id].legs[i], T = Math.min(0.4, l.T / 2), end = faceKey(id, i + 1);
    if (!l.moves || ['back', 'slide'].includes(n.pace) || n.leap) return n.face == null && !l.moves ? live : turn(live, end, (t - n.t + Math.max(T, n.leap ? l.T : 0)) / Math.max(T, n.leap ? l.T : 0));
    const way = spotAt(tracks[id], clamp(t, k.t + 0.02, n.t - 0.02)).way ?? live;
    return turn(turn(live, way, (t - k.t) / T), end, (t - n.t + T) / T);
  };
  // Which pose, and how far into it. A pose is reached at its key and held until another one.
  const posed = (id, t) => {
    const { keys } = tracks[id], s = spot(id, t), i = lastAt(keys, t), n = keys[i + 1], now = i < 0 ? keys[0]?.pose || 'stand' : stance(id, t);
    const rising = s.leg?.moves && GROUNDED[now] != null && s.leg.b.pace !== 'slide', from = rising ? 'stand' : now;
    const since = rising ? clamp((t - s.leg.a.t) / Math.min(0.5, s.leg.T / 2), 0, 1) : 1;
    let pose = since < 1 ? blend(poseOf(now), poseOf('stand'), smooth(since)) : poseOf(from);
    if (s.leg?.b.leap) { const u = s.u, w = Math.min(1, u / 0.2, (1 - u) / 0.2); pose = blend(pose, poseOf(n?.pose && n.pose !== now && poseOf(n.pose).air ? n.pose : 'leap'), smooth(clamp(w, 0, 1))); }
    const next = n?.pose || (rising ? 'stand' : null);
    if (next && next !== from && i >= 0) { const T = Math.min(poseOf(next).quick ? 0.18 : 0.5, n.t - keys[i].t), p = clamp((t - n.t + T) / T, 0, 1); if (p > 0) pose = blend(pose, poseOf(next), poseOf(next).quick ? p * p : smooth(p)); }
    return { pose, s };
  };
  const cache = new Map();
  const person = (id, t) => {
    const key = `${id}|${t.toFixed(4)}`, hit = cache.get(key); if (hit) return hit;
    const { pose, s } = posed(id, t), h = tall(id), face = heading(id, t), pace = s.leg?.b.leap ? 'leap' : s.leg?.b.pace, look = gaze(id, t, face, s, h);
    const out = { id, h, x: s.x, y: s.y, z: s.z, face: norm(face), speed: s.speed, air: s.air || 0, ...bodyOf({ h, x: s.x, y: s.y, z: s.z, face, pose, look, speed: s.speed, dist: s.dist, pace }) };
    if (cache.size > 900) cache.clear(); cache.set(key, out); return out;
  };
  // Head turn toward whatever they were last told to look at, eased in.
  const gaze = (id, t, face, s, h) => {
    const { keys } = tracks[id], at = (i) => { while (i >= 0 && keys[i].look === undefined) i--; const to = keys[i]?.look; if (!to || typeof to === 'string') return [0, 0]; const p = point(to, t, true); if (!p) return [0, 0]; const flat = Math.hypot(p[0] - s.x, p[2] - s.z); return [flat < 0.05 ? 0 : clamp(norm(deg(Math.atan2(p[0] - s.x, p[2] - s.z)) - face), -80, 80), clamp(deg(Math.atan2(p[1] - s.y - h * 0.92, Math.max(0.2, flat))), -50, 50)]; };
    const i = lastAt(keys, t), now = at(i), k = keys[i]; if (!k || k.look === undefined || i === 0) return now;
    const was = at(i - 1), p = smooth(clamp((t - k.t) / 0.3, 0, 1)); return [mix(was[0], now[0], p), mix(was[1], now[1], p)];
  };
  // Where a thing is: { mid, dir (unit, its long side), turn } or null while it is not there.
  const prop = (p, t, rough) => {
    const keys = [...(p.keys || [])].sort((a, b) => a.t - b.t), i = Math.max(0, lastAt(keys, t)), k = keys[i], n = keys[i + 1]; if (!k || k.gone || (t < k.t - 1e-6 && keys.length && i === 0 && k.t > 0 && k.enters)) return null;
    const long = Math.max(p.w, p.h, p.d);
    const place = (q, when) => {
      if (q.by) {
        if (!tracks[q.by]) return null;
        if (rough) { const s = spot(q.by, when); return { mid: [s.x, s.y + tall(q.by) * 0.6, s.z], dir: [0, 1, 0], turn: 0 }; }
        const who = person(q.by, when), g = who.grip[q.hand === 'left' ? 'left' : 'right'], out = p.k === 'stick' ? long * 0.38 : Math.min(p.w, p.h, p.d) * 0.4;
        return { mid: g.at.map((v, j) => v + g.dir[j] * out), dir: g.dir, turn: who.face };
      }
      const y = q.y ?? floorAt(set, q.x || 0, q.z || 0);
      return p.k === 'stick' && !q.up ? { mid: [q.x || 0, y + Math.min(p.w, p.h, p.d) / 2, q.z || 0], dir: [Math.sin(rad(q.turn || 0)), 0, Math.cos(rad(q.turn || 0))], turn: q.turn || 0 } : { mid: [q.x || 0, y + p.h / 2, q.z || 0], dir: [0, 1, 0], turn: q.turn || 0 };
    };
    const a = place(k, t); if (!a || !n || n.gone || n.by) return a;
    // Let go of, thrown or moved: it travels to where it is next, ending at that key.
    const T = k.by ? Math.min(n.t - k.t, n.fly || 0.6) : n.t - k.t, u = clamp((t - n.t + T) / Math.max(T, 1e-3), 0, 1); if (u <= 0) return a;
    const from = k.by ? place(k, n.t - T) : a, to = place(n, n.t); if (!from) return to;
    const arc = (k.by || n.fly) ? 0.35 * Math.min(1.5, Math.hypot(to.mid[0] - from.mid[0], to.mid[2] - from.mid[2]) / 4) * 4 * u * (1 - u) : 0;
    const dir = from.dir.map((v, j) => mix(v, to.dir[j], u)), L = Math.hypot(...dir) || 1;
    return { mid: from.mid.map((v, j) => mix(v, to.mid[j], u) + (j === 1 ? arc : 0)), dir: dir.map((v) => v / L), turn: from.turn + norm(to.turn - from.turn) * u };
  };

  // ---------- Cameras ----------
  const frameOf = (id) => frames.find((f) => f.id === id);
  const world = (id, local) => { const c = clock.get(id); return c ? c.from + clamp(local, 0, c.len) * c.rate : 0; };
  const mark = (id, t) => { const p = person(id, t); return { id, h: p.h, x: p.x, z: p.z, face: p.face, y: p.y, low: GROUNDED[stance(id, t)] }; };
  // The cast of a shot, or everyone when it names nobody.
  const castOf = (f) => { return [...new Set([...(f?.cast || []).map((x) => x.id), ...(f?.extras || [])])].filter((id) => tracks[id]); };
  const camera = (id, local = 0) => {
    const f = frameOf(id), s = b.shots?.[id] || {}, t = world(id, local), len = clock.get(id)?.len || 0;
    let c = s.cam?.length ? keyed(s, id, local, t) : auto(f, s, id, local, t, len);
    if (s.shake) { const w = s.shake, n = (a, o) => Math.sin(local * a + o) * 0.6 + Math.sin(local * a * 2.3 + o * 3) * 0.4; c = { ...c, yaw: (c.yaw || 0) + n(5.1, 1) * w * 1.6, pitch: (c.pitch || 0) + n(4.3, 2) * w * 1.3, roll: (c.roll || 0) + n(3.1, 4) * w * 1.2 }; }
    return c;
  };
  // The usual shot size, angle, lens and move, framed on where people really are.
  const auto = (f, s, id, local, t, len) => {
    const c = usual(f, s, id, local, t, len), r = shapes[id]; if (!r || r >= ASPECT - 0.01 || ['POV', 'Over-the-shoulder', 'Insert'].includes(f?.shot)) return c;
    // A narrow panel steps back until the people it is about fit between its sides.
    const at = projector(c), who = castOf(f).filter((x) => !f.on || f.on === 'all' || x === f.on), x = Math.max(0, ...who.map((w) => { const p = person(w, t).parts; return Math.max(...[p.head, p.chest].map((q) => { const o = at(q); return o.d > 0.1 ? Math.abs(o.x) : 0; })) + 0.09 * (1 / Math.max(0.5, at(p.chest).d)); }));
    return { ...c, dist: c.dist * clamp(x / (r * 0.42), 1, 4) };
  };
  const usual = (f, s, id, local, t, len) => {
    const ids = castOf(f), all = ids.length ? ids : Object.keys(tracks).slice(0, 4), g = { ...f, lens: s.lens ?? f?.lens, staged: undefined };
    const put = (when) => all.map((x) => mark(x, when)), cut = clock.get(id).from, ends = put(cut), last = put(clock.get(id).to);
    const move = moveOf(f?.move), p = len ? clamp(local / len, 0, 1) : 0, lift = (c, ps) => { const on = ps.find((x) => x.id === f?.on) || (ps.length === 1 ? ps[0] : null), low = on?.low; return { ...c, aim: [c.aim[0], c.aim[1] * (low ? Math.max(0.35, low) : 1) + (on ? on.y : Math.min(...ps.map((x) => x.y), Infinity) || 0), c.aim[2]] }; };
    const raise = (c, ps) => (ps.length ? lift(c, ps) : c), start = raise(cameraFor(g, ends), ends);
    const drift = ends.length ? Math.max(...ends.map((a, i) => Math.hypot(a.x - last[i].x, a.z - last[i].z))) : 0;
    let c = start;
    if (len && drift > 0.22 * start.wide) {
      // Somebody covers ground: the camera goes along with them, or turns to keep them if it is meant to stand still.
      const n = 5, go = Array.from({ length: n }, (_, i) => { const q = put(clamp(t + (i - 2) * 0.18, cut, clock.get(id).to)); return raise(cameraFor(g, q), q).aim; }), aim = [0, 1, 2].map((j) => go.reduce((a, q) => a + q[j], 0) / n);
      if (['Static', 'Handheld', 'Tilt up', 'Tilt down', 'Crane up', 'Crane down'].includes(move.id)) c = { ...aimed(eye(start).pos, aim, start.fov, start.roll), wide: start.wide, hide: start.hide };
      else c = { ...start, aim };
      // It already travels: sliding as well would outrun them.
      if (move.id === 'Tracking') return { ...c, ...(s.roll != null ? { roll: s.roll } : {}) };
    }
    const out = move.go(c, p); return s.roll != null ? { ...out, roll: out.roll + s.roll } : out;
  };
  const keyed = (s, id, local, t) => {
    const k = [...s.cam].sort((a, b2) => a.t - b2.t), ride = s.ride && tracks[s.ride] ? (() => { const a = spot(s.ride, clock.get(id).from), n = 5, m = Array.from({ length: n }, (_, i) => spot(s.ride, t + (i - 2) * 0.08)); return [0, 1, 2].map((j) => m.reduce((q, x) => q + [x.x, x.y - (x.air || 0), x.z][j], 0) / n - [a.x, a.y, a.z][j]); })() : [0, 0, 0];
    let i = Math.max(0, lastAt(k, local)); const a = k[i], n = k[i + 1], u = n && local > a.t ? (local - a.t) / (n.t - a.t || 1) : 0;
    const smoothU = ease(k, i, u);
    const pos = (q) => [q.x + ride[0], (q.y ?? 1.5) + ride[1], q.z + ride[2]], aim = (q) => { const p = point(q.look, t); return p || (q.look && typeof q.look === 'object' && !q.look.who && !q.look.prop ? [q.look.x, q.look.y, q.look.z] : [0, 1.2, 0]); };
    const swing = (q) => (q.look && !q.look.who && !q.look.prop && s.ride ? aim(q).map((v, j) => v + ride[j]) : aim(q));
    const A = pos(a), L = swing(a), lens = (q) => q.lens ?? s.lens ?? lensOf(frameOf(id)?.lens).mm, roll = (q) => q.roll ?? s.roll ?? 0; if (!n) return aimed(A, L, fovOf(lens(a)), roll(a));
    const B = pos(n), M = swing(n), P = curve(k.map(pos), k.map((q) => q.t), i, smoothU, u);
    return aimed(P || A.map((v, j) => mix(v, B[j], smoothU)), L.map((v, j) => mix(v, M[j], smoothU)), fovOf(1 / mix(1 / lens(a), 1 / lens(n), smoothU)), mix(roll(a), roll(n), smoothU));
  };

  // past: let the scene run on after the shot has ended, for clips sold longer than the shot.
  const lookAt = (id, local, past) => { const f = frameOf(id), c = camera(id, local), k = clock.get(id), t = past && k ? k.from + local * k.rate : world(id, local); return { f, cam: c, t, at: projector(c), people: Object.keys(tracks).map((x) => person(x, t)).filter((p) => p.id !== c.hide), props: things(t) }; };
  const things = (t) => (b.props || []).map((p) => ({ p, ...prop(p, t) })).filter((x) => x.mid);
  const end = Math.max(0, ...ids.flatMap((id) => (b.people[id]?.keys || []).map((k) => k.t)), ...[...clock.values()].map((c) => c.to));
  return { b, frames, shapes, ids, clock, still, tracks, person, spot, stance, things, camera, world, look: lookAt, castOf, mark, end, point: (to, t) => point(to, t) };
}
const blend = (a, b, p) => { const o = { air: p > 0.5 ? b.air : a.air }; for (const k of ['lean', 'side', 'twist', 'pitch', 'nod']) o[k] = mix(a[k] || 0, b[k] || 0, p); for (const k of ['la', 'ra', 'll', 'rl']) o[k] = a[k].map((v, i) => mix(v, b[k][i], p)); return o; };
// A camera that eases away from its first key and into its last, and rolls through the ones between.
function ease(k, i, u) {
  const n = k.length, a = i === 0, z = i >= n - 2; if (a && z) return smooth(u);
  return a ? u * u * (2 - u) : z ? 1 - (1 - u) * (1 - u) * (1 + u) : u;
}
function curve(pts, ts, i, s) {
  if (pts.length < 3) return null;
  const a = pts[i], b = pts[i + 1], T = ts[i + 1] - ts[i], tan = (j) => { const p = pts[j - 1], q = pts[j + 1]; return p && q ? a.map((_, d) => ((q[d] - p[d]) / (ts[j + 1] - ts[j - 1] || 1)) * T) : a.map((_, d) => b[d] - a[d]); };
  const m0 = tan(i), m1 = tan(i + 1), s2 = s * s, s3 = s2 * s;
  return a.map((v, d) => (2 * s3 - 3 * s2 + 1) * v + (s3 - 2 * s2 + s) * m0[d] + (3 * s2 - 2 * s3) * b[d] + (s3 - s2) * m1[d]);
}
export const fovOf = (mm) => deg(2 * Math.atan(20.25 / 2 / Math.max(6, +mm || 35)));
export const mmOf = (fov) => 20.25 / 2 / Math.tan(rad(fov / 2));
// A camera at pos looking at aim, as the rest of the app describes cameras.
export function aimed(pos, aim, fov, roll = 0) {
  const d = pos.map((v, i) => v - aim[i]), dist = Math.max(0.05, Math.hypot(...d)), flat = Math.hypot(d[0], d[2]);
  const c = { aim: [...aim], az: flat < 1e-4 ? 0 : deg(Math.atan2(d[0], d[2])), el: deg(Math.atan2(d[1], flat)), dist, fov, roll, yaw: 0, pitch: 0, slide: 0 };
  return { ...c, wide: 2 * dist * Math.tan(rad(fov / 2)) * ASPECT };
}

// ---------- For the rest of the app ----------
// Any scene in either medium as the same thing: frames in order, and the code they share.
export function scenesOf(e) {
  if (e.type === 'episode') return (e.data.scenes || []).map((s, i) => ({ key: s.id, n: i + 1, title: s.summary || '', location: s.location, time: s.time, mood: s.mood, light: s.light, scene: s, still: false, frames: s.shots || [], labels: (s.shots || []).map((_, j) => `${j + 1}`), blocking: s.blocking }));
  const list = e.data.stagings || [], home = new Map(list.flatMap((s) => Object.keys(s.blocking?.shots || {}).map((id) => [id, s]))), out = [], shapes = {};
  let run = null, where = '', when = '';
  (e.data.pages || []).forEach((p, pi) => (p.panels || []).forEach((f, fi) => {
    const loc = f.location || where, time = f.time || (loc === where ? when : ''), mine = home.get(f.id);
    // Panels run together while they stay in one place, and coded ones stay with the scene they were coded in.
    if (!run || loc !== where || (time && when && time !== when) || (mine && run.staging && mine !== run.staging)) { run = { still: true, frames: [], labels: [], location: loc, time, mood: f.mood, light: f.light, staging: mine }; out.push(run); }
    if (mine && !run.staging) run.staging = mine;
    const [w, h] = String(f.aspect || panelAspect(p.layout, fi) || '').split(':').map(Number); if (w && h) shapes[f.id] = w / h;
    run.frames.push(f); run.labels.push(`${pi + 1}.${fi + 1}`); where = loc; when = time || when;
  }));
  return out.map((s, i) => ({ ...s, shapes, n: i + 1, key: s.staging?.id || s.frames[0].id, title: s.frames[0].action || '', blocking: s.staging?.blocking }));
}
export const sceneFor = (e, id) => scenesOf(e).find((s) => s.frames.some((f) => f.id === id));
// The episode's scenes or the chapter's stagings with one scene's code replaced (undefined takes it away).
export function withBlocking(e, key, blocking, id) {
  if (e.type === 'episode') return { ...e.data, scenes: e.data.scenes.map((s) => (s.id === key ? { ...s, blocking } : s)) };
  const at = scenesOf(e).find((s) => s.key === key), rest = (e.data.stagings || []).filter((s) => s.id !== at?.staging?.id && s.id !== key); if (!at) return e.data;
  if (!blocking) return { ...e.data, stagings: rest };
  // Every panel gets a line, which is what ties it to this scene.
  const clock = clockOf(blocking, at.frames, true), shots = Object.fromEntries(at.frames.map((f) => [f.id, { ...blocking.shots?.[f.id], from: round(clock.get(f.id).from) }]));
  return { ...e.data, stagings: [...rest, { id: at.staging?.id || id, blocking: { ...blocking, shots } }] };
}
const round = (x) => Math.round(x * 100) / 100;

// What settle() hangs on a shot of a coded scene. Heights come later, from the people drawn.
export function stagedOf(e, f) {
  const s = e.type === 'episode' ? { frames: e.data.scenes?.find((x) => x.shots?.includes(f) || x.shots?.some((y) => y.id === f.id)) } : sceneFor(e, f.id);
  const b = e.type === 'episode' ? s.frames?.blocking : s?.blocking, frames = e.type === 'episode' ? s.frames?.shots : s?.frames;
  return b && Object.keys(b.people || {}).length + (b.set || []).length ? { b, frames, id: f.id, still: e.type !== 'episode', shapes: s.shapes } : undefined;
}
export const openStaged = (st, people = []) => openScene(st.b, { frames: st.frames, still: st.still, shapes: st.shapes, heights: Object.fromEntries(people.map((p) => [p.id, p.h])) });
// Seconds into the shot that its picture shows.
export function stillOf(sc, id) {
  const len = sc.clock.get(id)?.len || 0, s = sc.b.shots?.[id] || {}; if (!len) return 0;
  if (s.still != null) return clamp(s.still, 0, len);
  const f = sc.frames.find((x) => x.id === id), who = sc.castOf(f); if (!who.length) return 0;
  const shown = (t) => { const v = sc.look(id, t); return who.filter((w) => { const p = v.people.find((x) => x.id === w), q = p && v.at(p.parts.head); return q && q.d > 0.1 && Math.abs(q.x) < (sc.shapes[id] || ASPECT) / 2 && Math.abs(q.y) < 0.55; }).length; };
  // The opening frame, unless somebody only comes into view later.
  let best = 0, most = shown(0); for (let i = 1; i <= 8 && most < who.length; i++) { const n = shown((len * i) / 8); if (n > most) { most = n; best = (len * i) / 8; } }
  return best;
}
const cut = (v) => (typeof v === 'number' ? Math.round(v * 20) / 20 : v);
const glance = (sc, id, local) => {
  const v = sc.look(id, local), f = sc.frames.find((x) => x.id === id), cast = sc.castOf(f), c = v.cam;
  return [[...c.aim, c.dist, c.az, c.el, c.fov, c.roll, c.yaw, c.pitch].map(cut), v.people.filter((p) => !cast.length || cast.includes(p.id)).map((p) => [p.id, cut(p.x), cut(p.y), cut(p.z), Math.round(p.face / 3), sc.stance(p.id, v.t)])];
};
const place = (b) => (b.set || []).map(({ id, ...s }) => s);
// What a picture shows of the scene, and what a clip does. Changes elsewhere in the scene leave both alone.
export const pictureOf = (st) => { const sc = openStaged(st); return [place(st.b), ...glance(sc, st.id, stillOf(sc, st.id))]; };
export const stretchOf = (st) => { const sc = openStaged(st), len = sc.clock.get(st.id)?.len || 0; return [place(st.b), sc.clock.get(st.id)?.rate, [0, 0.25, 0.5, 0.75, 1].map((u) => glance(sc, st.id, u * len))]; };
// What the camera of a shot amounts to, in the words shots are described with. Only for shots whose code places the camera.
export function framingOf(st) {
  const s = st.b.shots?.[st.id]; if (!s?.cam?.length) return s?.lens ? { lens: s.lens } : {};
  const sc = openStaged(st), c = sc.camera(st.id, stillOf(sc, st.id)), h = 2 * c.dist * Math.tan(rad(c.fov / 2)), e = eye(c), el = deg(Math.asin(clamp((e.pos[1] - e.aim[1]) / Math.max(c.dist, 0.05), -1, 1)));
  const shot = [['Extreme close-up', 0.34], ['Close-up', 0.66], ['Medium close-up', 1.03], ['Medium', 1.65], ['Full', 3.4], ['Wide', 9]].find(([, most]) => h < most)?.[0] || 'Extreme wide';
  return { shot, angle: Math.abs(c.roll) > 7 ? 'Dutch' : el > 62 ? "Bird's eye" : el > 16 ? 'High angle' : el < -40 ? "Worm's eye" : el < -11 ? 'Low angle' : 'Eye level', lens: Math.round(mmOf(c.fov)), move: 'Static' };
}

// The same shot with another framing tried on: its own camera steps aside for the size, angle, lens and move chosen.
export function retaken(f, set) {
  const st = f.staged, on = st && FRAMING.some((k) => k in set); if (!on) return { ...f, ...set };
  const { cam, lens, ...own } = st.b.shots?.[st.id] || {};
  return { ...f, ...set, staged: { ...st, b: { ...st.b, shots: { ...st.b.shots, [st.id]: own } }, frames: st.frames.map((x) => (x.id === st.id ? { ...x, ...set } : x)) } };
}
export const FRAMING = ['shot', 'angle', 'lens', 'view', 'on', 'move'];

// ---------- Editing by hand ----------
const r2 = round;
// What somebody does at second t of the scene: changes the line that is there, or adds one.
export function editPerson(b, id, t, patch, sc) {
  const keys = [...(b.people?.[id]?.keys || [])], i = keys.findIndex((k) => Math.abs(k.t - t) < 0.12), s = sc?.spot(id, t);
  if (i >= 0) keys[i] = clean({ ...keys[i], ...patch }); else keys.push(clean({ t: r2(t), ...(s ? { x: r2(s.x), z: r2(s.z) } : { x: 0, z: 0 }), ...patch }));
  return { ...b, people: { ...b.people, [id]: { ...b.people?.[id], keys: keys.sort((a, z) => a.t - z.t) } } };
}
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
// A camera looked through on screen as a line of code. Pointing at somebody's face or body keeps pointing at them.
export function cameraKey(sc, id, cam, local) {
  const t = sc.world(id, local), at = projector(cam), { pos, aim } = eye(cam), ride = sc.b.shots?.[id]?.ride, a = ride && sc.spot(ride, sc.clock.get(id).from), z = a && sc.spot(ride, t), off = z ? [z.x - a.x, z.y - (z.air || 0) - a.y, z.z - a.z] : [0, 0, 0];
  let look = { x: r2(aim[0] - off[0]), y: r2(aim[1] - off[1]), z: r2(aim[2] - off[2]) }, best = 0.055;
  for (const who of sc.ids) { const p = sc.person(who, t); for (const part of ['head', 'chest', 'hips']) { const q = at(p.parts[part]), d = Math.hypot(q.x, q.y); if (q.d > 0.1 && d < best) { best = d; look = { who, ...(part === 'head' ? {} : { part }) }; } } }
  return { t: r2(local), x: r2(pos[0] - off[0]), y: r2(pos[1] - off[1]), z: r2(pos[2] - off[2]), look, ...(Math.abs(cam.roll || 0) > 0.5 ? { roll: Math.round(cam.roll) } : {}) };
}
// move: keep the camera that is there and travel to this one by now. Otherwise this is the shot's one camera.
export function placeCamera(sc, id, cam, local, move) {
  const b = sc.b, s = b.shots?.[id] || {}, lens = Math.round(mmOf(cam.fov)), key = cameraKey(sc, id, cam, local);
  if (!move) return { ...b, shots: { ...b.shots, [id]: { ...s, lens, roll: undefined, cam: [{ ...key, t: 0 }] } } };
  const was = s.cam?.length ? s.cam : [{ ...cameraKey(sc, id, straight(sc.camera(id, 0)), 0), lens: Math.round(mmOf(sc.camera(id, 0).fov)) }];
  return { ...b, shots: { ...b.shots, [id]: { ...s, cam: [...was.filter((k) => Math.abs(k.t - key.t) > 0.12), { ...key, lens }].sort((a, z) => a.t - z.t) } } };
}
// A camera with its pans and slides worked in, so it can be taken hold of.
export function straight(c) { const { pos, F } = basis(c); return aimed(pos, pos.map((v, i) => v + F[i] * c.dist), c.fov, c.roll); }
// A scene set up from where everybody stands today, for staging by hand.
export function startBlocking(frames, marks, set = []) {
  const ids = [...new Set(frames.flatMap((f) => [...(f.cast || []).map((c) => c.id), ...(f.extras || [])]))];
  return { ...emptyBlocking(), set: structuredClone(set), people: Object.fromEntries(ids.map((id) => [id, { keys: [{ t: 0, x: marks[id]?.x ?? 0, z: marks[id]?.z ?? 0, face: marks[id]?.face ?? 0 }] }])) };
}
// Another scene's set, people and cameras, shot by shot in order.
// What the director said about a scene, one numbered line each, with when and what it is about.
export function talkLines(s, list) {
  const at = (id) => s.labels[s.frames.findIndex((f) => f.id === id)], one = s.still ? 'panel' : 'shot', sec = (t) => `${Math.round(t * 10) / 10} s into`;
  return list.map((c, i) => {
    const a = at(c.f), z = c.f2 && at(c.f2), where = !a ? '' : z ? `from ${sec(c.t || 0)} ${one} ${a} to ${sec(c.t2)} ${one} ${z}` : `${c.t == null || s.still ? '' : `${sec(c.t)} `}${one} ${a}`;
    const spot = c.box && (c.box.length === 2 ? c.box : [(c.box[0] + c.box[2]) / 2, (c.box[1] + c.box[3]) / 2]), on = c.who?.length ? `pointing at ${c.who.join(' and ')}` : spot ? `pointing ${Math.round(spot[0] * 100)}% across and ${Math.round(spot[1] * 100)}% down the picture` : '';
    return `${i + 1}. ${[where, on].filter(Boolean).join(', ')}${where || on ? ': ' : ''}${c.text}`;
  }).join('\n');
}
export function copyBlocking(from, frames) {
  const { past, talk, ...b } = structuredClone(from.blocking), shots = {}; from.frames.forEach((f, i) => { if (frames[i] && b.shots?.[f.id]) shots[frames[i].id] = b.shots[f.id]; });
  return { ...b, shots };
}
