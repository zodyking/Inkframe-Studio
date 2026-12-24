// Manga pages: the panel patterns, which way a book reads, and picking a pattern that suits what is on a page.
// A pattern is a page cut into pieces. Cuts can slant, zigzag or curve, pieces can run off the paper, and small
// panels can sit on top. Patterns are drawn left to right; a book that reads right to left gets them mirrored.
import { formatOf } from './schema.js';

export const PAGE = { w: 100, h: 141.2 }; // B5
const EDGE = 4.5, ROW = 2.6, COL = 1.7;
const LIVE = { x: EDGE, y: EDGE, w: PAGE.w - EDGE * 2, h: PAGE.h - EDGE * 2 };

// ---------- Reading order ----------
export const ORDERS = [
  { id: 'rtl', label: 'Japanese', note: 'Right to left' },
  { id: 'ltr', label: 'American', note: 'Left to right' },
  { id: 'scroll', label: 'Webtoon', note: 'Scroll down' },
];
export const orderOf = (series, e) => (e && formatOf('manga', e.data?.format).vertical ? 'scroll' : ORDERS.find((o) => o.id === series?.data?.reading)?.id || 'ltr');
// Pages as they lie open: the first page sits alone, and pairs follow. [first read, second read]; null is an empty side.
export const spreads = (n) => { const list = [null, ...Array.from({ length: n }, (_, i) => i)], out = []; for (let i = 0; i < list.length; i += 2) out.push([list[i], list[i + 1] ?? null]); return out; };

// ---------- Patterns ----------
// h and v cut the piece they are in. Positions are percent of the page: one number, or [start, end] for a slant.
// A leaf is '' (a plain panel), 'b' (runs off the paper) or 'o' (no border).
const h = (at, a, b, edge) => ({ cut: 'h', at: [at].flat(), a, b, edge });
const v = (at, a, b, edge) => ({ cut: 'v', at: [at].flat(), a, b, edge });
// A panel on top of the others: where it sits, its shape, and its turn in the reading order.
const pop = (at, box, shape = 'box', tilt = 0) => ({ at, box, shape, tilt });
// feel: c calm, t talk, x tense, a action, r reveal.
const P = (feel, tree, ...pops) => ({ feel, tree, pops });
const old = (tree) => ({ feel: '', tree, pops: [], old: true });
const night = (p) => ({ ...p, night: true }); // black paper between the panels

