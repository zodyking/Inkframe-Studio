// Prompts for production pictures: labelled references, shot grids and clip motion.
import { extraLabel, extraLines, extrasOf, extraVoice } from './filler.js';
import { awake, giftLook, lit } from './gifts.js';
import { castVisual, entityFacts, optimizePrompt, refImages } from './compile.js';
import { isMono } from './palette.js';
import { frames, mediumOf } from './director.js';
import { dressed, wearing, uniformPic } from './uniforms.js';
import { SIZES, seen, moveOf, SPEEDS, effectsOf } from './stage.js';
import { styleWords } from './style.js';
import { describe, traitsOf } from './voices.js';
import { peopleIn, stagingLines, carriedWords, OPENING } from './continuity.js';
import { actionWords, cameraWords, filmNote } from './scenewords.js';

const SPOT = ['top left', 'top right', 'bottom left', 'bottom right'];
const framing = (f) => [f.shot && (/shot|view|pov|insert|over/i.test(f.shot) ? f.shot : `${f.shot} shot`), f.angle].filter(Boolean).join(', ');

// The sheet views that help a shot most: the front always, plus the face for close shots and the back for people seen from behind.
function extraView(g, f, c) {
  const e = g[c.id], views = e?.data?.views || [], pick = (slot) => views.find((v) => v.slot === slot)?.asset;
  const size = SIZES[f.shot]?.h ?? 2, near = size < 1 && f.shot !== 'Insert';
  if (f.marks) { const who = seen(f, peopleIn(g, f)).find((x) => x.id === c.id); if (who && (who.over || Math.abs(who.turn) > 125)) return pick('Back') && { asset: pick('Back'), note: `${e.name} from behind` }; }
  return near && pick('Close-up') ? { asset: pick('Close-up'), note: `${e.name}'s face up close` } : null;
}

// Reference pictures with a note telling the model what each one is for.
// plate: the scene's empty set. follows: the shot this one runs on from. before: an earlier drawing from the same
// scene. look: a drawing from another scene of the episode, so the whole episode is drawn by one hand.
export function labelledRefs(g, list, { plate, follows, before, look, point } = {}) {
  const out = [], seenRefs = new Set();
  const add = (asset, note) => { if (asset && !seenRefs.has(asset)) { seenRefs.add(asset); out.push({ asset, note }); } };
  // Clothes pictured on their own (a uniform, an outfit) come after the people, one picture for everyone wearing them.
  const clothes = new Map();
  for (const f of list) for (const c of dressed(g, f, point)) {
    const e = g[c.id]; if (!e) continue;
    const w = c.form ? null : wearing(e, g, { outfit: c.outfit, point });
    const pic = w?.kind === 'uniform' ? uniformPic(w.u) : c.outfit && w?.kind === 'own' ? w.item.image?.find((x) => x?.asset)?.asset : null;
    if (!pic && w?.kind !== 'uniform') { add(refImages(g, { cast: [c] })[0], `${e.name}'s design. Keep this exact face, hair, build, outfit and colors`); continue; }
    add(refImages(g, { cast: [{ id: c.id }] })[0], `${e.name}'s design. Keep this exact face, hair and build. ${e.name} wears the ${w.name} instead of the clothes shown here${pic ? '' : ', as described in the text'}`);
    if (pic) clothes.set(pic, { name: w.name, who: [...new Set([...(clothes.get(pic)?.who || []), e.name])] });
  }
  for (const [pic, { name, who }] of clothes) add(pic, `the ${name}, worn by ${who.join(' and ')}. Copy its garments, emblem and colors exactly, and nothing else from this picture`);
  // A second view only when the shot is small enough to leave the model room for it.
  if (list.length === 1 && (list[0].cast || []).length < 4) for (const c of list[0].cast || []) { const x = extraView(g, list[0], c); if (x) add(x.asset, `${x.note}, the same character`); }
  if (plate) add(plate, 'the set where this happens. Same place, landmarks, light and colors, seen from this shot\'s own camera position');
  for (const f of list) { const loc = g[f.location]; if (loc) add(refImages(g, { location: f.location, time: f.time, action: f.action })[0], `the setting, ${loc.name}. Keep its architecture and palette`); }
  if (follows) add(follows, 'the moment just before this one, with no cut between them. Same people in the same places, same clothes, light and weather; only what the text describes has changed');
  if (before) add(before, 'an earlier shot of this scene. Match its light, color and line quality, not its composition');
  else if (look) add(look, 'another scene of this episode. Match only how it is drawn: line weight, shading, color treatment and proportions, never its place, light or composition');
  return out;
}

