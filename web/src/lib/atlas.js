// The map being worked on: its pixels, and edits to its regions done on a grid (see trace.js).
import { useEffect, useState } from 'react';
import { ringsOf } from '@shared/world.js';
import { assetUrl } from './api.js';
import { renderMap, heightField, DEFAULTS, MAP_W, MAP_H } from './mapgen.js';
import { ASPECT, area, contains } from './regions.js';
import { cut, fillRings, guessWater, outlines, spread, stamp, wand } from './trace.js';

const GRID = 900; // cells across

// ---------- Pixels ----------
export const loadImage = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This image could not be opened.')); i.src = src; });
const cache = new Map();
// { data, w, h, land? } of a map at grid size. land marks solid ground on generated maps.
export function pixelsOf(map, proc) {
  const key = map.data.image || JSON.stringify(proc);
  if (!cache.has(key)) {
    if (cache.size > 3) cache.delete(cache.keys().next().value);
    cache.set(key, (async () => {
      let src, land;
      if (map.data.image) src = await loadImage(assetUrl(map.data.image)); else { src = document.createElement('canvas'); renderMap(src, proc); }
      const sw = src.naturalWidth || src.width || GRID, sh = src.naturalHeight || src.height || GRID / ASPECT, w = GRID, h = Math.max(50, Math.round((GRID * sh) / sw));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h);
      if (!map.data.image) { const p = { ...DEFAULTS, ...proc }, H = heightField(p); land = new Uint8Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) land[j * w + i] = H[Math.min(MAP_H - 1, Math.floor((j / h) * MAP_H)) * MAP_W + Math.min(MAP_W - 1, Math.floor((i / w) * MAP_W))] >= p.sea ? 1 : 0; }
      return { data: x.getImageData(0, 0, w, h).data, w, h, land };
    })().catch((e) => { cache.delete(key); throw e; }));
  }
  return cache.get(key);
}
// Width over height of the map.
export function useAspect(map) {
  const id = map?.data.image, [a, set] = useState(map?.data.aspect || (id ? null : ASPECT));
  useEffect(() => {
    if (!id) return set(ASPECT);
    if (map.data.aspect) return set(map.data.aspect);
    let on = true; loadImage(assetUrl(id)).then((i) => on && set(i.naturalWidth / i.naturalHeight || ASPECT), () => on && set(ASPECT)); return () => { on = false; };
  }, [id, map?.data.aspect]);
  return a;
}
const toFile = (canvas, name, type = 'image/jpeg') => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(new File([b], name, { type })) : no(new Error('This image could not be saved.'))), type, 0.92));

