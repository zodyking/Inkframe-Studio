// Looks a coded scene over the way a camera assistant would: who is hidden, what repeats across a cut, who runs
// through a wall. Suggestions, never blocks: every one of them can be on purpose.
import { visible } from './raster.js';
import { eye, norm, moveOf } from './stage.js';
import { WALKABLE } from './blocking.js';
import { extraLabel } from './filler.js';

const r1 = (x) => Math.round(x * 10) / 10;
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const inside = (s, x, y, z, pad = 0) => {
  const a = ((s.turn || 0) * Math.PI) / 180, dx = x - s.x, dz = z - s.z, lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a), y0 = s.y || 0;
  if (s.k === 'pillar' || s.k === 'ball') return Math.hypot(dx, dz) < s.w / 2 + pad && y > y0 && y < y0 + (s.k === 'ball' ? s.w : s.h);
  return Math.abs(lx) < s.w / 2 + pad && Math.abs(lz) < s.d / 2 + pad && y > y0 + 0.02 && y < y0 + s.h;
};

// [{ id (shot or panel, when it is about one), t (scene seconds), kind, text }]
export function reviewCode(sc, { name = (id) => id, aspectOf = () => 16 / 9 } = {}) {
  const out = [], { b, frames, clock, still } = sc, say = (id) => name(id) || extraLabel(id) || 'Somebody', add = (id, kind, text, t) => out.push({ id, kind, text, t: t == null ? undefined : r1(t) }), solid = (b.set || []).filter((s) => !WALKABLE.has(s.k));
  // People, once for the whole scene.
  for (const id of sc.ids) for (const l of sc.tracks[id].legs) {
    const top = l.moves ? l.len / l.T : 0;
    if (top > 9.5 && !['dash', 'slide'].includes(l.b.pace) && !l.b.leap) add(undefined, 'speed', `${say(id)} covers ${r1(l.len)} m in ${r1(l.T)} s, ${Math.round(top)} m/s`, l.a.t);
    if (!l.moves) continue;
    const hit = !l.b.leap && solid.find((s) => [0.25, 0.5, 0.75, 1].some((u) => { const p = sc.spot(id, l.a.t + l.T * u); return inside(s, p.x, p.y + 0.8, p.z); }));
    if (hit) add(undefined, 'wall', `${say(id)} goes through ${hit.name}`, l.a.t);
  }
  let prev = null, shown = 0;
  frames.forEach((f, i) => {
    const c = clock.get(f.id), own = !!b.shots?.[f.id]?.cam?.length, times = still ? [0] : [0, c.len * 0.33, c.len * 0.66, c.len], cast = sc.castOf(f), views = times.map((t) => sc.look(f.id, t));
    const away = (f.cast || []).map((x) => x.id).filter((id) => !sc.ids.includes(id) && name(id)); if (away.length) add(f.id, 'absent', `${list(away.map(say))} ${away.length > 1 ? 'have' : 'has'} no place in the scene`, c.from);
    // Seen at all, and not only as a sliver behind something.
    if (cast.length) {
      const looks = views.map((v) => visible(sc, v, cast, aspectOf(f)));
      for (const id of cast) {
        const mine = looks.map((l) => l[id]), best = Math.max(...mine.map((m) => m.size)); if (views[0].cam.hide === id) continue;
        if (!mine.some((m) => m.inside)) add(f.id, 'out', `${say(id)} is never in the frame`, c.from);
        else if (best < 0.0004) add(f.id, 'hidden', `${say(id)} is hidden or too small to see`, c.from);
        else if (mine.every((m) => m.hidden > 0.8)) add(f.id, 'hidden', `${say(id)} stays hidden behind something`, c.from);
      }
    }
    const wall = solid.find((s) => views.some((v) => { const p = eye(v.cam).pos; return inside(s, p[0], p[1], p[2], 0.05); })); if (wall) add(f.id, 'camera', `The camera is inside ${wall.name}`, c.from);
    // Two bodies in one place.
    if (cast.length > 1) for (const v of [views[0], views.at(-1)]) { const p = v.people.filter((x) => cast.includes(x.id)), pair = p.flatMap((a, k) => p.slice(k + 1).map((z) => [a, z])).find(([a, z]) => Math.hypot(a.x - z.x, a.z - z.z) < 0.22 && Math.abs(a.y - z.y) < 1); if (pair) { add(f.id, 'overlap', `${say(pair[0].id)} and ${say(pair[1].id)} stand in the same spot`, v.t); break; } }
    if (!still) {
      if (own && c.len > 0.3) { let most = 0; const n = Math.max(4, Math.ceil(c.len * 4)); for (let k = 1, a = sc.camera(f.id, 0); k <= n; k++) { const z = sc.camera(f.id, (c.len * k) / n); if (z.dist > 0.8) most = Math.max(most, Math.abs(norm(z.az - a.az)) / (c.len / n)); a = z; } if (most > 200) add(f.id, 'whirl', `The camera spins at ${Math.round(most)} degrees a second`, c.from); }
      if (prev) {
        const p = clock.get(prev.f.id), gap = c.from - p.to;
        if (gap < -0.35 && c.rate > 0.5) add(f.id, 'again', `Shows ${r1(-gap)} s of action a second time`, c.from);
        else if (gap > 0.6) { const far = cast.map((id) => { const x = sc.spot(id, p.to), z = sc.spot(id, c.from); return [id, Math.hypot(x.x - z.x, x.z - z.z)]; }).filter(([, d]) => d > 1.2); if (far.length) add(f.id, 'skip', `${say(far[0][0])} moves ${r1(far[0][1])} m between the shots, unseen`, p.to); }
        if (!f.link) {
          const A = prev.views.at(-1), B = views[0], both = cast.filter((id) => sc.castOf(prev.f).includes(id)), at = (v, id) => { const x = v.people.find((q) => q.id === id), q = x && v.at(x.parts.chest); return q && q.d > 0.1 && Math.abs(q.x) < 0.95 ? q.x : null; };
          const on = both.map((id) => [id, at(A, id), at(B, id)]).filter((x) => x[1] != null && x[2] != null);
          if (on.length > 1 && (on[0][1] - on[1][1]) * (on[0][2] - on[1][2]) < -0.02) add(f.id, 'line', `${say(on[0][0])} and ${say(on[1][0])} swap sides`, c.from);
          if (on.length && both.length === cast.length && sc.castOf(prev.f).length === cast.length && Math.abs(gap) < 0.6) { const s = Math.abs(Math.log(A.cam.wide / B.cam.wide)), turn = Math.abs(norm(A.cam.az - B.cam.az)) + Math.abs(A.cam.el - B.cam.el); if (turn < 22 && s < 0.28 && moveOf(f.move).id === moveOf(prev.f.move).id) add(f.id, 'jump', 'Jump cut: nearly the same picture twice', c.from); }
        }
      }
      shown = Math.max(shown, c.to);
    }
    prev = { f, views };
  });
  if (!still && frames.length) { const last = Math.max(0, ...sc.ids.flatMap((id) => (b.people[id].keys || []).filter((k, i) => i).map((k) => k.t))); if (last - shown > 0.8) add(frames.at(-1).id, 'cutoff', `The scene goes on for ${r1(last - shown)} s after the last shot`, shown); }
  return out;
}
