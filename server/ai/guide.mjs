// The layout sketch: a shot's set-up drawn as plain colored figures on a gridded floor, seen through its camera.
// It goes to the image model as a reference, so blocking and framing done by eye reach the picture.
import { PNG } from 'pngjs';
import { cameraAt, projector, seen, restAt } from '../../shared/stage.js';
import { openStaged, stillOf } from '../../shared/blocking.js';
import { depthPicture, drawView, FIGURES } from '../../shared/raster.js';
import { figuresIn } from '../../shared/scenewords.js';

const COLORS = FIGURES;
export const figureColor = (i) => COLORS[i % COLORS.length][0];

// Fill every pixel of the box that test() accepts.
function fill(png, x0, y0, x1, y1, color, test) {
  const { width: W, height: H, data } = png;
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, Math.ceil(x1)); x++) {
    if (!test(x, y)) continue; const i = (y * W + x) * 4; data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2]; data[i + 3] = 255;
  }
}
// A round-ended bar from a to b, ra and rb thick at each end.
function bar(png, a, b, ra, rb, color) {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1, r = Math.max(ra, rb);
  fill(png, Math.min(a.x, b.x) - r, Math.min(a.y, b.y) - r, Math.max(a.x, b.x) + r, Math.max(a.y, b.y) + r, color, (x, y) => {
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L)), R = ra + (rb - ra) * t, ex = x - a.x - dx * t, ey = y - a.y - dy * t;
    return ex * ex + ey * ey <= R * R;
  });
}

// f: a settled shot. people: from peopleIn. order: ids in the order colors are given out.
export function drawGuide(f, people, { w = 960, h = 540, order = people.map((p) => p.id) } = {}) {
  if (f.staged) return drawCoded(f, people, { w, h, order });
  const png = new PNG({ width: w, height: h }), at = projector(cameraAt(f, people, restAt(f)));
  const px = (q) => ({ x: w / 2 + q.x * h, y: h / 2 + q.y * h, d: q.d });
  fill(png, 0, 0, w, h, [226, 230, 233], () => true);
  // Floor grid, one line a meter, clipped where it passes behind the camera.
  const line = (p, q) => { for (let i = 0; i < 24; i++) { const l = (t) => at(p.map((v, k) => v + (q[k] - v) * t)), a = l(i / 24), b = l((i + 1) / 24); if (a.d > 0.15 && b.d > 0.15) { const A = px(a), B = px(b); if (Math.max(Math.abs(A.x), Math.abs(B.x), Math.abs(A.y), Math.abs(B.y)) < 6000) bar(png, A, B, 0.9, 0.9, [178, 186, 192]); } } };
  for (let k = -8; k <= 8; k += 1) { line([k, 0, -8], [k, 0, 8]); line([-8, 0, k], [8, 0, k]); }
  for (const p of seen(f, people)) {
    if (p.chest.d < 0.12) continue;
    const c = COLORS[Math.max(0, order.indexOf(p.id)) % COLORS.length][1], dark = c.map((v) => Math.round(v * 0.62));
    const P = (y, side = 0, ahead = 0) => { const a = (p.face * Math.PI) / 180; return px(at([p.x + Math.cos(a) * side + Math.sin(a) * ahead, y * p.h, p.z - Math.sin(a) * side + Math.cos(a) * ahead])); };
    const s = p.chest.s * h * (p.h / 1.7), hip = P(0.52), neck = P(0.83), head = P(0.925);
    for (const k of [-0.1, 0.1]) bar(png, P(0.5, k), P(0.02, k * 1.2), s * 0.095, s * 0.06, c);
    bar(png, hip, neck, s * 0.17, s * 0.15, c);
    for (const k of [-0.24, 0.24]) bar(png, P(0.8, k), P(0.46, k * 1.15, 0.06), s * 0.06, s * 0.045, dark);
    bar(png, head, head, s * 0.125, s * 0.125, c);
    // A nose shows which way they look.
    bar(png, P(0.925, 0, 0.09), P(0.915, 0, 0.21), s * 0.05, s * 0.022, Math.abs(p.turn) < 110 ? dark : c);
  }
  return png;
}

// A coded shot is drawn from its code: the real poses, the set and whatever they hold.
export function drawCoded(f, people, { w, h, order, depth }) {
  const sc = openStaged(f.staged, people), id = f.staged.id, png = new PNG({ width: w, height: h });
  const r = drawView(sc, sc.look(id, stillOf(sc, id)), { w, h, sun: f.sun, order: order?.length ? [...new Set([...order, ...sc.ids])] : sc.ids, data: png.data });
  if (depth) png.data.set(depthPicture(r)); return png;
}
const sizeFor = (aspect = '16:9', area = 520000) => { const [a, b] = String(aspect).split(':').map(Number), r = a && b ? a / b : 16 / 9, k = Math.sqrt(area / r); return { w: Math.round((k * r) / 2) * 2, h: Math.round(k / 2) * 2 }; };
export function guideRef(f, people, name, aspect) {
  if (f.staged) {
    const who = figuresIn(f.staged, people, name), set = (f.staged.b.set || []).map((s) => s.name).filter((n) => !/^(box|wall|pillar|platform|ball) \d+$/.test(n)).slice(0, 8);
    const depth = () => ({ mime: 'image/png', buf: PNG.sync.write(drawCoded(f, people, { ...sizeFor(aspect), depth: true })) });
    return { layout: true, depth, mime: 'image/png', b64: PNG.sync.write(drawCoded(f, people, sizeFor(aspect))).toString('base64'), note: `the exact 3D layout of this picture${who.length ? `: ${who.map((p) => `the ${p.color} figure is ${p.name}`).join(', ')}` : ''}${set.length ? `. The grey shapes stand for ${set.join(', ')}` : ''}. Copy its composition precisely: the camera height, perspective and lens, every figure's place, size, pose and facing, what they hold, and where the walls and objects are. It is only a blocking model: never copy its flat colors, plain bodies, grey shapes or floor grid` };
  }
  const png = drawGuide(f, people);
  return { layout: true, mime: 'image/png', b64: PNG.sync.write(png).toString('base64'), note: note(people, name, 'this shot') };
}
const note = (people, name, what) => `a layout sketch of ${what}${people.length ? `: ${people.map((p, i) => `the ${figureColor(i)} figure is ${name(p.id)}`).join(', ')}` : ''}. Match the camera height, the tilt of the horizon, and each figure's place, size and direction in the frame. It is only a diagram: never copy its flat colors, grid or blank background, and pose the bodies naturally for the action`;

// One sketch for four shots that share a drawing. list: settled shots or undefined for a spare cell.
export function gridGuideRef(list, peopleOf, name, aspect) {
  const { w, h } = sizeFor(aspect, 230400), gap = 12, sheet = new PNG({ width: w * 2 + gap, height: h * 2 + gap });
  sheet.data.fill(255);
  const all = [...new Map(list.filter(Boolean).flatMap(peopleOf).map((p) => [p.id, p])).values()], order = all.map((p) => p.id);
  for (let i = 0; i < 4; i++) PNG.bitblt(drawGuide(list[i] || {}, list[i] ? peopleOf(list[i]) : [], { w, h, order }), sheet, 0, 0, w, h, (i % 2) * (w + gap), (i >> 1) * (h + gap));
  return { mime: 'image/png', b64: PNG.sync.write(sheet).toString('base64'), note: note(all, name, 'the four pictures') };
}