export const LAYOUTS = {
  // The first set. Pages made with them keep them.
  1: old(''), splash: old(''), '2h': old(h(50, '', '')), 3: old(h(40, '', v(50, '', ''))), 4: old(h(50, v(50, '', ''), v(50, '', ''))),
  5: old(h(30, '', h(65, v(50, '', ''), v(60, '', '')))), 6: old(h(33, v(50, '', ''), h(67, v(50, '', ''), v(50, '', '')))), spread3: old(h(55, v(62, '', ''), '')),

  '1-full': P('ctxar', 'b'),

  '2-slash': P('ar', h([60, 42], 'b', '')),
  '2-ledge': P('cr', h(73, 'b', '')),
  '2-rise': P('ct', h([27, 31], '', 'b')),
  '2-blade': P('xt', v([42, 28], '', 'b')),
  '2-crack': P('a', h([44, 56], 'b', 'b', 'jag')),
  '2-hill': P('c', h(56, 'b', '', 'arc')),
  '2-note': P('rc', 'b', pop(1, [57, 73, 43, 24])),
  '2-iris': night(P('x', 'b', pop(1, [54, 64, 44, 30], 'round'))),
  '2-shard': P('ax', 'b', pop(0, [0, 5, 52, 23], 'slant', -3)),

  '3-fan': P('a', h([38, 26], 'b', h([72, 60], '', 'b'))),
  '3-hero': P('r', h(63, 'b', v([56, 46], '', ''))),
  '3-spine': P('tx', v([66, 56], 'b', h([44, 50], '', ''))),
  '3-slats': P('ax', v([36, 24], 'b', v([74, 62], '', 'b'))),
  '3-stair': P('ct', h([28, 34], '', v([36, 44], '', 'b'))),
  '3-peak': P('a', h([64, 46], v([62, 42], '', ''), 'b')),
  '3-tide': P('c', h(34, 'b', h(70, '', 'b', 'arc'), 'arc')),
  '3-burst': P('a', h([48, 58], 'b', ''), pop(1, [50, 36, 48, 30], 'burst')),
  '3-notes': P('rc', 'b', pop(0, [0, 3, 40, 22]), pop(2, [60, 75, 40, 22])),
  '3-eyes': night(P('x', h([40, 44], 'b', h([57, 53], '', 'b')))),
  '3-wedge': P('ar', v([30, 60], h([48, 40], '', ''), 'b')),
  '3-fall': P('xr', h([24, 18], '', v([62, 54], 'b', ''))),

  '4-zig': P('ta', h([32, 25], 'b', h([64, 72], v([60, 48], '', ''), ''))),
  '4-cross': P('a', h([42, 56], v([64, 46], 'b', ''), v([54, 36], '', 'b'))),
  '4-hero': P('r', h([58, 54], 'b', v([38, 30], '', v([72, 64], '', '')))),
  '4-column': P('t', v([38, 32], 'b', h([30, 36], '', h([68, 62], '', '')))),
  '4-slices': P('xa', h([20, 28], 'b', h([44, 52], '', h([70, 78], '', 'b')))),
  '4-iris': P('tc', h([36, 30], v([44, 52], '', ''), 'b'), pop(3, [58, 70, 40, 28], 'round')),
  '4-tower': P('tc', v([62, 70], h([64, 56], 'b', ''), h([28, 36], '', ''))),
  '4-crack': P('a', h([28, 34], '', h([66, 58], 'b', v([44, 54], '', ''), 'jag'))),
  '4-drift': P('c', h([22, 19], v([64, 70], '', ''), h([44, 48], '', 'b'))),
  '4-shard': P('ax', h([42, 26], v([70, 52], '', ''), v([28, 44], '', 'b'))),
  '4-tilt': P('ax', h([54, 46], 'b', v([46, 56], '', '')), pop(1, [54, 34, 44, 24], 'slant', -4)),
  '4-night': night(P('x', h([30, 26], '', h([50, 46], '', v([58, 66], 'b', ''))))),
  '4-steps': P('t', h([46, 40], v([34, 42], '', 'b'), v([66, 58], 'b', ''))),
  '4-triptych': P('rx', h([22, 26], 'b', v([36, 28], '', v([70, 62], '', '')))),
  '4-swell': P('c', h(38, 'b', h([72, 68], v([56, 62], '', ''), ''), 'arc')),

  '5-lead': P('ta', h([30, 23], 'b', h([60, 67], v([36, 44], '', v([72, 64], '', '')), ''))),
  '5-corner': P('t', h([54, 46], v([66, 56], 'b', h([26, 22], '', '')), v([42, 52], '', ''))),
  '5-sweep': P('ar', h([26, 18], v([62, 54], '', ''), h([66, 54], 'b', v([48, 38], '', '')))),
  '5-slats': P('ax', h([46, 38], v([34, 26], 'b', v([68, 60], '', '')), h([74, 66], '', 'b'))),
  '5-pillar': P('t', v([36, 42], 'b', h([25, 21], '', h([50, 54], '', h([76, 72], '', ''))))),
  '5-heart': P('cr', h([24, 27], v([58, 50], '', ''), h([72, 69], 'b', v([40, 48], '', '')))),
  '5-burst': P('a', h([38, 46], v([56, 44], 'b', ''), v([42, 54], '', 'b')), pop(2, [31, 29, 40, 28], 'burst')),
  '5-notes': P('r', h([64, 60], 'b', v([54, 46], '', '')), pop(0, [0, 3, 34, 19]), pop(2, [66, 40, 34, 19])),
  '5-steps': P('t', h([34, 30], v([60, 52], '', ''), v([42, 50], h([64, 68], '', ''), 'b'))),
  '5-crack': P('a', h([30, 38], v([40, 52], '', ''), h([68, 60], 'b', v([60, 48], '', ''), 'jag'))),
  '5-dive': P('ax', h([22, 36], '', h([52, 66], v([36, 50], '', 'b'), v([54, 68], '', '')))),
  '5-night': night(P('x', h([22, 18], '', h([56, 60], v([64, 56], 'b', ''), v([36, 44], '', ''))))),
  '5-drift': P('c', h([36, 40], v([68, 62], 'b', ''), h([58, 55], '', v([34, 40], '', '')))),
  '5-lens': P('tx', h([33, 28], v([50, 58], '', ''), h([68, 72], 'b', '')), pop(3, [0, 42, 36, 25], 'round')),

  '6-weave': P('t', h([32, 27], v([64, 54], 'b', ''), h([64, 69], v([36, 46], '', ''), v([60, 50], '', 'b')))),
  '6-lead': P('tr', h([34, 28], 'b', h([62, 66], v([34, 40], '', v([70, 64], '', '')), v([58, 48], '', '')))),
  '6-tower': P('t', v([58, 64], h([40, 34], '', h([70, 74], 'b', '')), h([26, 30], '', h([60, 54], '', '')))),
  '6-rush': P('a', h([36, 26], v([38, 28], 'b', v([72, 62], '', '')), h([64, 52], 'b', v([56, 44], '', '')))),
  '6-corner': P('ta', h([48, 42], v([60, 50], 'b', h([20, 17], '', '')), h([74, 68], v([40, 48], '', ''), ''))),
  '6-end': P('r', h([22, 18], v([36, 30], '', v([68, 62], '', '')), h([42, 46], v([56, 64], '', ''), 'b'))),
  '6-notes': P('c', h([58, 54], 'b', h([78, 76], v([52, 60], '', ''), '')), pop(0, [0, 2, 32, 18]), pop(2, [68, 34, 32, 18])),
  '6-burst': P('a', h([32, 40], v([58, 46], '', ''), h([72, 64], 'b', v([46, 56], '', ''))), pop(2, [52, 26, 44, 26], 'burst')),
  '6-night': night(P('x', h([26, 30], v([46, 54], '', ''), h([44, 41], '', h([70, 74], 'b', v([62, 54], '', '')))))),
  '6-pillar': P('tx', v([30, 36], 'b', h([30, 26], v([66, 72], '', ''), h([62, 66], '', v([70, 62], '', ''))))),
  '6-dive': P('ax', h([24, 34], v([48, 60], '', ''), h([48, 58], '', h([72, 82], v([40, 52], '', 'b'), '')))),
  '6-drift': P('c', h([30, 34], '', h([52, 49], v([34, 30], '', v([68, 72], '', '')), v([40, 46], '', 'b')))),

  '7-weave': P('t', h([26, 22], v([60, 52], '', ''), h([56, 60], v([32, 38], '', v([70, 62], '', '')), v([54, 44], '', 'b')))),
  '7-lead': P('r', h([36, 32], 'b', h([60, 64], v([34, 28], '', v([66, 60], '', '')), v([38, 44], '', v([72, 78], '', ''))))),
  '7-rush': P('a', h([32, 22], v([42, 32], 'b', v([74, 64], '', '')), h([60, 50], '', v([36, 26], '', v([68, 58], '', 'b'))))),
  '7-tower': P('tx', v([42, 48], h([36, 32], '', h([68, 72], 'b', '')), h([22, 26], '', h([48, 44], '', h([74, 78], '', ''))))),
  '7-corner': P('tc', h([44, 40], v([62, 54], 'b', h([20, 17], '', '')), h([70, 74], v([46, 54], '', ''), v([58, 66], '', '')))),
  '7-night': night(P('xa', h([20, 24], v([40, 48], '', ''), h([44, 40], '', h([66, 70], v([62, 54], '', ''), v([34, 42], '', 'b')))))),
  '7-end': P('ra', h([18, 22], v([54, 46], '', ''), h([40, 36], v([34, 40], '', v([70, 64], '', '')), h([80, 84], 'b', '')))),
  '7-step': P('ct', h([28, 24], v([36, 44], '', ''), h([54, 58], v([64, 56], 'b', ''), h([78, 75], v([48, 40], '', ''), '')))),

  '8-weave': P('t', h([24, 21], v([58, 50], '', ''), h([48, 52], v([36, 44], '', ''), h([74, 71], v([64, 56], '', ''), v([40, 48], '', 'b'))))),
  '8-lead': P('tr', h([30, 26], 'b', h([54, 50], v([34, 28], '', v([68, 62], '', '')), h([76, 80], v([56, 64], '', ''), v([42, 34], '', ''))))),
  '8-rush': P('a', h([30, 22], v([34, 26], '', v([68, 60], '', '')), h([56, 48], v([54, 44], 'b', ''), v([38, 28], '', v([72, 62], '', ''))))),
  '8-tower': P('tc', v([46, 52], h([24, 28], '', h([50, 46], '', h([76, 80], '', ''))), h([32, 28], '', h([54, 58], '', h([78, 75], '', ''))))),
  '8-corner': P('tx', h([42, 46], v([58, 66], h([22, 19], '', ''), ''), h([68, 64], v([32, 38], '', v([66, 72], '', '')), v([56, 48], '', 'b')))),
  '8-night': night(P('x', h([22, 25], v([62, 54], '', ''), h([40, 37], '', h([62, 65], v([36, 44], '', ''), v([30, 36], '', v([66, 60], '', ''))))))),
};
// Scrolling comics: one panel per row, some running off the sides.
const strip = (n, from = 0) => (n === 1 ? (from % 3 ? '' : 'b') : h(from + (100 - from) / n * (from % 3 ? 0.92 : 1.12), from % 2 ? '' : 'b', strip(n - 1, from + (100 - from) / n * (from % 3 ? 0.92 : 1.12))));
for (let n = 2; n <= 8; n++) LAYOUTS[`${n}-strip`] = { ...P('', strip(n)), strip: true };

