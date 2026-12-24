// A coded shot in words, for models that can't be shown it moving.
import { ASPECT, eye, norm, projector } from './stage.js';
import { mmOf, openStaged } from './blocking.js';
import { POSE_SAY } from './poses.js';
import { figureOf } from './raster.js';

const n1 = (x) => String(Math.round(x * 10) / 10), list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

// What the camera does from the first frame to the last.
export function cameraWords(st, people, name) {
  const sc = openStaged(st, people), len = sc.clock.get(st.id)?.len || 0, a = sc.camera(st.id, 0), z = sc.camera(st.id, len), m = sc.camera(st.id, len / 2), s = st.b.shots?.[st.id] || {};
  const A = eye(a).pos, Z = eye(z).pos, went = Math.hypot(...A.map((v, i) => Z[i] - v)) + 0, near = who(sc, st, a), subject = near ? name(near) : 'the scene', parts = [];
  const ratio = z.dist / a.dist, arc = norm(m.az - a.az) + norm(z.az - m.az), up = Z[1] - A[1], zoom = mmOf(z.fov) / mmOf(a.fov), tilt = norm(z.roll - a.roll);
  if (s.ride && sc.ids.includes(s.ride)) parts.push(`travels along with ${name(s.ride)}, keeping its distance`);
  if (ratio < 0.85) parts.push(`moves in from ${n1(a.dist)} m to ${n1(z.dist)} m`); else if (ratio > 1.18) parts.push(`pulls back from ${n1(a.dist)} m to ${n1(z.dist)} m`);
  if (Math.abs(arc) > 10) parts.push(`arcs ${Math.round(Math.abs(arc))} degrees to its ${arc > 0 ? 'right' : 'left'}`);
  if (Math.abs(up) > 0.35) parts.push(`${up > 0 ? 'rises' : 'drops'} ${n1(Math.abs(up))} m`);
  if (zoom > 1.12 || zoom < 0.89) parts.push(`zooms ${zoom > 1 ? 'in' : 'out'} from ${Math.round(mmOf(a.fov))} mm to ${Math.round(mmOf(z.fov))} mm`);
  if (Math.abs(tilt) > 6) parts.push(`rolls ${Math.round(Math.abs(tilt))} degrees`);
  if (!parts.length) parts.push(went > 0.5 ? 'glides sideways with the action' : 'holds still');
  const high = A[1] < 0.7 ? 'near the ground' : A[1] < 1.25 ? 'at waist height' : A[1] < 1.9 ? 'at eye height' : `${n1(A[1])} m up`;
  return `Camera: starts ${n1(a.dist)} m from ${subject}, ${high}, ${Math.round(mmOf(a.fov))} mm lens; it ${list(parts)}${s.shake ? ', handheld' : ''}${s.rate != null && s.rate < 0.8 ? '. Slow motion' : ''}`;
}
const who = (sc, st, c) => { const f = sc.frames.find((x) => x.id === st.id), t = sc.world(st.id, 0), ids = sc.castOf(f).length ? sc.castOf(f) : sc.ids; return ids.map((id) => { const p = sc.person(id, t); return [id, Math.hypot(p.x - c.aim[0], p.z - c.aim[2])]; }).sort((a, b) => a[1] - b[1])[0]?.[0]; };

// Who does what, second by second, with directions as the camera sees them.
export function actionWords(st, people, name) {
  const sc = openStaged(st, people), c = sc.clock.get(st.id), f = sc.frames.find((x) => x.id === st.id), ids = sc.castOf(f), at = projector(sc.camera(st.id, c.len / 2)), out = [];
  for (const id of ids) for (const l of sc.tracks[id].legs) {
    if (l.b.t <= c.from + 0.05 || l.a.t >= c.to - 0.05) continue;
    const t = Math.min(l.b.t, c.to), a = sc.person(id, Math.max(l.a.t, c.from)).parts.hips, b = sc.person(id, t).parts.hips, A = at(a), B = at(b), far = Math.hypot(b[0] - a[0], b[2] - a[2]), pose = l.b.pose && l.b.t <= c.to ? POSE_SAY[l.b.pose] : '';
    if (far < 0.4 && !pose) continue;
    const go = far < 0.4 ? '' : `${l.b.leap ? 'leaps' : l.b.pace === 'dash' ? 'dashes in a blur' : l.b.pace === 'slide' ? 'slides' : l.b.pace === 'back' ? 'backs away' : far / Math.max(0.1, t - Math.max(l.a.t, c.from)) > 2.4 ? 'runs' : 'walks'} ${Math.abs(B.x - A.x) > 0.25 ? `to screen ${B.x > A.x ? 'right' : 'left'}` : B.d < A.d ? 'toward the camera' : 'away from the camera'}`;
    out.push([t, `by ${n1((t - c.from) / (c.rate || 1))} s ${name(id)} ${[go, pose && `${go ? '' : 'is '}${pose}`].filter(Boolean).join(' and ends ')}`]);
  }
  return out.length ? `Timing: ${out.sort((a, b) => a[0] - b[0]).slice(0, 8).map((x) => x[1]).join('; ')}` : '';
}

// Which colored figure is whom, for everyone the shot's camera sees at some point.
export function figuresIn(st, people, name) {
  const sc = openStaged(st, people), len = sc.clock.get(st.id)?.len || 0, seen = new Set();
  for (const u of len ? [0, 0.25, 0.5, 0.75, 1] : [0]) { const v = sc.look(st.id, u * len); for (const p of v.people) if (Object.values(p.parts).map(v.at).some((q) => q.d > 0.1 && Math.abs(q.x) < ASPECT / 2 && Math.abs(q.y) < 0.5)) seen.add(p.id); }
  return sc.ids.filter((id) => seen.has(id)).map((id) => ({ id, name: name(id), color: figureOf(sc.ids.indexOf(id))[0] }));
}
// For models shown the blocking as a video: take the movement from it and nothing else.
export const filmNote = (st, people, name) => {
  const who = figuresIn(st, people, name);
  return [
    'The reference video (Video 1) is a rough 3D blocking of this exact shot. Follow it second by second: the camera path, lens, height and framing, where everyone stands, which way they face, when and how they move, and what they hold',
    'Take only the movement and the camera from the reference video. Never copy its look: no grey blocks, no plain single-colored figures, no grid on the floor',
    who.length ? `In the reference video ${list(who.map((p) => `the ${p.color} figure is ${p.name}`))}` : '',
    'The first reference image is this shot fully drawn, at its opening frame. The finished clip is hand-drawn 2D TV anime that looks exactly like it: same line art, cel shading, colors, faces, outfits and background',
  ].filter(Boolean);
};