// crop: { x, y, w, h } in 0..1 of the turned picture; turn: quarter turns clockwise.
export async function redraw(src, { crop, turn = 0, max = 4096, name = 'Map.jpg', type } = {}) {
  const img = typeof src === 'string' ? await loadImage(src) : src, iw = img.naturalWidth || img.width || 1600, ih = img.naturalHeight || img.height || 1000;
  const [tw, th] = turn % 2 ? [ih, iw] : [iw, ih], b = crop || { x: 0, y: 0, w: 1, h: 1 };
  const k = Math.min(1, max / Math.max(tw * b.w, th * b.h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(tw * b.w * k)); c.height = Math.max(1, Math.round(th * b.h * k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
  x.scale(k, k); x.translate(-b.x * tw, -b.y * th); x.translate(tw / 2, th / 2); x.rotate((turn * Math.PI) / 2); x.drawImage(img, -iw / 2, -ih / 2, iw, ih);
  return { file: await toFile(c, name, type), aspect: c.width / c.height };
}

// ---------- Regions on the grid ----------
const cells = (aspect) => [GRID, Math.max(50, Math.round(GRID / aspect))];
const geo = (rings) => ({ area: rings?.[0], islands: rings?.length > 1 ? rings.slice(1) : undefined });
// Bigger regions first, so a small one inside a big one keeps its ground.
function board(regions, w, h) {
  const L = new Int32Array(w * h), num = new Map(), list = regions.filter((r) => r.data.area?.length).sort((a, b) => area(b.data.area) - area(a.data.area));
  list.forEach((r, i) => { num.set(r.id, i + 1); fillRings(L, w, h, ringsOf(r.data), i + 1); });
  return { L, num, free: list.length + 1 };
}
const counts = (L) => { const n = new Map(); for (const v of L) if (v) n.set(v, (n.get(v) || 0) + 1); return n; };

// One stroke of the brush on region id (or on a new one). Neighbors give way. Returns { id: geometry } for all that changed.
export function paint(regions, id, path, size, { aspect, erase }) {
  const [w, h] = cells(aspect), { L, num, free } = board(regions, w, h), was = counts(L), me = num.get(id) || free;
  if (erase) stamp(L, w, h, path, size * h, 0, (v) => v === me); else stamp(L, w, h, path, size * h, me);
  return changed(L, w, h, was, new Map([...num, [id, me]]), id);
}
function changed(L, w, h, was, num, always) {
  const now = counts(L), ids = [...num].filter(([id, n]) => id === always || now.get(n) !== was.get(n)), out = outlines(L, w, h, ids.map(([, n]) => n));
  return Object.fromEntries(ids.map(([id, n]) => [id, geo(out.get(n))]));
}
// A shape for region id that leaves its neighbors' ground alone.
export function fitted(regions, id, rings, aspect) {
  const [w, h] = cells(aspect), others = regions.filter((r) => r.id !== id), { L, free } = board(others, w, h);
  fillRings(L, w, h, rings, free, (v) => !v);
  return geo(outlines(L, w, h, [free]).get(free));
}
export function halve(regions, id, path, aspect) {
  const [w, h] = cells(aspect), { L, num, free } = board(regions, w, h), me = num.get(id);
  if (!me || !cut(L, w, h, me, path, free)) return null;
  const out = outlines(L, w, h, [me, free]); return [geo(out.get(me)), geo(out.get(free))];
}
export function join(a, b, aspect) {
  const [w, h] = cells(aspect), L = new Int32Array(w * h); fillRings(L, w, h, ringsOf(a.data), 1); fillRings(L, w, h, ringsOf(b.data), 1);
  return geo(outlines(L, w, h, [1]).get(1));
}
// The area under a point of the picture, up to its drawn border.
export function pick(img, p, tol, regions, id) {
  const m = wand(img, p, { tol, land: img.land }); if (!m) return null;
  const { L, free } = board(regions.filter((r) => r.id !== id), img.w, img.h);
  for (let i = 0; i < m.length; i++) if (m[i] && !L[i]) L[i] = free;
  return geo(outlines(L, img.w, img.h, [free]).get(free));
}
// All borders at once. seeds: [{ id, points }]. inside: rings the regions have to stay within.
export function traceAll(img, seeds, { water, inside } = {}) {
  const all = seeds.flatMap((s) => s.points), sea = img.land ? [] : water?.length ? water : guessWater(img, all);
  const mask = inside?.length ? fillRings(new Uint8Array(img.w * img.h), img.w, img.h, inside, 1) : undefined;
  const L = spread(img, seeds.map((s, i) => ({ id: i + 1, points: s.points })), { water: sea, land: img.land, inside: mask });
  const out = outlines(L, img.w, img.h, seeds.map((_, i) => i + 1));
  return Object.fromEntries(seeds.map((s, i) => [s.id, geo(out.get(i + 1))]));
}
// A point well inside a shape: the cell furthest from the edge, on a coarse grid. Labels and pins go there.
export function heart(ring, aspect = ASPECT) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), dx = Math.max(...xs) - x0, dy = Math.max(...ys) - y0, n = 14;
  let best = { x: xs[0], y: ys[0] }, far = -1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = { x: x0 + ((i + 0.5) / n) * dx, y: y0 + ((j + 0.5) / n) * dy }; if (!contains(ring, p)) continue;
    let d = 9; for (const [x, y] of ring) d = Math.min(d, ((x - p.x) * aspect) ** 2 + (y - p.y) ** 2);
    if (d > far) { far = d; best = p; }
  }
  return { x: +best.x.toFixed(4), y: +best.y.toFixed(4) };
}
