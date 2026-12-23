// How TV anime saves drawings and clips, applied to a shot list: talk from behind or over the listener's
// reaction, moving the camera over held art, coming back to set-ups already drawn, and shots kept from other episodes.
import { mediumOf, lineSeconds } from './director.js';
import { formatOf } from './schema.js';
import { setKey } from './continuity.js';
import { moveOf } from './stage.js';

const spoken = (f) => (f.dialogue || []).filter((d) => d.text?.trim() && d.speaker && !['thought', 'caption', 'sfx'].includes(d.kind));
const wide = (f) => ['Extreme wide', 'Wide'].includes(f.shot);
const talkers = (scene) => [...new Set((scene.shots || []).flatMap((f) => (f.cast || []).map((c) => c.id)))];
// About one speaking shot in three hides the mouth.
export const OFF_SHARE = 1 / 3;

// Turn a speaking shot so the mouth is not seen: over the shoulder onto a listener, or from behind when nobody listens.
export function lookAway(scene, f) {
  const who = spoken(f)[0]?.speaker; if (!who) return f;
  const here = (f.cast || []).map((c) => c.id), other = here.find((id) => id !== who) || talkers(scene).find((id) => id !== who);
  const cast = [who, other].filter(Boolean).map((id) => (f.cast || []).find((c) => c.id === id) || { id });
  const { view, key, bank, fx, speed, ...rest } = f;
  return other
    ? { ...rest, cast, off: true, shot: 'Over-the-shoulder', angle: 'Eye level', lens: 50, on: other }
    : { ...rest, cast, off: true, shot: 'Medium', angle: 'Eye level', lens: 50, view: { az: 180 } };
}

// Held drawings feel alive when the camera moves over them; the move varies from one to the next.
const DRIFT = ['Push in', 'Pan right', 'Pull out', 'Pan left'];

// Runs over a freshly written shot list. animated: what the delivery format turns into clips.
export function economize(scenes, { format = 'limited', speech = true } = {}) {
  const fmt = formatOf('anime', format), first = new Map(); let turn = 0;
  return (scenes || []).map((scene) => {
    let shots = [...(scene.shots || [])];
    if (fmt.picture !== 'image' && speech) {
      const talk = shots.map((f, i) => i).filter((i) => spoken(shots[i]).length);
      let need = Math.floor(talk.length * OFF_SHARE) - talk.filter((i) => shots[i].off).length;
      // Never a scene's first line, a key shot, a take that runs on, or two turned-away shots in a row.
      for (let k = 1; k < talk.length && need > 0; k++) {
        const i = talk[k], f = shots[i];
        if (f.off || f.key || f.link || f.image || f.video || shots[i + 1]?.link || shots[talk[k - 1]].off || shots[talk[k + 1]]?.off) continue;
        shots[i] = lookAway({ shots }, f); need--;
      }
    }
    // The same shoulder, the same listener: one drawing serves every time the talk comes back to it.
    const seen = {};
    shots = shots.map((f) => {
      if (!f.off || f.bank || f.image) return f;
      const k = [f.shot, f.on, ...(f.cast || []).map((c) => c.id + (c.outfit || ''))].join();
      if (seen[k]) return { ...f, bank: seen[k] };
      seen[k] = f.id; return f;
    });
    // Back at a place already shown from outside: open on the same drawing.
    const open = shots[0];
    if (open && scene.location && wide(open) && !(open.cast || []).length && !open.bank && !open.image) {
      const k = setKey(scene) + open.shot;
      if (first.has(k)) shots[0] = { ...open, bank: first.get(k) }; else first.set(k, open.id);
    }
    if (fmt.picture !== 'video') shots = shots.map((f) => {
      const clip = fmt.picture === 'key' && (f.key || (speech && spoken(f).length && !f.off));
      return clip || f.link || moveOf(f.move).id !== 'Static' || (+f.duration || 3) < 2 ? f : { ...f, move: DRIFT[turn++ % DRIFT.length] };
    });
    return { ...scene, shots };
  });
}

// ---------- Shots worth keeping ----------
// Finished shots without speech from this series, newest episode first: [{ id, ep, epId, shot, image, video, text }].
export function stockOf(ents, { skip, cast, places, limit = 200 } = {}) {
  const name = (id) => ents[id]?.name || '', out = [], seen = new Set();
  const eps = Object.values(ents).filter((e) => e.type === 'episode').sort((a, b) => (b.data.number || 0) - (a.data.number || 0));
  for (const e of eps) for (const s of e.data.scenes || []) for (const f of s.shots || []) {
    if (!f.image || f.bank || f.id === skip || e.id === skip || seen.has(f.image) || spoken(f).length) continue;
    const loc = f.location || s.location, ids = (f.cast || []).map((c) => c.id);
    if (cast && ids.some((id) => !cast.has(id))) continue;
    if (places && loc && !places.has(loc)) continue;
    seen.add(f.image);
    out.push({ id: f.id, epId: e.id, ep: e.data.number, shot: f, scene: s, location: loc, image: f.image, video: f.spoken ? undefined : f.video, text: [f.shot, name(loc), f.time || s.time, ids.map(name).join(' and '), f.action].filter(Boolean).join(', ') });
  }
  // People first, then places: a transformation or a signature move saves more than a skyline.
  return out.sort((a, b) => !!b.video - !!a.video).slice(0, limit);
}
// A stock shot put into this episode: its art and clip, framing and move, at no cost.
export const fromStock = (x) => {
  const { shot, angle, lens, move, speed, fx, depth, on, view, marks, action, seek, light, time } = x.shot;
  return JSON.parse(JSON.stringify({ shot, angle, lens, move, speed, fx, depth, on, view, marks, action, seek, light: light || x.scene.light, time: time || x.scene.time, location: x.location, cast: (x.shot.cast || []).map((c) => ({ ...c })), image: x.image, takes: [x.image], ...(x.video ? { video: x.video, key: true, duration: x.shot.duration } : {}) }));
};

// ---------- What it adds up to ----------
export function savings(e) {
  if (mediumOf(e) !== 'anime') return { away: 0, reused: 0, held: 0, seconds: 0 };
  const fmt = formatOf('anime', e.data.format), out = { away: 0, reused: 0, held: 0, seconds: 0 };
  for (const s of e.data.scenes || []) for (const f of s.shots || []) {
    if (f.bank) out.reused++;
    if (f.off && spoken(f).length) { out.away++; out.seconds += Math.max(4, spoken(f).reduce((a, d) => a + lineSeconds(d), 0)); }
    else if (fmt.picture === 'key' && !f.key && !spoken(f).length && moveOf(f.move).id !== 'Static') out.held++;
  }
  return out;
}
