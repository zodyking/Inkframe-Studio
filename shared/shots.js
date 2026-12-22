// Prompts for production pictures: labelled references, shot grids and clip motion.
import { castVisual, entityFacts, optimizePrompt, refImages } from './compile.js';
import { isMono } from './palette.js';
import { frames, mediumOf } from './director.js';
import { dressed, wearing, uniformPic } from './uniforms.js';

const SPOT = ['top left', 'top right', 'bottom left', 'bottom right'];
const framing = (f) => [f.shot && (/shot|view|pov|insert|over/i.test(f.shot) ? f.shot : `${f.shot} shot`), f.angle].filter(Boolean).join(', ');

// Reference pictures with a note telling the model what each one is for.
// before: an earlier drawing from the same scene, for light, color and rendering.
export function labelledRefs(g, list, { before, point } = {}) {
  const out = [], seen = new Set();
  const add = (asset, note) => { if (asset && !seen.has(asset)) { seen.add(asset); out.push({ asset, note }); } };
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
  for (const f of list) { const loc = g[f.location]; if (loc) add(refImages(g, { location: f.location })[0], `the setting, ${loc.name}. Keep its architecture and palette`); }
  if (before) add(before, 'an earlier shot of this scene. Match its light, color and line quality, not its composition');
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

export function gridPrompt(g, { series, list, medium, color, point }) {
  const s = series?.data || {};
  const style = medium === 'manga'
    ? (color ? ['full color webtoon panel, clean lineart, soft cel shading', s.artStyle, s.coloring] : [s.mangaStyle || 'black and white manga, screentone shading, clean inked lineart', s.artStyle])
    : [s.animeStyle || 'anime key visual, cel shading, cinematic lighting', s.artStyle, s.coloring];
  const cast = [...new Map(list.flatMap((f) => dressed(g, f, point)).map((c) => [`${c.id}|${c.outfit || ''}|${c.form || ''}`, c])).values()];
  const places = [...new Set(list.map((f) => f.location))].filter((id) => g[id]).map((id) => {
    const facts = entityFacts(g[id], g, { focus: 'visual', point }).map(([, v]) => v);
    return `Setting ${g[id].name}: ${facts.join(', ')}`;
  });
  const cells = SPOT.map((where, i) => {
    const f = list[i];
    if (!f) return `Picture ${i + 1} (${where}): a quiet detail of the setting, no characters`;
    const who = (f.cast || []).map((c) => g[c.id]?.name).filter(Boolean);
    return `Picture ${i + 1} (${where}): ${[framing(f), f.action, who.length ? `showing only ${who.join(' and ')}` : 'no main characters', g[f.location] && places.length > 1 ? `at ${g[f.location].name}` : '', f.time, f.mood].filter(Boolean).join('. ')}`;
  });
  return optimizePrompt([
    style.filter(Boolean).join(', '),
    'A 2 by 2 grid of four separate pictures, all the same size, divided by one straight vertical and one straight horizontal pure white gutter crossing at the exact center. Each picture is full bleed inside its cell and nothing crosses a gutter',
    'All four belong to the same sequence: identical character designs, outfits, colors, line weight and rendering',
    ...castVisual(g, cast, point, { mono: medium === 'manga' && !color && isMono(style[0]) }), ...places, ...cells,
    'Anyone else is an anonymous background extra with plain clothing, never a character from an existing anime or manga',
    'No text, no speech balloons, no captions, no numbers, no labels',
    s.negative ? `Avoid: ${s.negative}` : '',
  ].filter(Boolean).join('\n')).text;
}

// How a character sounds, in words that never change between clips.
export const voiceOf = (c) => c.data.voiceDesc?.trim().replace(/\s+/g, ' ').replace(/\.$/, '') || [c.data.age && `age ${c.data.age}`, c.data.gender, 'natural anime voice'].filter(Boolean).join(', ');

// Clip prompt: the still already carries the look, so this only says what moves.
// lines: dialogue the clip itself speaks. Clips can't share a voice, so each one gets the same description of it.
export function motionPrompt(g, { frame: f, sound = true, lines = [], model = '' }) {
  const name = (id) => g[id]?.name;
  const speaking = [...new Set((f.dialogue || []).filter((d) => d.text && !['thought', 'caption', 'sfx'].includes(d.kind)).map((d) => name(d.speaker)).filter(Boolean))];
  const quote = (t) => { const x = t.trim().replace(/\s+/g, ' '); return /seedance/.test(model) ? `{${x.replace(/[{}]/g, '')}}` : `"${x.replace(/["“”]/g, "'")}"`; };
  const voices = [...new Set(lines.map((d) => d.speaker))].filter(name).map((id) => `${name(id)}'s voice, the same in every clip: ${voiceOf(g[id])}`);
  const says = lines.map((d) => {
    const seen = (f.cast || []).some((c) => c.id === d.speaker), who = name(d.speaker) || 'A voice';
    return `${who}${d.kind === 'thought' ? ' thinks aloud in voice-over, lips closed' : seen ? ' says' : ', off screen, says'}${d.direction ? ` (${d.direction})` : ''}: ${quote(d.text)}`;
  });
  const move = f.move && f.move !== 'Static' ? `Camera: ${f.move.toLowerCase()}, smooth and slow` : 'Camera: locked off, no movement';
  return [
    'Bring this exact frame to life as hand-drawn 2D TV anime. Keep the line art, cel shading, colors, faces, outfits and background exactly as drawn',
    f.action ? `Action: ${f.action}` : 'Action: subtle breathing, blinking, hair and cloth stirring',
    move,
    speaking.length ? `${speaking.join(' and ')} ${speaking.length > 1 ? 'talk' : 'talks'} with simple anime mouth movement` : '',
    'Clear poses with small secondary motion in hair and cloth. One continuous shot, no cuts, no morphing, no new characters, no text',
    ...voices, ...says,
    lines.length ? 'Only these lines are spoken, once each, in this order, word for word, by the character named. No subtitles. Sound: natural ambience and effects under the voices. No music, no narrator' : sound ? 'Sound: natural ambience and effects for the action only. No music, no speech' : '',
  ].filter(Boolean).join('.\n');
}
