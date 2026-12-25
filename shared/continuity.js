// What carries on from shot to shot and scene to scene: place, time, light, clothes and where people stand.
// Every drawing and clip is asked for through here, so a shot never has to repeat what the one before it said.
import { mediumOf, sig, animated } from './director.js';
import { entityFacts, framePrompt } from './compile.js';
import { orderOf, shapeLines } from './pages.js';
import { heightCm } from './height.js';
import { guessCm } from './lineup.js';
import { hasArt } from './workflow.js';
import { extraLabel, extrasOf } from './filler.js';
import { reviewScene } from './grammar.js';
import { flagged, allow } from './takes.js';
import { framingOf, openScene, openStaged, pictureOf, stagedOf, stretchOf } from './blocking.js';
import { reviewCode } from './scenecheck.js';
import { cameraFor, defaultMarks, lensWords, lightWords, blockingWords, effectsOf, sides, mirrored, norm, restAt } from './stage.js';

const low = (s) => String(s || '').trim().toLowerCase();
export const pointOf = (e) => (e.type === 'chapter' ? { track: 'manga', at: e.data.number || 0 } : e.type === 'episode' ? { track: 'anime', at: e.data.number || 0 } : undefined);

// The set a scene plays on. Two scenes with the same place, time and light share one, picture included.
export const setKey = (s) => [s?.location, low(s?.time), low(s?.light)].join('|');
export const plateOf = (e, scene) => scene?.plate || (scene?.location && (e.data.scenes || []).find((s) => s.plate && setKey(s) === setKey(scene))?.plate) || undefined;

// Where each person stands and what they wear by the time this shot starts. Moving somebody, or changing their
// clothes, in one shot holds for the shots after it until it changes again.
export function stateAt(e, scene, f) {
  const scenes = e.data.scenes || [], si = scenes.indexOf(scene), order = [], marks = {}, worn = {}, carried = {}, marked = {};
  // A scene that carries on in the same place at the same time keeps everybody's clothes.
  let from = si; while (from > 0 && scene?.location && setKey(scenes[from - 1]) === setKey(scene)) from--;
  let placed = false, now = '';
  for (let i = Math.max(0, from); i <= si; i++) for (const x of scenes[i]?.shots || []) {
    const past = i < si || (scene.shots || []).indexOf(x) <= (scene.shots || []).indexOf(f);
    // What a shot does to the place shows from the next one on: in the shot itself it is still happening.
    if (past && x !== f && x.leaves !== undefined) now = x.leaves;
    for (const c of x.cast || []) {
      if (i === si && !order.includes(c.id)) order.push(c.id);
      const w = (worn[c.id] ||= {});
      // Clothes first named later in the scene count from its start.
      for (const k of ['outfit', 'form']) if (c[k] !== undefined && (past || (k === 'outfit' && w[k] === undefined))) w[k] = c[k];
      if (past && c.state !== undefined) { w.state = c.state; if (x !== f) marked[c.id] = c.state; }
      if (past && c.holds !== undefined) { w.holds = c.holds; if (x !== f) carried[c.id] = c.holds; }
    }
    if (i === si && past && x.marks) { Object.assign(marks, x.marks); placed = true; }
  }
  return { order, marks: { ...defaultMarks(order), ...marks }, worn, placed, now, carried, marked };
}

// The shot with everything it inherits filled in. This is what gets drawn.
export function settle(e, scene, f) {
  const staged = stagedOf(e, f), stand = staged && standing(staged, f);
  if (mediumOf(e) !== 'anime' || !scene) return stand ? { ...f, ...framingOf(staged), staged, marks: stand, placed: true } : f;
  const st = stateAt(e, scene, f);
  return {
    ...f, location: f.location || scene.location, time: f.time || scene.time, mood: f.mood || scene.mood, light: f.light || scene.light, sun: scene.sun,
    cast: (f.cast || []).map((c) => ({ ...c, outfit: c.outfit ?? st.worn[c.id]?.outfit, form: c.form ?? st.worn[c.id]?.form, holds: c.holds ?? st.worn[c.id]?.holds, ...((c.state ?? st.worn[c.id]?.state) ? { state: c.state ?? st.worn[c.id].state } : {}) })),
    ...(st.now?.trim() ? { now: st.now.trim() } : {}), marks: stand ? { ...st.marks, ...stand } : st.marks, placed: st.placed || !!f.view || !!staged, ...(staged ? { ...framingOf(staged), staged } : {}),
  };
}
// Where the code has everybody at the moment of the picture.
function standing(staged, f) {
  const sc = openStaged(staged), t = sc.world(f.id, restAt({ staged }) * (sc.clock.get(f.id)?.len || 0));
  return Object.fromEntries(sc.ids.map((id) => { const p = sc.person(id, t); return [id, { x: p.x, z: p.z, face: p.face }]; }));
}
export const tall = (c) => (c ? (heightCm(c.data?.height) ?? guessCm(c.data || {})) / 100 : 1.7);
// The people of a settled shot, standing on the set.
export const peopleIn = (g, f) => (f.cast || []).filter((c) => g[c.id]).map((c) => ({ id: c.id, h: tall(g[c.id]), ...(f.marks?.[c.id] || { x: 0, z: 0, face: 0 }) }));

