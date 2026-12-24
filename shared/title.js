// Title art: the name of the series drawn as a manga logo, for its book.
// series.data.titleArt = { asset, of, takes: [{ asset, of }], notes }   of: the name it spells, so a renamed series goes
// back to plain type until the new name is drawn.
import { ISOLATE, designNotes } from './charprompt.js';
import { backgroundMask, contentBox, crop, keyOut } from './sheet.js';
import { addTake, dropTake } from './style.js';

const bare = (t) => String(t || '').trim().replace(/[.;,\s]+$/, '');
const letters = (t) => String(t || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
export const sameTitle = (a, b) => letters(a) === letters(b);
export const titleTakes = (d) => (d?.titleArt?.takes || []).filter((x) => x?.asset);
// The picture to show for this series, or undefined. The one picked if it still spells the name, else the newest that does.
export function titleOf(series) {
  const fits = titleTakes(series?.data).filter((x) => sameTitle(x.of, series.name));
  return (fits.find((x) => x.asset === series.data.titleArt.asset) || fits[0])?.asset;
}
export const addTitle = (art = {}, take) => ({ ...addTake({ t: art }, 't', take).t, notes: art.notes || '' });
export const pickTitle = (art, asset) => ({ ...art, ...titleTakes({ titleArt: art }).find((x) => x.asset === asset) });
export const dropTitle = (art, asset) => dropTake({ t: art }, 't', asset).t || { notes: art.notes || '' };

export function titleJob(series, { notes, strict } = {}) {
  const d = series.data || {}, name = series.name.trim(), words = name.split(/\s+/).length;
  const prompt = [
    `Design the title logo of a manga series, the lettering printed on the cover of its books. It says exactly "${name}", spelled letter for letter like that, and nothing else.`,
    'Custom hand-drawn display lettering, not a font: letters of different sizes that lock together into one compact shape, with one or two of them bent into something from the story.',
    words > 1 || name.length > 12 ? 'Stack the words on two or three lines so the whole is about one and a half times as wide as it is tall.' : 'One line that fills the width.',
    'Easy to read at the size of a thumb. Bright letters inside a thick dark outline, with a thin white line around all of it, so it stands out on black, on white and on any color.',
    [d.genre?.length && `Genre: ${d.genre.join(', ')}`, d.tone && `Mood: ${bare(d.tone)}`].filter(Boolean).join('. '),
    d.logline && `The story, for ideas only, never written out: ${bare(d.logline)}`,
    d.coloring && `Colors taken from: ${bare(d.coloring)}`,
    d.artStyle && `It belongs with art drawn like this: ${bare(d.artStyle)}`,
    designNotes(notes),
    strict && `The last attempt was misspelled. Write only these characters, in this order: ${[...name].map((c) => (c === ' ' ? '(space)' : c)).join(' ')}`,
    `Background: the lettering only, ${ISOLATE}.`,
    'Avoid: people, characters, scenes, book, page, mockup, subtitle, author name, volume number, extra words, watermark, several versions.',
  ].filter(Boolean).join('\n');
  return { prompt, refs: [], aspect: '3:2', transparent: true };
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
