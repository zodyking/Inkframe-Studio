// Emblems: how one is asked for, how to tell a mark from a picture, and the colors it is made of.
import { colorText } from './compile.js';
import { ISOLATE, designNotes } from './charprompt.js';
import { backgroundMask, contentBox, crop, keyOut } from './sheet.js';

const bare = (t) => String(t || '').trim().replace(/[.;,\s]+$/, '');
export const crestOf = (e) => e?.data?.crest?.find((x) => x?.asset)?.asset;

// Says what the mark is and nothing about the people behind it: a description of a clan gets a picture of the clan.
export function emblemJob(e, g, series, { brief, notes, strict } = {}) {
  const d = e.data || {}, refs = crestOf(e) ? [crestOf(e)] : [];
  const kind = (d.kind && d.kind !== 'Other' ? d.kind : 'group').toLowerCase(), known = (d.powers || []).map((id) => g[id]?.name).filter(Boolean);
  const prompt = [
    `Design one emblem: the official ${kind === 'nation' ? 'national symbol' : `${kind} crest`} of "${e.name}". A single flat graphic mark like a vector logo or a Japanese kamon, seen straight on, centered, filling most of the canvas.`,
    'Bold simple shapes, solid flat fills, crisp edges, two to four colors, readable at the size of a coin and when stitched on the back of a jacket.',
    d.emblem ? `The mark: ${bare(d.emblem)}` : `Build it from one clear motif that stands for ${known.length ? known.slice(0, 3).join(', ') : `the name "${e.name}"`}.`,
    d.palette?.length && `Colors, only these: ${d.palette.map(colorText).join(', ')}`,
    brief && `This emblem: ${brief}`,
    designNotes(notes),
    refs.length && 'The attached image is the current emblem. Keep its motif and colors unless told otherwise.',
    strict && 'The last attempt was an illustration. This one must be a logo: one symbol, nothing else in the image.',
    `Background: the emblem only, ${ISOLATE}.`,
    'Canvas: square 1:1.',
    'Avoid: people, characters, faces, hands, scenes, landscape, buildings, clothing, paper, fabric, mockup, 3D, bevel, gradients, shading, glow, drop shadow, letters, words, watermark, several versions.',
  ].filter(Boolean).join('\n');
  return { prompt, refs, aspect: '1:1', transparent: true };
}

// The mark cut out on a square transparent canvas, or null when the picture has no plain background to cut it from.
export function cutMark(img) {
  const { width: w, height: h } = img;
  // Already see-through, even where the mark runs to the edge: nothing to guess.
  const clear = new Uint8Array(w * h).map((_, i) => (img.data[i * 4 + 3] < 24 ? 1 : 0)), open = clear.reduce((n, x) => n + x, 0) > clear.length * 0.08;
  const a = open ? { bg: clear } : backgroundMask(img), empty = a.bg.reduce((n, x) => n + x, 0) / a.bg.length;
  if (empty < 0.08 || empty > 0.985) return null;
  const keyed = keyOut({ data: new Uint8ClampedArray(img.data), width: w, height: h }, a.bg, a.color);
  const m = crop(keyed, contentBox(a.bg, w, h, 0, w, 0)), pad = Math.round(Math.max(m.width, m.height) * 0.06), n = Math.max(m.width, m.height) + pad * 2;
  const out = { width: n, height: n, data: new Uint8ClampedArray(n * n * 4) }, x0 = (n - m.width) >> 1, y0 = (n - m.height) >> 1;
  for (let y = 0; y < m.height; y++) out.data.set(m.data.subarray(y * m.width * 4, (y + 1) * m.width * 4), ((y0 + y) * n + x0) * 4);
  return out;
}

const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// Flat colors a picture is made of, largest first: [{ hex, share }].
export function mainColors(img, { max = 5, least = 0.04 } = {}) {
  const bins = new Map(); let n = 0;
  const skip = Math.max(1, Math.floor(Math.sqrt((img.width * img.height) / 90000)));
  for (let y = 0; y < img.height; y += skip) for (let x = 0; x < img.width; x += skip) {
    const p = (y * img.width + x) * 4; if (img.data[p + 3] < 200) continue;
    const c = [img.data[p], img.data[p + 1], img.data[p + 2]], k = c.map((v) => v >> 4).join(), b = bins.get(k) || { sum: [0, 0, 0], n: 0 };
    c.forEach((v, i) => { b.sum[i] += v; }); b.n++; n++; bins.set(k, b);
  }
  const list = [];
  for (const b of [...bins.values()].sort((a, c) => c.n - a.n)) {
    const c = b.sum.map((v) => v / b.n), hit = list.find((x) => near(x.c, c) < 60);
    if (hit) hit.n += b.n; else list.push({ c, n: b.n });
  }
  return list.filter((x) => x.n >= n * least).sort((a, b) => b.n - a.n).slice(0, max).map((x) => ({ hex: '#' + x.c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''), share: x.n / n }));
}
// A logo is a handful of flat colors; an illustration on a white backdrop is hundreds.
export const isFlat = (img) => mainColors(img, { max: 6, least: 0 }).reduce((a, x) => a + x.share, 0) > 0.8;
