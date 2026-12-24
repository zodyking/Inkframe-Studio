// The art a series is sold with. Its logo and its cover both start here, from what only this story has.
// series.data.coverArt = { asset, takes: [{ asset, idea, logo }], notes }   idea: its concept in a line, so the next one
// differs. logo: 'top' or 'bottom', where the picture leaves room for the title.
import { castVisual } from './compile.js';
import { designNotes } from './charprompt.js';
import { addTake, dropTake, isCurrent, mangaMono, styleWords, withStyle } from './style.js';

const bare = (t) => String(t || '').trim().replace(/[.;,\s]+$/, ''), cut = (t, n) => { const s = bare(t); return s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}...` : s; };
export const coverTakes = (d) => (d?.coverArt?.takes || []).filter((x) => x?.asset);
export const coverOf = (series) => { const all = coverTakes(series?.data); return all.find((x) => x.asset === series.data.coverArt.asset) || all[0]; };
const kept = (art) => ({ notes: art?.notes || '' });
export const addCover = (art = {}, take) => ({ ...addTake({ t: art }, 't', take).t, ...kept(art) });
export const pickCover = (art, asset) => ({ ...art, asset });
export const dropCover = (art, asset) => { const t = dropTake({ t: art }, 't', asset).t; return { ...t, ...kept(art) }; };

const LEADS = ['Protagonist', 'Deuteragonist', 'Antagonist', 'Rival', 'Ally', 'Love interest'];
const rank = (c) => (LEADS.indexOf(c.data.role) + 1) || 99;
export const leads = (list) => list.filter((e) => e.type === 'character').sort((a, b) => rank(a) - rank(b));
// Everything a designer needs to know the story by, most telling first.
export function storyBrief(series, list = []) {
  const d = series.data || {}, of = (t) => list.filter((e) => e.type === t), say = (e, n, ...keys) => `${e.name}: ${cut(keys.map((k) => e.data[k]).filter((v) => typeof v === 'string' && v).join('. '), n)}`;
  const rows = (label, all) => all.length && `${label}:\n${all.map((x) => `- ${x}`).join('\n')}`;
  return [
    `Series: ${series.name.trim()}`, d.genre?.length && `Genre: ${d.genre.join(', ')}`, d.tone && `Mood: ${bare(d.tone)}`, d.audience && `Readers: ${bare(d.audience)}`, d.logline && `Premise: ${bare(d.logline)}`,
    d.story && `Story: ${cut(String(d.story).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), 2600)}`,
    rows('World', of('world').slice(0, 2).map((e) => say(e, 500, 'summary', 'era', 'powerSystem', 'visualStyle'))), rows('Places', of('location').slice(0, 6).map((e) => say(e, 140, 'summary'))),
    rows('Characters', leads(list).slice(0, 7).map((e) => `${e.name}${e.data.role ? ` (${e.data.role})` : ''}: ${cut([e.data.concept, e.data.summary].filter(Boolean)[0], 220)}`)),
    rows('Objects', of('item').slice(0, 5).map((e) => say(e, 120, 'summary'))), rows('Powers', of('power').slice(0, 4).map((e) => say(e, 120, 'summary'))), rows('Groups', of('faction').slice(0, 4).map((e) => say(e, 120, 'summary'))),
    `Art style: ${styleWords(d, 'anime').map(bare).filter(Boolean).join('. ')}`,
  ].filter(Boolean).join('\n');
}
// Ideas that are taken: by the other books on the shelf, and by what was drawn for this one before.
export const takenRule = (taken = []) => (taken.length ? `\n\nAlready used. Yours must share no concept, layout or main color with any of these:\n${taken.map((x) => `- ${x}`).join('\n')}` : '');
export const IDEAS = 'First write "facts": three things from the material that exist in this story and no other, such as an object, a rule of its world, a place or what somebody did. Then "ideas": three concepts, each grown from a different fact and unlike the others in layout, shapes and colors. Drop any that would also fit another series of the genre. Take the boldest one left.';

export function coverDesign(series, list, { notes, logo, taken } = {}) {
  return {
    system: `You are the art director of a manga publisher. You design the cover picture of volume 1, the picture that makes somebody in a shop pick up this story and not the one beside it.