const leaves = (t) => (typeof t === 'string' ? 1 : leaves(t.a) + leaves(t.b));
for (const [id, l] of Object.entries(LAYOUTS)) { l.id = id; l.n = leaves(l.tree) + l.pops.length; }
export const MAX_PANELS = 8;
export const layoutOf = (page) => LAYOUTS[page?.layout] || LAYOUTS[4];
// The patterns to choose from for a number of panels, the plain ones last.
export const layoutsFor = (n, vertical) => { const all = Object.values(LAYOUTS).filter((l) => l.n === n && l.id !== 'splash'); return vertical ? all.sort((a, b) => !!b.strip - !!a.strip) : [...all.filter((l) => !l.old && !l.strip), ...all.filter((l) => l.old || l.strip)]; };

// ---------- Geometry ----------
const at = (x, y) => ({ x: LIVE.x + (LIVE.w * x) / 100, y: LIVE.y + (LIVE.h * y) / 100 });
const boxOf = (pts) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
const areaOf = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2);
const rect = (r) => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];

// Keep the part of a shape on one side of a line. `on` on a corner names the cut its next edge lies on.
function clip(pts, line, side) {
  const gap = line.gap / 2, d = (p) => side * ((p.x - line.p.x) * line.n.x + (p.y - line.p.y) * line.n.y) - gap, out = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length], a = d(p), b = d(q);
    if (a >= 0) out.push(p);
    if (a >= 0 !== b >= 0) { const t = a / (a - b); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, on: a >= 0 ? line : p.on }); }
  });
  return out;
}
// How far a zigzag or curved cut strays from its straight line, at a distance along it.
const TOOTH = 7;
const stray = (l, s) => {
  if (s <= 0 || s >= l.len) return 0;
  if (l.edge === 'arc') return -l.len * 0.09 * Math.sin((Math.PI * s) / l.len);
  const k = Math.round(l.len / TOOTH) * 2, i = (s / l.len) * k, f = i % 1, y = (j) => (j <= 0 || j >= k ? 0 : (j % 2 ? 1 : -1) * (j % 3 ? 2.4 : 3.6));
  return y(Math.floor(i)) * (1 - f) + y(Math.floor(i) + 1) * f;
};
function bend(pts) {
  if (!pts.some((p) => p.on?.edge)) return pts;
  const along = (l, p) => (p.x - l.p.x) * l.d.x + (p.y - l.p.y) * l.d.y, push = (l, p) => { const z = stray(l, along(l, p)); return { x: p.x + l.n.x * z, y: p.y + l.n.y * z }; };
  return pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length], before = pts[(i + pts.length - 1) % pts.length].on, l = p.on?.edge ? p.on : before?.edge ? before : null, first = l ? push(l, p) : p;
    if (!p.on?.edge) return [first];
    const a = along(p.on, p), b = along(p.on, q), step = p.on.edge === 'arc' ? p.on.len / 28 : p.on.len / (Math.round(p.on.len / TOOTH) * 2), mid = [];
    for (let k = Math.ceil(Math.min(a, b) / step + 0.01); k * step < Math.max(a, b) - 0.01; k++) { const t = (k * step - a) / (b - a); mid.push([t, push(p.on, { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })]); }
    return [first, ...mid.sort((x, y) => x[0] - y[0]).map((x) => x[1])];
  });
}

