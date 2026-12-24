// Title art: the name of the series drawn as a manga logo, for its book.
// series.data.titleArt = { asset, of, takes: [{ asset, of, says }], words, notes }   of: the name of the series it was
// drawn for. says: what is on it, often shorter. words: what the author wants on it. A renamed series goes back to plain
// type, unless its new name still holds what the logo says.
import { ISOLATE, designNotes } from './charprompt.js';
import { backgroundMask, contentBox, crop, keyOut } from './sheet.js';
import { trace } from './trace.js';
import { addTake, dropTake } from './style.js';

const bare = (t) => String(t || '').trim().replace(/[.;,\s]+$/, '');
const letters = (t) => String(t || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
export const sameTitle = (a, b) => letters(a) === letters(b);
export const titleTakes = (d) => (d?.titleArt?.takes || []).filter((x) => x?.asset);
// The picture to show for this series, or undefined. The one picked if it still spells the name, else the newest that does.
export function titleOf(series) {
  const fits = titleTakes(series?.data).filter((x) => sameTitle(x.of, series.name) || (letters(x.says).length > 2 && letters(series.name).includes(letters(x.says))));
  return (fits.find((x) => x.asset === series.data.titleArt.asset) || fits[0])?.asset;
}
const kept = (art) => ({ notes: art.notes || '', words: art.words || '' });
export const addTitle = (art = {}, take) => ({ ...addTake({ t: art }, 't', take).t, ...kept(art) });
export const pickTitle = (art, asset) => ({ ...art, asset, of: titleTakes({ titleArt: art }).find((x) => x.asset === asset)?.of });
export const dropTitle = (art, asset) => dropTake({ t: art }, 't', asset).t || kept(art);

// A long name makes a poor logo. The AI picks the words for it; without one, the part before a colon or dash stands in.
export const MAX_LOGO = 18;
const fair = (t) => letters(t).length > 0 && letters(t).length <= MAX_LOGO && t.split(/\s+/).length <= 3;
export function shortTitle(name) {
  const full = String(name || '').trim(); if (fair(full)) return full;
  const part = full.split(/\s*[:：|]\s*|\s+[-–—]\s+/).find((x) => letters(x).length > 2 && fair(x)); if (part) return part;
  const main = full.replace(/^(the|a|an)\s+/i, '').split(/\s+(?:of|and|in|from|with|for|to|who|that|when)\s+/i).find((x) => letters(x).length > 2 && fair(x));
  return main || full;
}
// What the designer settles before anything is drawn. words: what the author wants on the logo, or ''.
export function designJob(series, { words, notes } = {}) {
  const d = series.data || {}, name = series.name.trim();
  return {
    system: `You are the logo designer of a manga publisher. Before drawing the title logo of a series you decide two things.
"title": the words on the logo. ${words ? `The author chose them: exactly "${words}".` : `A logo that sells is short: one or two words, three at most, never more than ${MAX_LOGO} letters. A name that is already that short is used exactly as it is. From a longer one take its strongest words, spelled as they are in the name, the ones a reader would remember and ask for in a shop. Never use only words that belong to another famous series, and never invent a new name.`}
"design": 3 to 5 sentences on how it is drawn, for an illustrator. The letterforms come from this story: decide what their strokes are made of or cut by, and how their ends finish. Say which word is big and which sits smaller on it, and how the two lock into one shape. Choose ONE simple symbol of the story and say exactly where it lives: inside a letter, as a stroke through one, or as a thin line around the words. Choose two or three flat inks by name: a bright one for the letters, a near-black one behind them, and at most one accent. No people, no scenes.
Reply with JSON only: {"title":"","design":""}`,
    user: [`Series: ${name}`, d.genre?.length && `Genre: ${d.genre.join(', ')}`, d.tone && `Mood: ${bare(d.tone)}`, d.logline && `Story: ${bare(d.logline)}`, d.coloring && `Colors of the series: ${bare(d.coloring)}`, notes && `The author asks for: ${notes}`].filter(Boolean).join('\n'),
  };
}
export function cleanDesign(o, series, words) {
  const t = String(o?.title || '').replace(/["“”]/g, '').trim(), own = new Set(series.name.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)), known = t.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).every((w) => own.has(w));
  return { title: words || (known && fair(t) ? t : shortTitle(series.name)), design: String(o?.design || '').trim().slice(0, 1200) };
}

export function titleJob(series, { title = series.data?.titleArt?.words?.trim() || shortTitle(series.name), design, notes, strict } = {}) {
  const d = series.data || {}, many = title.split(/\s+/).length > 1;
  const prompt = [
    `Design the title logo of a manga series, the lettering printed on the cover of its books. It says exactly "${title}", spelled letter for letter like that, and nothing else.`,
    design,
    'Custom lettering drawn by hand for this one title, never a font: stems and crossbars drawn out into points, hooks or strokes that suit the story, letters that cut into and overlap their neighbours, a few sharp nicks where they were cut.',
    many ? 'Two lines locked into one silhouette, about twice as wide as tall: the smaller word sits right on top of the bigger one and their strokes interlock.' : 'One wide silhouette, about twice as wide as tall, with the first and last letters drawn out beyond the rest.',
    'Bright letters on one solid near-black shape that runs close around them and fills the gaps between them, so it reads on black, on white and on any color, at the size of a thumb.',
    'Flat solid inks with crisp edges, like a screen print: two or three colors in all. No gradients, no glow, no bevel, no 3D, no blur.',
    [d.genre?.length && `Genre: ${d.genre.join(', ')}`, d.tone && `Mood: ${bare(d.tone)}`].filter(Boolean).join('. '),
    !design && d.logline && `The story, for ideas only, never written out: ${bare(d.logline)}`,
    !design && d.coloring && `Colors taken from: ${bare(d.coloring)}`,
    designNotes(notes),
    strict && `The last attempt was misspelled. Write only these characters, in this order: ${[...title].map((c) => (c === ' ' ? '(space)' : c)).join(' ')}`,
    `Background: the lettering only, ${ISOLATE}.`,
    'Avoid: people, characters, scenes, book, page, mockup, subtitle, author name, volume number, extra words, watermark, several versions.',
  ].filter(Boolean).join('\n');
  return { title, prompt, refs: [], aspect: '16:9', transparent: true };
}

// For models that can't leave the background out. Green can be taken out of the holes in letters too, which white can't
// without eating the white line around them.
export const PLAIN = 'flat pure green #00FF00 background, also inside the holes of the letters, with no green in the lettering';
const isGreen = ([r, g, b]) => g > 150 && g > r * 1.7 && g > b * 1.7;
// The lettering cut out and trimmed, or null when there is no plain background to cut it from.
export function cutTitle(img) {
  const { width: w, height: h } = img, a = backgroundMask(img), empty = a.bg.reduce((n, x) => n + x, 0) / a.bg.length;
  if (empty < 0.05 || empty > 0.985) return null;
  const data = new Uint8ClampedArray(img.data), green = a.color && isGreen(a.color);
  if (green) for (let i = 0; i < a.bg.length; i++) if (isGreen([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]])) a.bg[i] = 1;
  const cut = keyOut({ data, width: w, height: h }, a.bg, a.color);
  // What is left of the green shines through on the edges.
  if (green) for (let i = 0; i < data.length; i += 4) data[i + 1] = Math.min(data[i + 1], Math.max(data[i], data[i + 2]));
  return crop(cut, contentBox(a.bg, w, h, 0, w, 0.01));
}

// Lettering in flat inks becomes vector shapes, sharp at any size. Shading and gradients would turn into stripes, so a
// drawing that has them stays a picture. Returns the SVG or null.
const FLAT = 8;
export function vectorTitle(img) { const v = trace(img); return v && v.off < FLAT ? v.svg : null; }
