// Browser side of character sheet splitting: load, cut, and hand back PNG files.
import { backgroundMask, findCuts, contentBox, keyOut, crop, riseOf, cutViews, splitViews, splitProblem, layOut, oneRow, spaceHeads, SHEET_VIEWS } from '../../../shared/sheet.js';
import { cutTitle, vectorTitle } from '../../../shared/title.js';
import { api, assetUrl } from './api.js';

export { SHEET_VIEWS };

export async function loadImage(url) {
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}

export function analyze(img, count) {
  const m = backgroundMask(img);
  return { ...m, cuts: findCuts(m.bg, img.width, img.height, count) };
}

// What the split dialog works on: all views in one row, however the sheet was drawn.
export async function inRow(img) { const row = layOut(img) || oneRow(img); return row && { img: row, url: URL.createObjectURL(await toBlob(row)) }; }

const toBlob = ({ data, width, height }, type = 'image/png') => {
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  c.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Image too large'))), type));
};

// Cut a sheet into transparent PNG blobs, one per segment.
export const cutSheet = (img, a, cuts) => Promise.all(cutViews(img, a, cuts).map(toBlob));

// A logo made elsewhere: cut from its backdrop, and in vector shapes when its inks are flat.
export async function titleFile(file, name) {
  const url = URL.createObjectURL(file), cut = await loadImage(url).then(cutTitle).finally(() => URL.revokeObjectURL(url));
  if (!cut) throw new Error('Use lettering on a plain or transparent background');
  const svg = vectorTitle(cut);
  return svg ? new File([svg], `${name}.svg`, { type: 'image/svg+xml' }) : new File([await toBlob(cut)], `${name}.png`, { type: 'image/png' });
}

// Split a sheet the server could not read (WebP) and fill the character's views. Returns what is wrong with it, if anything.
export async function splitInto(sid, id, asset) {
  const drawn = await loadImage(assetUrl(asset)), row = layOut(drawn), { views, found } = splitViews(row || drawn);
  if (row) views.push({ slot: 'Sheet', img: row });
  for (const { slot, img } of views) {
    const a = await api.upload(sid, new File([await toBlob(img)], `${slot}.png`, { type: 'image/png' }));
    await api.post(`/series/${sid}/attach`, { id, slot, asset: a.id });
  }
  return splitProblem(found);
}

// One figure: key out and trim. A set of heads is spaced out evenly.
export async function cutout(url, heads) {
  const img = await loadImage(url), even = heads && spaceHeads(img);
  if (even) return toBlob(even);
  const a = backgroundMask(img);
  keyOut(img, a.bg, a.color);
  return toBlob(crop(img, contentBox(a.bg, img.width, img.height, 0, img.width)));
}

// A front picture for the cast lineup: background removed, trimmed to the figure. rise is the share of it above the head.
// Pictures without a plain background are used whole.
export async function standee(url, max = 1400) {
  const im = new Image(); im.src = url; await im.decode();
  const k = Math.min(1, max / im.naturalHeight), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), a = backgroundMask(img);
  const plain = a.transparent || a.bg.reduce((n, v) => n + v, 0) > a.bg.length * 0.15;
  if (plain) keyOut(img, a.bg, a.color);
  const cut = plain ? crop(img, contentBox(a.bg, img.width, img.height, 0, img.width, 0)) : img;
  return { url: URL.createObjectURL(await toBlob(cut, 'image/webp')), aspect: cut.width / cut.height, rise: plain ? riseOf(cut) : 0 };
}
