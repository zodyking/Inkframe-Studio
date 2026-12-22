// Browser side of character sheet splitting: load, cut, and hand back PNG files.
import { backgroundMask, findCuts, contentBox, keyOut, crop, cutViews, splitViews, splitProblem, SHEET_VIEWS } from '../../../shared/sheet.js';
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

const toBlob = ({ data, width, height }) => {
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  c.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Image too large'))), 'image/png'));
};

// Cut a sheet into transparent PNG blobs, one per segment.
export const cutSheet = (img, a, cuts) => Promise.all(cutViews(img, a, cuts).map(toBlob));

// Split a sheet the server could not read (WebP) and fill the character's views. Returns what is wrong with it, if anything.
export async function splitInto(sid, id, asset) {
  const { views, found } = splitViews(await loadImage(assetUrl(asset)));
  for (const { slot, img } of views) {
    const a = await api.upload(sid, new File([await toBlob(img)], `${slot}.png`, { type: 'image/png' }));
    await api.post(`/series/${sid}/attach`, { id, slot, asset: a.id });
  }
  return splitProblem(found);
}

// One figure: key out and trim.
export async function cutout(url) {
  const img = await loadImage(url), a = backgroundMask(img);
  keyOut(img, a.bg, a.color);
  return toBlob(crop(img, contentBox(a.bg, img.width, img.height, 0, img.width)));
}