export const neighbor = (scene, f, by = -1) => { const l = scene?.shots || [], i = l.indexOf(f); return i < 0 ? undefined : l[i + by]; };
// The shot this one runs on from without a cut.
export const linkedTo = (scene, f) => (f.link ? neighbor(scene, f) : undefined);
export const linkedNext = (scene, f) => { const n = neighbor(scene, f, 1); return n?.link ? n : undefined; };

// Lens, light, effects and blocking of a settled shot, in words for the image model.
export function stagingLines(g, f) {
  const people = peopleIn(g, f), name = (id) => g[id]?.name || '';
  const fx = effectsOf(f.fx).map((x) => x.still).filter(Boolean);
  const on = f.on && f.on !== 'all' && people.length > 1 ? `The camera is on ${name(f.on)}` : '';
  return [awayWords(g, f), ...carriedWords(g, f), lensWords(f), lightWords(f.light, f.sun, f, people) && `Light: ${lightWords(f.light, f.sun, f, people)}`, on, blockingWords(f, people, name, { placed: f.placed }), fx.length ? `Effects: ${fx.join(', ')}` : ''].filter(Boolean);
}

// Things in people's hands and what earlier shots did to the place. Models forget both unless told every time.
export const carriedWords = (g, f) => [
  ...(f.cast || []).filter((c) => g[c.id] && c.holds?.trim()).map((c) => `${g[c.id].name} has ${c.holds.trim()} with them`),
  ...(f.cast || []).filter((c) => g[c.id] && c.state?.trim()).map((c) => `${g[c.id].name} still shows what happened to them: ${c.state.trim()}`),
  f.now ? `The place has changed since the scene began: ${f.now}` : '',
].filter(Boolean);
// A clip grows out of its picture. Drawn with the action already over, it has nothing left to do.
export const OPENING = 'This is the opening frame of a moving shot: draw the instant the action begins, poses ready, the movement still ahead';

// Somebody talks and the mouth stays out of sight.
export function awayWords(g, f) {
  if (!f.off) return '';
  const who = (f.dialogue || []).find((d) => d.speaker && d.text)?.speaker, name = g[who]?.name || (extraLabel(who) && `The ${extraLabel(who)}`);
  if (!name) return 'Every mouth is closed or out of sight';
  if (!(f.cast || []).some((c) => c.id === who)) return `${name} is speaking from outside the frame and is not drawn. Everyone shown is listening, mouths closed`;
  return `${name} is seen from behind or turned away, mouth hidden from the camera${f.cast.length > 1 ? '. Everyone else is listening, mouths closed' : ''}`;
}

export function shotPrompt(g, { series, e, scene, frame, color }) {
  const f = settle(e, scene, frame), anime = mediumOf(e) === 'anime';
  return framePrompt(g, { series, frame: f, medium: mediumOf(e), color, point: pointOf(e), staging: anime ? [animated(e, f) && OPENING, ...stagingLines(g, f)] : [...shapeLines(e, frame, orderOf(series, e)), ...(f.staged ? stagingLines(g, f) : [])], rtl: orderOf(series, e) === 'rtl' });
}

