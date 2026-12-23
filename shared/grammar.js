// Film grammar a shot list has to get right before anything is drawn: one voice per clip, faces big enough to
// talk, a view of the place first, and somebody listening.
import { speechSeconds, fitDurations } from './director.js';
import { formatOf } from './schema.js';
import { lookAway } from './thrift.js';
import { isExtra, extraLabel } from './filler.js';

const uid = () => Math.random().toString(36).slice(2, 12);
const FAR = new Set(['Extreme wide', 'Wide', 'Full']);
const lines = (f) => (f.dialogue || []).filter((d) => d.text?.trim() && d.speaker && !['thought', 'caption', 'sfx'].includes(d.kind));
const here = (f, id) => (f.cast || []).some((c) => c.id === id);
const speakers = (f) => [...new Set(lines(f).map((d) => d.speaker))];
const made = (f) => !!(f.video || f.image);

// A voice passed back and forth in one clip ends up in the wrong mouth. Two quick lines are the exception.
export const crowded = (f) => !f.off && speakers(f).length > 1 && (lines(f).length > 2 || speechSeconds(lines(f)) > 5);
// More talk than one clip can hold. Broken at the end of a sentence, it goes on in the next shot.
const LONG = 9;
export const endless = (f) => speechSeconds(lines(f)) > LONG && breaks(f).length > 1;
function pieces(d) {
  if (d.audio || speechSeconds([d]) <= LONG) return [d];
  const out = [];
  for (const s of d.text.match(/[^.!?…。！？]+(?:[.!?…。！？]+["'”’」]*|$)\s*/g) || [d.text]) { const last = out.at(-1); if (last && speechSeconds([{ text: last + s }]) <= LONG) out[out.length - 1] += s; else out.push(s); }
  return out.map((text, i) => ({ ...d, text: text.trim(), ...(i ? { id: uid() } : {}) }));
}
function breaks(f) {
  const turns = [];
  for (const d of (f.dialogue || []).flatMap(pieces)) { const last = turns.at(-1); if (!last || (d.speaker && last.who && d.speaker !== last.who) || speechSeconds(lines({ dialogue: [...last.l, d] })) > LONG) turns.push({ who: d.speaker || last?.who, l: [d] }); else { last.who ||= d.speaker; last.l.push(d); } }
  return turns;
}
// The mouth is too small to read or animate.
export const tooFar = (f) => !f.off && !f.key && FAR.has(f.shot) && lines(f).some((d) => here(f, d.speaker));

// Shots that let a viewer see where the scene is. One belongs in the first two.
const shows = (f) => ['Extreme wide', 'Wide'].includes(f.shot) || (f.cast || []).length !== 1;
const opens = (shots) => shots.length < 4 || shots.slice(0, 2).some(shows);
const opener = (si) => ({ op: 'add_shot', scene: si, first: true, set: { shot: 'Extreme wide', angle: 'High angle', lens: 24, move: 'Crane down', duration: 3, action: 'The place, seen whole' } });

const close = (f, who) => ({ shot: 'Medium close-up', angle: 'Eye level', lens: 50, move: 'Static', on: who });
export const nearer = (f) => { const who = lines(f).find((d) => here(f, d.speaker)).speaker; return { ...close(f, who), view: undefined, bank: undefined, ...((f.cast || []).length > 1 && speakers(f).length > 1 ? { shot: 'Medium', on: 'all' } : {}) }; };

// One shot per turn. The first keeps the shot's id, framing and action; the answers get their own close shot.
export function splitTurns(f, name = () => '') {
  const turns = breaks(f), called = (who) => name(who) || (isExtra(who) ? `The ${extraLabel(who)}` : '');
  if (turns.length < 2) return [f];
  const { at, ...first } = f, base = { location: f.location, time: f.time, mood: f.mood, light: f.light };
  return fitDurations([{ shots: turns.map(({ who, l }, i) => { const dialogue = l.map(({ at, ...d }) => d); return i ? { id: uid(), ...Object.fromEntries(Object.entries(base).filter(([, v]) => v)), ...close(f, who), cast: isExtra(who) ? [] : (f.cast || []).map(({ holds, ...c }) => c), ...(isExtra(who) ? { on: undefined } : {}), action: called(who) ? `${called(who)} ${turns[i - 1].who === who ? 'goes on' : 'answers'}` : '', duration: 2, dialogue } : { ...first, duration: Math.min(+f.duration || 3, 3), dialogue }; }) }])[0].shots;
}

// Runs over a freshly written shot list, before anything has been drawn.
export function polish(scenes, { format = 'limited', speech = true, name } = {}) {
  if (formatOf('anime', format).picture === 'image' || !speech) return scenes;
  return (scenes || []).map((scene) => ({ ...scene, shots: (scene.shots || []).flatMap((f) => ((crowded(f) || endless(f)) && !made(f) ? splitTurns(f, name) : [f])).flatMap((f, i, all) => {
    if (!tooFar(f) || made(f)) return [f];
    // The opening view stays, silent and brief, and the line moves in closer.
    if (f.shot !== 'Full' && (i === 0 || (i === 1 && !shows(all[0])))) return [{ ...f, dialogue: [], duration: 2.5 }, { ...f, ...clean(nearer(f)), id: uid(), link: undefined, view: undefined, bank: undefined, cast: (f.cast || []).map(({ holds, ...c }) => c) }];
    const { view, bank, ...rest } = f; return [{ ...rest, ...clean(nearer(f)) }];
  }) }));
}
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

// What a scene still gets wrong: [{ shot, kind, text, fix }].
export function reviewScene(e, scene, si, name = () => '') {
  const shots = scene.shots || [], out = [], plan = e.data.plan || {};
  const talks = formatOf('anime', e.data.format).picture !== 'image' && plan.sound !== false && plan.speech !== false;
  for (const f of shots) {
    if (!talks || f.video) continue;
    if (crowded(f)) out.push({ shot: f, kind: 'voices', text: `${speakers(f).length} people talk in one clip`, fix: { ops: [{ op: 'split_turns', shot: f.id, names: Object.fromEntries(speakers(f).map((id) => [id, name(id)])) }] } });
    else if (endless(f)) out.push({ shot: f, kind: 'long', text: 'Too much to say in one clip', fix: { ops: [{ op: 'split_turns', shot: f.id, names: Object.fromEntries(speakers(f).map((id) => [id, name(id)])) }] } });
    else if (tooFar(f)) out.push({ shot: f, kind: 'small', text: 'Too far away to see who is talking', fix: { ops: [{ op: 'set_shot', shot: f.id, set: nearer(f) }, ...(opens(shots) && !opens(shots.map((x) => (x === f ? { ...x, ...nearer(x) } : x))) ? [opener(si)] : [])] } });
  }
  if (!opens(shots)) out.push({ shot: shots[0], kind: 'open', text: 'Opens without showing where we are', fix: { ops: [opener(si)] } });
  const said = shots.filter((f) => lines(f).length), people = new Set(said.flatMap(speakers));
  const listens = (f) => (f.cast || []).some((c) => !speakers(f).includes(c.id)) && (f.off || !lines(f).length || f.on === 'all' || (f.cast || []).length > 1);
  if (said.length > 3 && people.size > 1 && !shots.some(listens)) { const f = said.slice(1).find((x) => !made(x) && !x.key && !x.link); if (f) out.push({ shot: f, kind: 'react', text: 'Nobody is ever seen listening', fix: { ops: [{ op: 'set_shot', shot: f.id, set: { view: undefined, bank: undefined, ...lookAway(scene, f) } }] } }); }
  return out;
}