${IDEAS}
A cover is one image with one idea: a moment, a metaphor or an impossible view that raises the question the story asks. Choose freely how it is built: a face filling the page, a tiny figure in a huge place, a view from straight above or below, a reflection, a shape made of people, an object with a world inside it, an empty place with a trace of somebody, a pattern, a fight cut by a diagonal. The cast standing in a row and a figure posing in front of rays or a plain color are never used. Show one to three characters, or none when that is stronger. Their number, size and pose come from the idea.
"picture": 4 to 6 sentences for the illustrator: what is seen, who does what, the camera, where everything sits on the upright page, the light, and the two or three colors that rule it with one that cuts through. Choose colors for this story's feeling, not the genre's usual ones.
"logo": "top" or "bottom", the third of the page the picture leaves calm for the title. Faces and the main thing stay out of it.
"cast": the names of the characters who are seen, spelled as in the material.
"idea": the concept, layout and colors in one line of at most 25 words.
Reply with JSON only: {"facts":["","",""],"ideas":["","",""],"picture":"","logo":"top","cast":[],"idea":""}${takenRule(taken)}`,
    user: [storyBrief(series, list), logo && `The title logo that will be on it: ${logo}`, notes && `The author asks for: ${notes}`].filter(Boolean).join('\n'),
  };
}
export function cleanCover(o, list) {
  const low = (x) => String(x || '').trim().toLowerCase(), all = leads(list), names = Array.isArray(o?.cast) ? o.cast.map(low) : null, picture = String(o?.picture || '').trim().slice(0, 1800);
  return { picture, logo: o?.logo === 'bottom' ? 'bottom' : 'top', idea: String(o?.idea || '').trim().slice(0, 240), cast: (picture && names ? all.filter((e) => names.includes(low(e.name))) : all.slice(0, 2)).slice(0, 3).map((e) => e.id) };
}

// refs hold the people who are seen, then the art style sample.
export function coverJob(series, list, { picture, logo = 'top', cast, notes } = {}) {
  const d = series.data || {}, g = Object.fromEntries(list.map((e) => [e.id, e])), who = (cast || cleanCover(null, list).cast).filter((id) => g[id]), slot = isCurrent(d, 'manga') && !mangaMono(d) ? 'manga' : 'anime';
  const seen = (id) => (g[id].data.views || []).find((v) => v.slot === 'Front' && v.asset)?.asset;
  const prompt = [
    'Cover illustration of volume 1 of a manga series, one upright picture that fills the page to every edge, finished like the best published covers.',
    picture || `Invent a picture that could only belong to this story, built on one bold idea, with people in the middle of something, never lined up or posing:\n${cut(storyBrief(series, list), 2400)}`,
    `Art style: ${styleWords(d, slot).map(bare).filter(Boolean).join('. ')}`,
    who.length ? `Who is seen, and nobody else in front:\n${castVisual(g, who.map((id) => ({ id }))).join('\n')}` : picture && 'No main character is seen.',
    `The ${logo} third of the page stays calm, for a title that is added later: no face, no hand and nothing important there. The main subject sits in the ${logo === 'top' ? 'middle and lower' : 'upper and middle'} part, whole and away from the side edges.`,
    designNotes(notes),
    `No text of any kind: no title, no letters, no logo, no number, no signature. No frame, no border, no book, no mockup.${d.negative ? ` Avoid: ${bare(d.negative)}.` : ''}`,
  ].filter(Boolean).join('\n');
  const refs = who.filter(seen).map((id) => ({ asset: seen(id), note: `${g[id].name}. Keep the face, hair, clothes and colors, but not the pose, the angle or the plain background` }));
  return { ...withStyle({ prompt, refs }, d, slot), aspect: '2:3' };
}