function shapeOf({ box, shape, tilt }) {
  const a = at(box[0], box[1]), r = { ...a, w: (LIVE.w * box[2]) / 100, h: (LIVE.h * box[3]) / 100 }, c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  const ring = (n, k) => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2 - Math.PI / 2, s = k(i); return { x: c.x + (r.w / 2) * s * Math.cos(t), y: c.y + (r.h / 2) * s * Math.sin(t) }; });
  let pts = rect(r);
  if (shape === 'round') { const m = Math.min(r.w, r.h); r.w = r.h = m; pts = ring(56, () => 1); }
  if (shape === 'burst') pts = ring(26, (i) => (i % 2 ? 0.76 : i % 4 ? 0.92 : 1.04));
  if (shape === 'slant') { const s = r.w * 0.1; pts = [{ x: r.x + s, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w - s, y: r.y + r.h }, { x: r.x, y: r.y + r.h }]; }
  const t = (tilt * Math.PI) / 180;
  return tilt ? pts.map((p) => ({ x: c.x + (p.x - c.x) * Math.cos(t) - (p.y - c.y) * Math.sin(t), y: c.y + (p.x - c.x) * Math.sin(t) + (p.y - c.y) * Math.cos(t) })) : pts;
}

const made = new Map();
// Every panel of a page in reading order: { pts, box, area (share of the page), top, bleed, open, shape }.
export function panelsOf(page, order = 'ltr') {
  const l = layoutOf(page), key = `${l.id}|${order === 'rtl'}`;
  if (made.has(key)) return made.get(key);
  const out = [];
  const walk = (t, live, lines) => {
    if (typeof t === 'string') {
      const flat = lines.reduce((p, [line, side]) => clip(p, line, side), rect(t.includes('b') ? { x: 0, y: 0, ...PAGE } : LIVE));
      out.push({ pts: bend(flat), bleed: t.includes('b'), open: t.includes('o'), shape: lines.some(([x]) => x.edge) ? 'edge' : lines.some(([x]) => x.slant) ? 'slant' : 'box' });
      return;
    }
    const b = boxOf(live), [s, e = s] = t.at, p = t.cut === 'h' ? { x: b.x, y: at(0, s).y } : { x: at(s, 0).x, y: b.y }, q = t.cut === 'h' ? { x: b.x + b.w, y: at(0, e).y } : { x: at(e, 0).x, y: b.y + b.h };
    const len = Math.hypot(q.x - p.x, q.y - p.y), d = { x: (q.x - p.x) / len, y: (q.y - p.y) / len }, n = t.cut === 'h' ? { x: -d.y, y: d.x } : { x: d.y, y: -d.x };
    const line = { p, d, n, len, gap: t.cut === 'h' ? ROW : COL, edge: t.edge, slant: s !== e };
    walk(t.a, clip(live, line, -1), [...lines, [line, -1]]); walk(t.b, clip(live, line, 1), [...lines, [line, 1]]);
  };
  walk(l.tree, rect(LIVE), []);
  for (const x of l.pops) out.splice(x.at, 0, { pts: shapeOf(x), top: true, shape: x.shape === 'box' && x.tilt ? 'slant' : x.shape });
  const list = out.map((x) => { const pts = x.pts.map((p) => ({ x: +(order === 'rtl' ? PAGE.w - p.x : p.x).toFixed(3), y: +p.y.toFixed(3) })); return { ...x, pts, box: boxOf(pts), area: areaOf(pts) / (PAGE.w * PAGE.h) }; });
  made.set(key, list);
  return list;
}
export const pathOf = (p) => `M${p.pts.map((q) => `${q.x} ${q.y}`).join('L')}Z`;

