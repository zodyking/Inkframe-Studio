// The storyboard: reading a board, and rewriting it without throwing away what is already drawn, filmed or approved.
import { setKey } from './continuity.js';

export const drawn = (f) => !!(f.image || f.video);
export const cutNo = (si, fi) => `${si + 1}-${fi + 1}`;
export const seconds = (f) => +f.duration || 3;
export const runtime = (scenes) => (scenes || []).reduce((a, s) => a + (s.shots || []).reduce((b, f) => b + seconds(f), 0), 0);

// What a panel looks like. Changing any of it takes back the approval, since it was given to another picture.
const LOOK = ['shot', 'angle', 'lens', 'depth', 'view', 'marks', 'on', 'light', 'fx', 'action', 'cast', 'location', 'time', 'mood', 'off', 'prompt', 'image', 'video', 'move', 'speed'];
// A first clip is the approved picture set moving, so it keeps the approval.
export const unapproves = (f, set) => !!f.final && !('final' in set) && LOOK.some((k) => k in set && !(k === 'video' && !f.video) && JSON.stringify(set[k] ?? null) !== JSON.stringify(f[k] ?? null));

// ---------- Rewriting ----------
const ART = ['image', 'takes', 'video', 'reels', 'spoken', 'seek', 'loose', 'drawn', 'filmed', 'by', 'check'];
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const talk = (f) => (f.dialogue || []).filter((d) => d.text?.trim()).map((d) => `${d.speaker || ''}:${norm(d.text)}`).join('|');
const people = (f) => (f.cast || []).map((c) => c.id).sort().join();
function alike(a, b) {
  const x = new Set(norm(a).split(' ').filter(Boolean)), y = new Set(norm(b).split(' ').filter(Boolean));
  if (!x.size || !y.size) return 0;
  return [...x].filter((w) => y.has(w)).length / Math.max(x.size, y.size);
}
// Ways to tell that a rewritten shot is one that was already there, surest first.
const SAME = [
  (a, b) => a.id === b.id,
  (a, b) => talk(a) && talk(a) === talk(b),
  (a, b) => norm(a.action) && norm(a.action) === norm(b.action) && people(a) === people(b),
  (a, b) => people(a) === people(b) && (a.shot || '') === (b.shot || '') && !talk(a) === !talk(b) && alike(a.action, b.action) >= 0.6,
];

// before, after: scene lists. Shots that are still there keep their id, art and recorded lines; approved ones come back
// exactly as they were, even when the rewrite left them out. A picture that no longer fits is flagged by the cut check.
export function keepBoard(before, after) {
  const old = (before || []).flatMap((s) => (s.shots || []).map((f) => ({ f, s }))), pair = new Map(), used = new Set();
  const fresh = (after || []).flatMap((s) => s.shots || []);
  for (const same of SAME) for (const n of fresh) {
    if (pair.has(n)) continue;
    const hit = old.find((o) => !used.has(o) && same(o.f, n));
    if (hit) { pair.set(n, hit); used.add(hit); }
  }
  const ids = new Map([...pair].map(([n, o]) => [n.id, o.f.id])), taken = new Set();
  const settle = (n) => {
    const o = pair.get(n)?.f, bank = n.bank ? { bank: ids.get(n.bank) || n.bank } : {};
    if (!o) return { ...n, ...bank };
    if (o.final) return o;
    const lines = [...(o.dialogue || [])], dialogue = (n.dialogue || []).map((d) => {
      const i = lines.findIndex((x) => x.speaker === d.speaker && norm(x.text) === norm(d.text)); if (i < 0) return d;
      const [x] = lines.splice(i, 1); return { ...d, id: x.id, ...Object.fromEntries(['audio', 'seconds', 'timed', 'color', 'hide'].filter((k) => x[k] !== undefined).map((k) => [k, x[k]])) };
    });
    const art = n.image ? {} : Object.fromEntries(ART.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
    // Its stretch of a clip shared with other shots is as long as it was cut.
    const part = art.video && (o.reels || []).some((r) => r.video === o.video && r.part) ? { duration: o.duration } : {};
    return { ...n, ...bank, ...art, ...part, id: o.id, dialogue };
  };
  const sceneOf = (s) => {
    const from = (s.shots || []).map((n) => pair.get(n)?.s).find(Boolean) || (before || []).find((x) => x.id === s.id);
    const next = { ...s, shots: (s.shots || []).map(settle) };
    if (!from) return next;
    if (!taken.has(from.id)) { taken.add(from.id); next.id = from.id || next.id; }
    // The set is still right while the place, time and light are.
    if (from.plate && !next.plate && setKey(from) === setKey(next)) next.plate = from.plate;
    // The code of a scene goes with its shots; new ones are framed by it until their camera is set.
    if (from.blocking && !next.blocking && next.id === from.id && from.location === next.location) next.blocking = from.blocking;
    if (from.sun !== undefined && next.sun === undefined) next.sun = from.sun;
    return next;
  };
  const out = (after || []).map(sceneOf);
  const place = (id) => { for (const [i, s] of out.entries()) { const j = s.shots.findIndex((f) => f.id === id); if (j >= 0) return [i, j]; } };
  (before || []).forEach((s, si) => (s.shots || []).forEach((f, fi) => {
    if (!f.final || place(f.id)) return;
    const prev = s.shots.slice(0, fi).reverse().map((x) => place(x.id)).find(Boolean), next = !prev && s.shots.slice(fi + 1).map((x) => place(x.id)).find(Boolean);
    const [i, j] = prev ? [prev[0], prev[1] + 1] : next || [Math.min(si, out.length - 1), 0];
    if (out[i]) out[i].shots.splice(j, 0, f); else out.push({ ...s, shots: [f] });
  }));
  return out;
}
