// Title art: the name of the series drawn as a manga logo, for its book.
// series.data.titleArt = { asset, of, takes: [{ asset, of, says, idea }], words, notes }   of: the name of the series it was
// drawn for. says: what is on it, often shorter. words: what the author wants on it. idea: its
// concept in a line. A renamed series goes back to plain
// type, unless its new name still holds what the logo says.
import { ISOLATE, designNotes } from './charprompt.js';
import { backgroundMask, contentBox, crop, keyOut } from './sheet.js';
import { IDEAS, storyBrief, takenRule } from './cover.js';
import { trace } from './trace.js';
import { addTake, dropTake } from './style.js';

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
export function designJob(series, { words, notes, list, taken } = {}) {
  return {
    system: `You are the logo designer of a manga publisher. You design the title logo of one series so that a reader who sees only the lettering already feels this story.
${IDEAS}
"title": the words on the logo. ${words ? `The author chose them: exactly "${words}".` : `A logo that sells is short: one or two words, three at most, never more than ${MAX_LOGO} letters. A name that is already that short is used exactly as it is. From a longer one take its strongest words, spelled as they are in the name, the ones a reader would remember and ask for in a shop. Never use only words that belong to another famous series, and never invent a new name.`}
"design": 4 to 6 sentences for the illustrator who draws it, settling each of these from the story:
- The hand behind the letters: who in this world would have made them, with what tool, on what. It can be a wet brush, a chisel, chalk, stitches, a stencil, bent wire, cut paper, a shop sign, a child's crayon, a seal, rope, circuitry, bone, soft round candy shapes, thin elegant pen strokes, or anything else that is true to this story. Spikes, scratches and slashes only when the story itself is made of them.
- Weight, width and rhythm: heavy or thin, round or square, upright, leaning or tumbling, even or jumping.
- The layout: one line, stacked, stepped, on an arch or a wave, around a shape, one giant letter that holds the rest, or a column of words. Say what is big and what is small.
- One symbol from the story that replaces or lives inside a certain letter, and exactly where.
- Two or three flat inks by name that belong to this story, one of them dark enough to be the shape behind the letters. It need not be black, and the letters need not be white, cream or gold.
Every word stays readable at the size of a thumb. No people, no scenes.
"idea": the lettering, layout, symbol and colors in one line of at most 25 words.
Reply with JSON only: {"facts":["","",""],"ideas":["","",""],"title":"","design":"","idea":""}${takenRule(taken)}`,
    user: [storyBrief(series, list), notes && `The author asks for: ${notes}`].filter(Boolean).join('\n'),
  };
}
export function cleanDesign(o, series, words) {
  const t = String(o?.title || '').replace(/["“”]/g, '').trim(), own = new Set(series.name.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)), known = t.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).every((w) => own.has(w));
  return { title: words || (known && fair(t) ? t : shortTitle(series.name)), design: String(o?.design || '').trim().slice(0, 1800), idea: String(o?.idea || '').trim().slice(0, 240) };
}

export function titleJob(series, { title = series.data?.titleArt?.words?.trim() || shortTitle(series.name), design, notes, strict, list } = {}) {
  const prompt = [
    `Design the title logo of a manga series, the lettering printed on the cover of its books. It says exactly "${title}", spelled letter for letter like that, and nothing else.`,
    design || `Invent lettering that could only belong to this story. Take the tool that made the letters, their weight, the layout, one symbol inside a letter and the colors from it:\n${storyBrief(series, list)}`,
    'Custom lettering drawn for this one title, never a font, as finished as the logo of a bestselling series. The letters belong together as one compact shape that is wider than tall.',
    'The darkest ink forms one solid shape that runs close around the letters and fills the gaps between them, so the logo reads on black, on white and on any picture.',
    'Flat solid inks with crisp edges, like a screen print: two or three colors in all. No gradients, no glow, no bevel, no 3D, no blur.',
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