// ---------- Choosing a pattern ----------
export const FEELS = { calm: 'c', talk: 't', tense: 'x', action: 'a', reveal: 'r' };
const WANTS = { 'Extreme wide': [2, 1.6], Wide: [1.6, 1.3], Full: [0.75, 1.15], Medium: [1, 1], 'Medium close-up': [1, 0.9], 'Close-up': [1, 0.85], 'Extreme close-up': [2.2, 0.55], 'Over-the-shoulder': [1.2, 1], POV: [1.3, 1], Insert: [1.1, 0.55] };
const hash = (s) => { let x = 2166136261; for (const c of String(s)) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return ((x ^ (x >>> 13)) >>> 0) / 4294967296; };
const wordsIn = (f) => (f.dialogue || []).reduce((n, d) => n + (d.kind === 'sfx' ? 0 : String(d.text || '').split(/\s+/).filter(Boolean).length), 0);
const off = (a, b) => Math.abs(Math.log(a / b));
const FIGHT = /\b(fight|punch|kick|slash|strike|swing|clash|explo|dodge|charge|leap|crash|attack|blast|shatter|sprint|lunge|parr(y|ies))/i;
export function feelOf(page) {
  if (FEELS[page.feel]) return page.feel;
  const all = page.panels || [], words = all.reduce((n, f) => n + wordsIn(f), 0);
  if (all.filter((f) => FIGHT.test(f.action || '')).length * 2 >= all.length && all.length) return 'action';
  return words > all.length * 6 ? 'talk' : 'calm';
}