// The empty set: one picture of the place that every shot of the scene is drawn against.
export function platePrompt(g, { series, e, scene }) {
  const s = series?.data || {}, loc = g[scene.location];
  const facts = loc ? entityFacts(loc, g, { focus: 'visual', point: pointOf(e) }).map(([, v]) => v) : [];
  return [
    [s.animeStyle || 'anime background art, cel shading, cinematic lighting', s.artStyle, s.coloring].filter(Boolean).join(', '),
    `Empty set for an anime scene: ${loc?.name || scene.summary || 'the location'}. A wide view at eye level that shows the whole space and its landmarks clearly`,
    facts.join(', '),
    [scene.time, scene.mood && `${scene.mood} mood`].filter(Boolean).join(', '),
    lightWords(scene.light, scene.sun, {}, []) && `Light: ${lightWords(scene.light, scene.sun, {}, [])}`,
    'No people, no characters, no animals, no text',
    s.negative ? `Avoid: ${s.negative}` : '',
  ].filter(Boolean).join('\n');
}

// Scenes that still need their set drawn: enough new drawings ahead to be worth it, and a place to draw.
export function setsToDraw(e, g) {
  if (mediumOf(e) !== 'anime') return [];
  const keys = new Set(), out = [];
  for (const [i, s] of (e.data.scenes || []).entries()) {
    if (!s.location || (g && !g[s.location]) || plateOf(e, s) || keys.has(setKey(s))) continue;
    const same = e.data.scenes.filter((x) => setKey(x) === setKey(s));
    if (same.flatMap((x) => x.shots || []).filter((f) => !f.image && !f.bank && !f.video).length < 2) continue;
    keys.add(setKey(s)); out.push({ scene: s, index: i });
  }
  return out;
}

// ---------- What a picture and a clip were made from ----------
const PIC = ['off', 'shot', 'angle', 'lens', 'depth', 'light', 'fx', 'action', 'location', 'time', 'mood', 'view', 'on', 'prompt'];
export function pictureSig(e, scene, f) {
  const s = settle(e, scene, f), cast = s.cast || [];
  // Only the marks of people in the shot count: moving somebody else doesn't date this picture.
  return sig([PIC.map((k) => (k === 'prompt' ? !!s.prompt && s.prompt.length : s[k] ?? '')), cast.map((c) => [c.id, c.outfit || '', c.form || '']), s.placed ? cast.map((c) => s.marks?.[c.id]) : 0, s.sun ?? '', ...(s.now || cast.some((c) => c.holds) ? [s.now || '', cast.map((c) => c.holds || '')] : []), ...(cast.some((c) => c.state) ? [cast.map((c) => c.state || '')] : []), ...(s.staged ? [pictureOf(s.staged)] : [])]);
}
export const clipSig = (e, scene, f) => sig([f.image || '', f.move || '', f.speed || '', f.fx || [], f.action || '', (f.dialogue || []).map((d) => [d.speaker, d.text]), linkedNext(scene, f)?.image || '', ...(stagedOf(e, f) ? [stretchOf(stagedOf(e, f))] : [])]);