// Can this frame share a drawing? Manga panels with lines can't: their lettering is part of the art.
export const wordless = (e, f) => mediumOf(e) === 'anime' || !(f.dialogue || []).some((d) => d.text?.trim());

// Split pictures still to draw into grids of four. Anime stays inside one scene; manga runs on across pages.
// Leftovers of three share a grid with a spare cell; one or two are drawn alone.
export function gridGroups(e, paths, aspectOf) {
  const want = new Set(paths), runs = [], out = [];
  for (const x of frames(e)) {
    if (!want.has(x.path)) continue;
    if (!wordless(e, x.f)) { out.push([x.path]); continue; }
    const key = `${mediumOf(e) === 'anime' ? x.group : ''}|${aspectOf(x)}`, last = runs.at(-1);
    if (last?.key === key) last.paths.push(x.path); else runs.push({ key, paths: [x.path] });
  }
  for (const r of runs) for (let i = 0; i < r.paths.length; i += 4) {
    const four = r.paths.slice(i, i + 4);
    if (four.length > 2) out.push(four); else four.forEach((p) => out.push([p]));
  }
  return out;
}

export function gridPrompt(g, { series, list, medium, color, point, opens = () => false }) {
  const s = series?.data || {};
  const style = styleWords(s, medium, { webtoon: color });
  const anime = medium === 'anime';
  const cast = [...new Map(list.flatMap((f) => dressed(g, f, point)).map((c) => [`${c.id}|${c.outfit || ''}|${c.form || ''}`, c])).values()];
  const places = [...new Set(list.map((f) => f.location))].filter((id) => g[id]).map((id) => {
    const facts = entityFacts(g[id], g, { focus: 'visual', point }).map(([, v]) => v);
    return `Setting ${g[id].name}: ${facts.join(', ')}`;
  });
  const extras = [...new Set(list.flatMap((f) => extraLines(f, point?.at)))];
  // Which of the four pictures somebody uses their special ability in.
  const using = (f) => lit(g, f.cast, f.action, point).flatMap((c) => awake(g[c.id] || {}, g, point).filter((x) => (c.abilities || []).includes(x.p.name) && giftLook(x)).map((x) => `${g[c.id].name} using ${x.p.name}: ${giftLook(x)}`));
  const cells = SPOT.map((where, i) => {
    const f = list[i];
    if (!f) return `Picture ${i + 1} (${where}): a quiet detail of the setting, no characters`;
    const who = (f.cast || []).map((c) => g[c.id]?.name).filter(Boolean);
    return `Picture ${i + 1} (${where}): ${[framing(f), f.action, who.length ? `showing only ${who.join(' and ')}${extrasOf(f).length ? ` with the ${extrasOf(f).join(' and the ')}` : ''}` : extrasOf(f).length ? `only the ${extrasOf(f).join(' and the ')}, no main characters` : 'no main characters', ...using(f), g[f.location] && places.length > 1 ? `at ${g[f.location].name}` : '', f.time, f.mood, anime && opens(i) && OPENING, ...(anime || f.staged ? stagingLines(g, f) : [])].filter(Boolean).join('. ')}`;
  });
  return optimizePrompt([
    style.filter(Boolean).join(', '),
    'A 2 by 2 grid of four separate pictures, all the same size, divided by one straight vertical and one straight horizontal pure white gutter crossing at the exact center. Each picture is full bleed inside its cell and nothing crosses a gutter',
    'All four belong to the same sequence: identical character designs, outfits, colors, line weight and rendering',
    ...castVisual(g, cast, point, { mono: medium === 'manga' && !color && isMono(style[0]) }), ...extras, ...places, ...cells,
    'Anyone else is an anonymous background extra with plain clothing, never a character from an existing anime or manga',
    'No text, no speech balloons, no captions, no numbers, no labels',
    s.negative ? `Avoid: ${s.negative}` : '',
  ].filter(Boolean).join('\n')).text;
}

// How a character sounds, in words that never change between clips.
export const voiceOf = (c) => describe(traitsOf(c));