// The pattern that suits the page: big panels for the big moment, wide ones for wide shots, room for the words,
// the shape finished art was drawn in, and nothing the pages around it just used.
export function pickLayout(page, { recent = [], vertical, not } = {}) {
  const panels = page.panels || [], n = Math.max(1, Math.min(MAX_PANELS, panels.length)), feel = FEELS[feelOf(page)];
  if (vertical) return n === 1 ? '1-full' : `${n}-strip`;
  const was = page.layout && LAYOUTS[page.layout] ? panelsOf(page) : [];
  const want = panels.slice(0, n).map((f, i) => { const [ar, size] = WANTS[f.shot] || [1, 1]; return { ar, size: (size + wordsIn(f) / 40) * (+page.focus === i + 1 ? 2.2 : 1), words: wordsIn(f), art: f.image && was[i] ? was[i].box.w / was[i].box.h : 0 }; });
  const sum = want.reduce((a, x) => a + x.size, 0) || 1;
  const score = (l) => {
    const got = panelsOf({ layout: l.id }), all = got.reduce((a, p) => a + p.area, 0);
    let s = l.feel.includes(feel) ? 0.55 : 0;
    want.forEach((x, i) => {
      const p = got[i], ar = p.box.w / p.box.h;
      s -= (0.9 * off(p.area / all, x.size / sum) + (x.art ? 1.6 * off(ar, x.art) : 0.35 * off(ar, x.ar)) + Math.max(0, x.words / 220 - p.area) * 4) / n;
    });
    if (+page.focus > 0 && got[page.focus - 1] && got.some((p) => p.area > got[page.focus - 1].area + 0.001)) s -= 0.8;
    // Finished art loses its edges, and balloons with them, when its panel changes shape a lot.
    s -= Math.max(0, ...want.map((x, i) => (x.art ? off(got[i].box.w / got[i].box.h, x.art) : 0)));
    const last = recent.lastIndexOf(l.id);
    if (last >= 0) s -= 3 / (recent.length - last) + 0.6;
    if (l.night && l.id !== page.layout && recent.slice(-3).some((x) => LAYOUTS[x]?.night)) s -= 0.8;
    return s + hash(`${page.id || ''}${l.id}`) * 0.3;
  };
  const pool = layoutsFor(n).filter((l) => !l.old && !l.strip && l.id !== not);
  if (!pool.length) return layoutsFor(n)[0].id;
  return pool.map((l) => [score(l), l.id]).sort((a, b) => b[0] - a[0])[0][1];
}