// ---------- Continuity check ----------
const CODE = ['absent', 'out', 'hidden', 'camera', 'overlap', 'whirl', 'again', 'skip', 'cutoff', 'speed', 'wall'];
const ON_PURPOSE = new Set([...CODE, 'line', 'jump', 'open', 'react', 'maker', 'prompt', 'small']), AS_DRAWN = new Set(['stale', 'maker', 'prompt']);
// [{ id, scene, kind, text, fix }] fix: what the app can do about it (ops for the cut, or 'redraw' | 'reshoot').
export function checkCut(e, g) {
  const out = [], bare = new Set();
  const makers = {};
  for (const s of e.data.scenes || []) for (const f of s.shots || []) if (f.by) makers[f.by] = (makers[f.by] || 0) + 1;
  const main = Object.entries(makers).sort((a, b) => b[1] - a[1])[0]?.[0];
  (e.data.scenes || []).forEach((scene, si) => {
    // A rule broken on purpose is waved through once; an approved picture is not questioned again.
    const add = (f, kind, text, fix) => {
      if (f?.fine?.includes(kind) || (f?.final && AS_DRAWN.has(kind))) return;
      out.push({ id: f?.id, scene: si, kind, text, fix, ...(f && ON_PURPOSE.has(kind) ? { ok: [{ op: 'set_shot', shot: f.id, set: { fine: [...(f.fine || []), kind] } }] } : {}) });
    };
    for (const x of reviewScene(e, scene, si, (id) => g[id]?.name)) add(x.shot, x.kind, x.text, x.fix);
    if (!scene.location && (scene.shots || []).length > 1) add(scene.shots[0], 'place', `Scene ${si + 1} has no location`);
    if (scene.blocking) for (const n of codeNotes(e, scene, g)) { const f = scene.shots.find((x) => x.id === n.id) || scene.shots[0]; if (f) add(f, n.kind, n.text); }
    (scene.shots || []).forEach((raw, i) => {
      const f = settle(e, scene, raw), people = peopleIn(g, f), prevRaw = scene.shots[i - 1];
      for (const c of raw.cast || []) if (g[c.id] && !hasArt(g[c.id]) && !bare.has(c.id)) { bare.add(c.id); add(raw, 'art', `${g[c.id].name} has no reference art`, { design: c.id }); }
      if (raw.image && raw.drawn && raw.drawn !== pictureSig(e, scene, raw)) add(raw, 'stale', 'Set-up changed since it was drawn', 'redraw');
      else if (raw.video && raw.filmed && raw.filmed !== clipSig(e, scene, raw)) add(raw, 'reshoot', 'Changed since it was animated', 'reshoot');
      for (const [k, fix] of [['image', 'redraw'], ['video', 'reshoot']]) { const c = !raw.final && !(k === 'image' && raw.video) && flagged(raw, k); if (c) out.push({ id: raw.id, scene: si, kind: k === 'image' ? 'picture' : 'clip', text: c.bad.map((x) => x.text).join('. '), fix, ok: [{ op: 'set_shot', shot: raw.id, set: { check: allow(raw, k) } }] }); }
      if (raw.image && raw.by && main && raw.by !== main) add(raw, 'maker', 'Drawn by a different model', 'redraw');
      if (raw.prompt) add(raw, 'prompt', 'Uses a hand-written prompt', { ops: [{ op: 'set_shot', shot: raw.id, set: { prompt: undefined } }] });
      if (!prevRaw || f.staged) return;
      const prev = settle(e, scene, prevRaw), before = peopleIn(g, prev);
      // The 180 degree rule: two people keep their sides of the frame across a cut.
      const a = sides(prev, before), b = sides(f, people), both = a.filter((x) => b.includes(x)).slice(0, 2);
      const moved = both.some((id) => raw.marks?.[id]);
      if (both.length === 2 && b.indexOf(both[0]) > b.indexOf(both[1]) && !moved && !raw.link && f.shot !== 'POV') {
        add(raw, 'line', `${g[both[0]].name} and ${g[both[1]].name} swap sides`, { ops: [{ op: 'set_shot', shot: raw.id, set: { view: mirrored(f, both.map((id) => people.find((x) => x.id === id))) } }] });
      }
      // Nearly the same picture twice in a row reads as a mistake.
      const ids = (x) => (x.cast || []).map((c) => c.id).sort().join();
      if (!raw.link && !raw.bank && ids(raw) && ids(raw) === ids(prevRaw) && (raw.shot || 'Medium') === (prevRaw.shot || 'Medium') && (raw.angle || '') === (prevRaw.angle || '') && (raw.on || '') === (prevRaw.on || '') && !(raw.dialogue || []).length && Math.abs(norm(cameraFor(f, people).az - cameraFor(prev, before).az)) < 30) {
        add(raw, 'jump', 'Jump cut: same framing twice', { ops: [{ op: 'set_shot', shot: raw.id, set: { link: true } }] });
      }
    });
  });
  return out;
}

// The code of one scene looked over, kept until the scene or its people change. scene: an episode's scene, or one of scenesOf().
const notesOf = new WeakMap();
export function openCode(e, s, g) {
  const b = s.blocking, frames = s.frames || s.shots || [], still = e.type === 'chapter';
  return openScene(b, { frames, still, shapes: s.shapes, heights: Object.fromEntries(Object.keys(b.people || {}).map((id) => [id, tall(g[id])])) });
}
export function codeNotes(e, s, g, aspectOf) {
  if (!s.blocking || !Object.keys(s.blocking.people || {}).length) return [];
  const sc = openCode(e, s, g), had = notesOf.get(sc); if (had) return had;
  const out = reviewCode(sc, { name: (id) => g[id]?.name || extraLabel(id), aspectOf }); notesOf.set(sc, out); return out;
}