const ACTS_OUT = /\b(laugh|giggl|shout|scream|yell|sing|whisper|talk|speak|call|cheer|cry|cries|sob|chant|roar|eat|drink|kiss|yawn|gasp|pant)\w*/i;
// Clip prompt: the still already carries the look, so this only says what moves.
// lines: dialogue the clip itself speaks. Clips can't share a voice, so each one gets the same description of it.
// ends: the clip has a second picture to arrive at, the opening of the next shot.
export function motionPrompt(g, { frame: f, sound = true, lines = [], model = '', ends = false, film = false, point }) {
  const name = (id) => g[id]?.name || (extraLabel(id) && `The ${extraLabel(id)}`);
  const speaking = f.off ? [] : [...new Set((f.dialogue || []).filter((d) => d.text && !['thought', 'caption', 'sfx'].includes(d.kind)).map((d) => name(d.speaker)).filter(Boolean))];
  const quote = (t) => { const x = t.trim().replace(/\s+/g, ' '); return /seedance/.test(model) ? `{${x.replace(/[{}]/g, '')}}` : `"${x.replace(/["“”]/g, "'")}"`; };
  const voices = [...new Set(lines.map((d) => d.speaker))].filter(name).map((id) => `${name(id)}'s voice, the same in every clip: ${g[id] ? voiceOf(g[id]) : extraVoice(extraLabel(id))}`);
  const cast = (f.cast || []).map((c) => c.id).filter(name);
  // Silent faces are named too: a model left to guess moves every mouth it can see.
  const quiet = f.off || (!speaking.length && ACTS_OUT.test(f.action || '')) ? [] : cast.map(name).filter((n) => !speaking.includes(n));
  const to = (d) => { const others = cast.filter((id) => id !== d.speaker); return others.length === 1 ? ` to ${name(others[0])}` : ''; };
  const says = lines.map((d) => {
    const seen = (f.cast || []).some((c) => c.id === d.speaker) || (!f.off && !!extraLabel(d.speaker)), who = name(d.speaker) || 'A voice';
    return `${who}${d.kind === 'thought' ? ' thinks aloud in voice-over, lips closed' : seen ? ` says${to(d)}` : ', off screen, says'}${d.direction ? ` (${d.direction})` : ''}: ${quote(d.text)}`;
  });
  const speed = SPEEDS.find((x) => x.id === f.speed)?.say, fx = effectsOf(f.fx).map((x) => x.clip);
  // The first frame shows one side of everybody. Their design in words holds when they turn.
  const stay = (f.cast || []).length < 4 ? castVisual(g, lit(g, dressed(g, f, point), f.action, point), point).filter((x) => /: ./.test(x)) : [];
  return [
    ...(film ? filmNote(f.staged, peopleIn(g, f), name) : ['Bring this exact frame to life as hand-drawn 2D TV anime. Keep the line art, cel shading, colors, faces, outfits and background exactly as drawn']),
    f.action ? `Action, from the first frame to the last: ${f.action}` : 'Action: subtle breathing, blinking, hair and cloth stirring',
    f.staged && actionWords(f.staged, peopleIn(g, f), name),
    f.staged ? cameraWords(f.staged, peopleIn(g, f), name) : `Camera: ${moveOf(f.move).say}`,
    speed,
    fx.length ? `Effects: ${fx.join('; ')}` : '',
    stay.length ? `If anyone turns or moves closer they stay on model. ${stay.join('. ')}` : '',
    'Light, weather, time of day and everyone\'s clothes stay the same from first frame to last',
    ends ? 'The clip ends exactly on the second picture: everything moves naturally from the first to the second in one take' : '',
    speaking.length ? `${speaking.join(' and ')} ${speaking.length > 1 ? 'talk' : 'talks'} with simple anime mouth movement` : '',
    f.off ? 'The speaker stays turned away from the camera the whole time' : '',
    quiet.length ? speaking.length ? `${quiet.join(' and ')} ${quiet.length > 1 ? 'listen' : 'listens'} in silence, lips together, reacting with the eyes and small movements` : `${quiet.join(' and ')} ${quiet.length > 1 ? 'keep' : 'keeps'} their lips together` : '',
    ...carriedWords(g, f),
    'Clear poses with small secondary motion in hair and cloth. One continuous take from a single camera, and everyone keeps one steady face, build and outfit',
    ...voices, ...says,
    lines.length ? 'Only these lines are spoken, once each, in this order, word for word, by the character named. After the last line all lips close and the feeling stays on the face to the final frame. No subtitles. Sound: natural ambience and effects under the voices. No music, no narrator' : sound ? 'Sound: natural ambience and effects for the action only. No music, no speech' : '',
  ].filter(Boolean).join('.\n');
}