// Give pages a pattern where they have none that fits. fresh: choose again for all of them.
export function layPages(pages, { before = [], vertical, fresh } = {}) {
  const recent = [...before], out = [];
  for (const p of pages) {
    const all = p.panels || [], parts = [];
    for (let left = all, k = Math.ceil(all.length / MAX_PANELS); k > 1; k--) { const n = Math.ceil(left.length / k); parts.push(left.slice(0, n)); left = left.slice(n); if (k === 2) parts.push(left); }
    (parts.length ? parts : [all]).forEach((panels, i) => {
      const page = { ...p, panels, ...(i ? { id: `${p.id}-${i}` } : {}) };
      const layout = !fresh && LAYOUTS[p.layout]?.n === panels.length ? p.layout : pickLayout(page, { recent, vertical, not: fresh ? p.layout : undefined });
      recent.push(layout); out.push({ ...page, layout });
    });
  }
  return out;
}

// ---------- What the artist needs to know about the panel ----------
const SIDE = (x, y) => [y < 0.4 ? 'upper' : y > 0.6 ? 'lower' : '', x < 0.4 ? 'left' : x > 0.6 ? 'right' : ''].filter(Boolean).join(' ') || 'middle';
export function shapeLines(e, frame, order = 'ltr') {
  const page = (e.data.pages || []).find((p) => (p.panels || []).some((f) => f === frame || (f.id && f.id === frame.id))); if (!page) return [];
  const list = panelsOf(page, order), i = page.panels.findIndex((f) => f === frame || (f.id && f.id === frame.id)), p = list[i]; if (!p) return [];
  const cut = { slant: 'The edges of this picture are trimmed on a slant', edge: 'The edges of this picture are trimmed along an uneven line', round: 'This picture is trimmed to a circle', burst: 'This picture is trimmed to a jagged star shape' }[p.shape];
  const over = p.top ? [] : list.filter((q) => q.top).map((q) => {
    const c = { x: q.box.x + q.box.w / 2, y: q.box.y + q.box.h / 2 }, x = (c.x - p.box.x) / p.box.w, y = (c.y - p.box.y) / p.box.h;
    return x > 0 && x < 1 && y > 0 && y < 1 ? `Keep the ${SIDE(x, y)} of the picture plain background, another panel covers it` : '';
  }).filter(Boolean);
  return [cut && `${cut}: keep faces, hands and lettering well inside the middle, away from the corners, and let the background fill everything out to the edges`, ...over].filter(Boolean);
}

// Picture shape closest to the panel's own, so the page crops as little of the art (and its lettering) as possible.
const SHAPE_OF = { '16:9': 16 / 9, '3:2': 1.5, '1:1': 1, '2:3': 2 / 3, '9:16': 9 / 16 };
export function panelAspect(layout, i) {
  const r = panelsOf({ layout })[i]?.box;
  if (!r) return '2:3';
  const off = (x) => Math.abs(Math.log(SHAPE_OF[x] / (r.w / r.h)));
  return Object.keys(SHAPE_OF).reduce((a, b) => (off(b) < off(a) ? b : a));
}
