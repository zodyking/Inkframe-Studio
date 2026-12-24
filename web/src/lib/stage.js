// Draws a shot's set-up: the cast's own reference art standing on the set, seen through the shot's camera.
import { openStaged, stillOf } from '@shared/blocking.js';
import { drawView } from '@shared/raster.js';
import { ASPECT, LANDMARKS, SIZES, cameraAt, eye, lightOf, projector, seen, standIns } from '@shared/stage.js';
import { assetUrl } from './api.js';

const TAU = Math.PI * 2;
const imgs = new Map(), waiting = new Set();
// Loaded once and shared by every canvas; onArt fires when another picture is ready.
export function picture(id) {
  if (!id) return null;
  let im = imgs.get(id);
  if (!im) { im = new Image(); im.onload = () => waiting.forEach((f) => f()); im.src = assetUrl(id); imgs.set(id, im); }
  return im.complete && im.naturalWidth ? im : null;
}
// Where the head sits across a standing figure's picture, 0..1. In profile it is well off the middle.
const heads = new WeakMap();
function headAt(im) {
  if (heads.has(im)) return heads.get(im);
  let x = 0.5;
  try {
    const w = 48, h = Math.max(48, Math.round((w * im.naturalHeight) / im.naturalWidth)), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
    const y0 = Math.round(h * 0.05), n = Math.max(1, Math.round(h * 0.08)), d = g.getImageData(0, y0, w, n).data; let sum = 0, all = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 128) { sum += ((i - 3) / 4) % w; all++; }
    if (all && all < w * n * 0.9) x = (sum / all + 0.5) / w;
  } catch { /* the middle will do */ }
  heads.set(im, x); return x;
}
export const onArt = (f) => { waiting.add(f); return () => waiting.delete(f); };

// The reference view closest to how somebody is turned. "Left" faces screen left.
export function viewFor(ch, turn) {
  const views = ch?.data?.views || [], at = (s) => views.find((v) => v.slot === s)?.asset, a = Math.abs(turn);
  if (a > 128 && at('Back')) return { id: at('Back') };
  if (a > 38) { const own = turn > 0 ? 'Right' : 'Left', off = turn > 0 ? 'Left' : 'Right'; if (at(own)) return { id: at(own) }; if (at(off)) return { id: at(off), flip: true }; }
  return { id: at('Front') };
}
export const HUES = ['#e8842a', '#3f78d8', '#36a263', '#9358c4', '#d14646', '#d9b52c'];

const shade = (hex, k) => `rgb(${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)))).join(',')})`;
const WOOD = '#dba873';
// A jointed mannequin, for stand-ins and for people without reference art. Points are [right, up, forward] and
// thickness, all in body heights, so it holds up from every angle.
const LIMBS = [
  [[-0.055, 0.5, 0], [-0.07, 0.27, 0.02], 0.082], [[-0.07, 0.27, 0.02], [-0.075, 0.045, -0.01], 0.06], [[-0.075, 0.025, -0.02], [-0.085, 0.02, 0.075], 0.042],
  [[0.055, 0.5, 0], [0.085, 0.27, 0.045], 0.082], [[0.085, 0.27, 0.045], [0.1, 0.045, 0], 0.06], [[0.1, 0.025, -0.01], [0.115, 0.02, 0.085], 0.042],
  [[-0.035, 0.53, 0], [0.035, 0.53, 0], 0.115], [[0, 0.56, 0], [0, 0.7, 0.005], 0.13], [[-0.06, 0.755, 0], [0.06, 0.755, 0], 0.125],
  [[-0.125, 0.785, 0], [-0.17, 0.62, 0.005], 0.052], [[-0.17, 0.62, 0.005], [-0.165, 0.46, 0.05], 0.042], [[0.125, 0.785, 0], [0.18, 0.63, -0.01], 0.052], [[0.18, 0.63, -0.01], [0.15, 0.5, 0.09], 0.042],
  [[0, 0.81, -0.03], [0, 0.855, -0.03], 0.055], [[0, 0.905, 0.008], [0, 0.945, 0], 0.115],
];
function mannequin(ctx, q, color, at, px) {
  const a = (q.face * Math.PI) / 180, put = ([r, u, f]) => at([q.x + (Math.cos(a) * r + Math.sin(a) * f) * q.h, u * q.h, q.z + (-Math.sin(a) * r + Math.cos(a) * f) * q.h]);
  const parts = LIMBS.map(([u, v, w]) => ({ u: put(u), v: put(v), w })).filter((l) => l.u.d > 0.12 && l.v.d > 0.12).sort((m, n) => n.u.d + n.v.d - m.u.d - m.v.d);
  ctx.lineCap = 'round';
  for (const l of parts) {
    const [x1, y1] = px(l.u), [x2, y2] = px(l.v), w = (l.w * q.h * (px({ x: 0, y: l.u.s })[1] - px({ x: 0, y: 0 })[1]));
    for (const [k, tone, by] of [[1, 0.62, 0], [0.86, 1, 0], [0.34, 1.16, -0.17]]) { ctx.strokeStyle = shade(color, tone); ctx.lineWidth = w * k; ctx.beginPath(); ctx.moveTo(x1 + by * w, y1 + by * w); ctx.lineTo(x2 + by * w + 0.01, y2 + by * w); ctx.stroke(); }
  }
  // A brow and nose line shows which way it faces.
  const mid = put([0, 0.925, 0]), nose = put([0, 0.925, 0.06]);
  if (nose.d > 0.12 && nose.d < mid.d + 0.02 * q.h) {
    const line = (u, v) => { const [x1, y1] = px(put(u)), [x2, y2] = px(put(v)); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    ctx.strokeStyle = shade(color, 0.5); ctx.lineWidth = 0.009 * q.h * (px({ x: 0, y: nose.s })[1] - px({ x: 0, y: 0 })[1]);
    line([-0.03, 0.932, 0.05], [0.03, 0.932, 0.05]); line([0, 0.932, 0.058], [0, 0.9, 0.062]);
  }
}

const SIDES = [[[0, 1, 0], [2, 3, 7, 6], 1.12], [[1, 0, 0], [1, 3, 7, 5], 0.8], [[-1, 0, 0], [0, 2, 6, 4], 0.88], [[0, 0, 1], [4, 5, 7, 6], 1], [[0, 0, -1], [0, 1, 3, 2], 0.72]];
function landmarks(ctx, c, pos, at, px, dark) {
  const far = (b) => Math.hypot(b.x - pos[0], b.z - pos[2]);
  for (const b of [...LANDMARKS].sort((m, n) => far(n) - far(m))) {
    const pts = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => at([b.x + (i & 1 ? 0.5 : -0.5) * b.w, i & 2 ? b.h : 0, b.z + (i & 4 ? 0.5 : -0.5) * b.d]));
    if (pts.some((q) => q.d < 0.2)) continue;
    // Whatever stands between the camera and the subject fades out of the way.
    ctx.globalAlpha = Math.max(0, Math.min(1, (far(b) / Math.max(0.1, c.dist * Math.cos((c.el * Math.PI) / 180)) - 0.8) * 5)); if (!ctx.globalAlpha) continue;
    for (const [n, ids, k] of SIDES) {
      const mid = [b.x + (n[0] * b.w) / 2, n[1] ? b.h : b.h / 2, b.z + (n[2] * b.d) / 2]; if (n.reduce((t, v, i) => t + v * (pos[i] - mid[i]), 0) <= 0) continue;
      ctx.fillStyle = ctx.strokeStyle = shade(b.color, k * (dark ? 0.6 : 1)); ctx.lineWidth = 0.6; ctx.beginPath(); ids.forEach((i, j) => ctx[j ? 'lineTo' : 'moveTo'](...px(pts[i]))); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

const rnd = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
// ink: the picture behind is pale, so what would be white light is drawn dark instead.
export function overlay(ctx, W, H, fx, t, at, ink) {
  const has = (k) => fx?.includes(k), u = H, ground = Math.min(at.foot, H * 0.94);
  ctx.save();
  if (has('Shockwave')) { const r = (0.2 + ((t * 1.4) % 1) * 0.9) * u; for (const [w, k] of [[0.05, 0.35], [0.018, 1]]) { ctx.strokeStyle = `rgba(${ink ? '38,72,92' : '255,255,255'},${k * Math.min(1, 1.5 * (1 - r / (1.2 * u)))})`; ctx.lineWidth = u * w; ctx.beginPath(); ctx.ellipse(at.x, ground, r, r * 0.28, 0, 0, TAU); ctx.stroke(); } }
  if (has('Dust')) for (let i = 0; i < 14; i++) { ctx.fillStyle = ink ? 'rgba(150,122,88,.3)' : 'rgba(214,202,184,.28)'; ctx.beginPath(); ctx.arc(at.x + (rnd(i) - 0.5) * W * 0.9 * (0.6 + t * 0.5), ground - rnd(i + 40) * u * 0.08, u * (0.05 + rnd(i + 9) * 0.09), 0, TAU); ctx.fill(); }
  if (has('Debris')) for (let i = 0; i < 18; i++) { const s = u * (0.008 + rnd(i) * 0.03), x = at.x + (rnd(i + 5) - 0.5) * W * 0.8, y = ground - (rnd(i + 17) * 0.8 + t * 0.12) * u; ctx.save(); ctx.translate(x, y); ctx.rotate(rnd(i + 3) * 6 + t * 2); ctx.fillStyle = ink ? '#4b4f52' : '#a3a59d'; ctx.beginPath(); ctx.moveTo(-s, -s * 0.5); ctx.lineTo(s * 0.7, -s); ctx.lineTo(s, s * 0.6); ctx.lineTo(-s * 0.5, s); ctx.fill(); ctx.restore(); }
  if (has('Lightning')) for (let k = 0; k < 3; k++) { ctx.strokeStyle = ink ? '#2f7fe0' : '#dff1ff'; ctx.shadowColor = '#6db7ff'; ctx.shadowBlur = u * 0.03; ctx.lineWidth = u * (ink ? 0.012 : 0.006); ctx.beginPath(); let x = at.x + (rnd(k + Math.floor(t * 9)) - 0.5) * W * 0.5, y = at.top; ctx.moveTo(x, y); for (let i = 1; i < 8; i++) { x += (rnd(i * 7 + k + Math.floor(t * 9)) - 0.5) * u * 0.14; y += (at.foot - at.top) / 8; ctx.lineTo(x, y); } ctx.stroke(); }
  ctx.shadowBlur = 0;
  if (has('Rain')) { ctx.strokeStyle = ink ? 'rgba(52,84,108,.55)' : 'rgba(220,234,245,.5)'; ctx.lineWidth = Math.max(0.6, u * 0.003); ctx.beginPath(); for (let i = 0; i < 70; i++) { const x = rnd(i) * W * 1.1, y = ((rnd(i + 50) + t * 3) % 1) * H * 1.1; ctx.moveTo(x, y); ctx.lineTo(x - u * 0.02, y + u * 0.09); } ctx.stroke(); }
  for (const [k, c, up] of [['Embers', ink ? '#ee6a12' : '#ffa23e', -1], ['Petals', ink ? '#ee7fa6' : '#ffc4d6', 1]]) if (has(k)) for (let i = 0; i < 26; i++) { ctx.fillStyle = c; const x = ((rnd(i) + t * 0.25 + 1) % 1) * W, y = ((((rnd(i + 30) + up * t * 0.4) % 1) + 1) % 1) * H; ctx.beginPath(); ctx.ellipse(x, y, Math.max(1.8, u * (0.004 + rnd(i + 8) * 0.009)), Math.max(1.2, u * 0.005), rnd(i) * 3 + t * 3, 0, TAU); ctx.fill(); }
  if (has('Speed lines')) { ctx.fillStyle = ink ? 'rgba(28,36,40,.7)' : 'rgba(255,255,255,.8)'; for (let i = 0; i < 46; i++) { const a = (i / 46) * TAU + rnd(i + Math.floor(t * 12)) * 0.12, r = u * (0.46 + rnd(i * 3 + Math.floor(t * 12)) * 0.3), w = 0.006 + rnd(i) * 0.014; ctx.beginPath(); ctx.moveTo(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r); ctx.lineTo(at.x + Math.cos(a - w) * W * 1.3, at.y + Math.sin(a - w) * W * 1.3); ctx.lineTo(at.x + Math.cos(a + w) * W * 1.3, at.y + Math.sin(a + w) * W * 1.3); ctx.fill(); } }
  if (has('Lens flare')) { if (!ink) ctx.globalCompositeOperation = 'lighter'; const y = H * 0.3; const g = ctx.createLinearGradient(0, y, W, y); g.addColorStop(0, 'transparent'); g.addColorStop(0.3 + t * 0.3, ink ? 'rgba(46,132,240,.95)' : 'rgba(120,190,255,.75)'); g.addColorStop(1, 'transparent'); ctx.fillStyle = g; ctx.fillRect(0, y - u * 0.008, W, u * 0.016); for (const [d, r, o] of [[0, 0.16, 0.8], [0.16, 0.05, 0.35], [0.27, 0.08, 0.25], [0.42, 0.035, 0.4]]) { const x = W * (0.3 + t * 0.3 + d), z = y + d * H * 0.7, q = ctx.createRadialGradient(x, z, 0, x, z, r * u); q.addColorStop(0, `rgba(${ink ? '46,132,240' : '150,205,255'},${o})`); q.addColorStop(1, 'transparent'); ctx.fillStyle = q; ctx.fillRect(x - r * u, z - r * u, 2 * r * u, 2 * r * u); } }
  ctx.restore();
}

// A shot of a scene that is code: the scene itself, seen by its camera.
let pad;
function drawCoded(ctx, W, H, { f, people, p, dark }) {
  const st = f.staged, sc = openStaged(st, people), len = sc.clock.get(st.id)?.len || 0, v = sc.look(st.id, st.still ? stillOf(sc, st.id) : p * len), k = Math.min(1, 720 / W), w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
  pad ||= document.createElement('canvas'); if (pad.width !== w || pad.height !== h) { pad.width = w; pad.height = h; }
  const c = pad.getContext('2d'), im = c.createImageData(w, h); drawView(sc, v, { w, h, data: im.data, dark, sun: f.sun }); c.putImageData(im, 0, 0);
  ctx.save(); ctx.clearRect(0, 0, W, H); ctx.drawImage(pad, 0, 0, W, H);
  const on = v.people.find((x) => x.id === f.on) || v.people[0], q = on && v.at(on.parts.chest), a = on && v.at(on.parts.head), z = on && v.at(on.parts.hips), y = (o) => H / 2 + o.y * H;
  if (f.fx?.length) overlay(ctx, W, H, f.fx, p, q?.d > 0.1 ? { x: W / 2 + q.x * H, y: y(q), top: y(a), foot: y(z) } : { x: W / 2, y: H / 2, top: H * 0.2, foot: H * 0.8 }, !dark);
  ctx.restore(); return { boxes: [], camera: v.cam };
}

const HIT = 0.3; // when impacts land, as a share of the shot
// f: settled shot. people: peopleIn(). p: how far through the shot. plain: small tiles, with a sparser floor grid.
export function drawSet(ctx, W, H, { f, people: cast, ents, plate, p = 0, sel, plain, dark }) {
  if (f.staged) return drawCoded(ctx, W, H, { f, people: cast, p, dark });
  const people = cast.length ? cast : standIns(f), c = cameraAt(f, people, p), jolt = f.fx?.includes('Screen shake') && p > HIT ? Math.exp((HIT - p) * 7) : 0;
  if (jolt) { c.yaw += Math.sin(p * 97) * c.fov * 0.07 * jolt; c.pitch += Math.cos(p * 83) * c.fov * 0.07 * jolt; c.roll += Math.sin(p * 71) * 5 * jolt; }
  const at = projector(c), { pos } = eye(c), light = lightOf(f.light);
  const px = (q) => [W / 2 + q.x * H, H / 2 + q.y * H];
  ctx.save(); ctx.clearRect(0, 0, W, H); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  // Where the floor meets the sky, straight ahead of the camera.
  const a = ((c.az - c.yaw) * Math.PI) / 180, far = at([pos[0] - Math.sin(a) * 900, pos[1], pos[2] - Math.cos(a) * 900]);
  const level = far.d > 0 ? Math.max(-H * 3, Math.min(H * 4, H / 2 + (far.y * Math.cos((c.roll * Math.PI) / 180) - far.x * Math.sin((c.roll * Math.PI) / 180)) * H)) : c.el + c.pitch > 0 ? -H * 3 : H * 4;
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate((c.roll * Math.PI) / 180); ctx.translate(-W / 2, -H / 2);
  const B = Math.hypot(W, H), im = picture(plate);
  ctx.fillStyle = dark ? '#3a4144' : '#dfe5e8'; ctx.fillRect(-B, -B * 4, B * 3, B * 4 + level);
  ctx.fillStyle = dark ? '#272d2f' : '#c3cccf'; ctx.fillRect(-B, level, B * 3, B * 5);
  if (im) {
    // The set picture spans about 75 degrees; it slides and scales with the lens, mirrored at its edges.
    const span = (2 * Math.atan(Math.tan((c.fov * Math.PI) / 360) * ASPECT) * 180) / Math.PI, w = Math.max(W * 1.02, (W * 75) / span), h = (w * im.naturalHeight) / im.naturalWidth;
    const x0 = W / 2 - w / 2 + (((c.az - c.yaw) / 75) * w), y0 = Math.min(0, Math.max(H - h, level - h * 0.52)), k0 = Math.floor((-W * 0.3 - x0) / w), k1 = Math.floor((W * 1.3 - x0) / w);
    if (f.depth === 'soft') ctx.filter = `blur(${H * 0.012}px)`;
    if (c.el + c.pitch < 60) for (let k = k0; k <= k1; k++) { ctx.save(); ctx.translate(x0 + k * w + (k & 1 ? w : 0), y0); if (k & 1) ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, w + 1, h); ctx.restore(); }
    ctx.filter = 'none';
  }
  ctx.restore();
  // Floor grid, a line a meter.
  ctx.strokeStyle = im ? 'rgba(255,255,255,.28)' : dark ? '#ffffff1c' : '#1a2a3222'; ctx.lineWidth = Math.max(0.5, H / 520);
  const seg = (u, v) => { ctx.beginPath(); let on = false; for (let i = 0; i <= 20; i++) { const q = at(u.map((x, k) => x + ((v[k] - x) * i) / 20)); if (q.d > 0.15) { const [x, y] = px(q); if (on) ctx.lineTo(x, y); else ctx.moveTo(x, y); on = true; } else on = false; } ctx.stroke(); };
  const far0 = c.dist > 11 ? 4 : 1, n = (plain ? 4 : 8) * far0; for (let k = -n; k <= n; k += (plain ? 2 : 1) * far0) { seg([k, 0, -n], [k, 0, n]); seg([-n, 0, k], [n, 0, k]); }

  if (!im) { if (f.depth === 'soft') ctx.filter = `blur(${H * 0.012}px)`; landmarks(ctx, c, pos, at, px, dark); ctx.filter = 'none'; }

  const boxes = [], tight = (SIZES[f.shot] || SIZES.Medium).h < 1.3 && Math.abs(c.el + c.pitch) < 60; let main = null;
  for (const q of seen(f, people, p)) {
    if (q.chest.d < 0.15) continue;
    const i = people.findIndex((x) => x.id === q.id), ch = ents[q.id], color = q.standIn ? WOOD : HUES[i % HUES.length], v = viewFor(ch, q.turn), art = picture(v.id), solid = !v.id;
    let [fx, fy] = px(q.foot.d > 0.1 ? q.foot : at([q.x, 0.01, q.z])), [tx, ty] = px(q.top); const [cx, cy] = px(q.chest), full = q.chest.s * H * q.h;
    const len0 = Math.hypot(tx - fx, ty - fy);
    if (tight && !solid) {
      // Close in, the face has to be where the camera looks, so the figure hangs from there instead of standing on its feet.
      const face = at([q.x, q.h * 0.9, q.z]), up = at([q.x, q.h, q.z]);
      if (face.d > 0.1 && up.d > 0.1) { const [ax, ay] = px(face), [bx, by] = px(up), k = 10; tx = bx; ty = by; fx = bx + (ax - bx) * k; fy = by + (ay - by) * k; }
    }
    // Contact shadow.
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(fx, fy, full * 0.17, Math.max(1, full * 0.17 * Math.abs(Math.sin(((c.el + 6) * Math.PI) / 180))), 0, 0, TAU); ctx.fill();
    if (f.fx?.includes('Aura')) { const g = ctx.createRadialGradient(cx, cy + full * 0.2, 0, cx, cy + full * 0.2, full * 0.62); g.addColorStop(0, 'rgba(255,214,64,.85)'); g.addColorStop(0.55, 'rgba(255,150,30,.35)'); g.addColorStop(1, 'transparent'); ctx.fillStyle = g; ctx.fillRect(cx - full, cy - full, full * 2, full * 2); }
    const len = tight ? Math.hypot(tx - fx, ty - fy) : len0;
    let box;
    if (len < full * 0.42 && !solid) {
      // From straight above people read as counters with their face on.
      const r = full * 0.2, face = picture((ch?.data?.views || []).find((x) => x.slot === 'Close-up')?.asset || v.id);
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = r * 0.14; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.clip();
      if (face) { const w = r * 2.1; ctx.drawImage(face, 0, 0, face.naturalWidth, Math.min(face.naturalHeight, face.naturalWidth), cx - w / 2, cy - w / 2, w, w); }
      ctx.restore(); box = { x: cx - r, y: cy - r, w: r * 2, h: r * 2 };
    } else {
      const draw = (dx, alpha) => {
        ctx.save(); ctx.globalAlpha = alpha;
        if (light?.back) ctx.filter = 'brightness(.14)'; else if (f.depth === 'soft' && q.over) ctx.filter = `blur(${H * 0.012}px)`;
        if (solid) { ctx.translate(dx, 0); mannequin(ctx, q, color, at, px); ctx.restore(); return; }
        ctx.translate(fx + dx, fy); ctx.rotate(Math.atan2(tx - fx, -(ty - fy)));
        if (art) { const w = (len * art.naturalWidth) / art.naturalHeight; if (v.flip) ctx.scale(-1, 1); ctx.drawImage(art, -w * headAt(art), -len, w, len); }
        ctx.restore();
      };
      // Fast movement: a dart to the side and back, with what it leaves behind.
      const quick = f.fx?.includes('Smear') || f.fx?.includes('Afterimages'), dx = quick ? Math.sin(p * TAU) * full * 0.14 : 0, back = -Math.cos(p * TAU) * full;
      if (f.fx?.includes('Afterimages')) for (const [k, o] of [[0.42, 0.16], [0.28, 0.28], [0.14, 0.42]]) draw(dx + back * k, o);
      if (f.fx?.includes('Smear')) for (let k = 14; k; k--) draw(dx + back * k * 0.035, 0.13);
      if (jolt > 0.1) for (const k of [-1, 1]) draw(k * full * 0.06 * jolt, 0.3);
      draw(dx, 1);
      const w = art ? (len * art.naturalWidth) / art.naturalHeight : len * 0.4; box = { x: Math.min(fx, tx) - w / 2, y: Math.min(fy, ty), w: w + Math.abs(fx - tx), h: Math.abs(fy - ty) };
    }
    if (!q.standIn) boxes.push({ id: q.id, ...box, s: q.chest.s * H });
    if (!main || q.id === f.on) main = { x: cx, y: cy, top: ty, foot: fy };
    if (sel === q.id) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = Math.max(1.5, H / 240); ctx.setLineDash([H / 60, H / 90]); ctx.strokeRect(box.x, box.y, box.w, box.h); ctx.setLineDash([]); }
  }
  if (f.depth === 'fore') { const g = ctx.createRadialGradient(-W * 0.02, H * 0.9, H * 0.1, -W * 0.02, H * 0.9, H * 0.62); g.addColorStop(0, 'rgba(12,16,18,.95)'); g.addColorStop(0.65, 'rgba(12,16,18,.8)'); g.addColorStop(1, 'transparent'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  if (light) { ctx.save(); ctx.globalCompositeOperation = light.tint[1] > 0.4 ? 'multiply' : 'source-over'; ctx.globalAlpha = Math.min(0.85, light.tint[1] * (light.tint[1] > 0.4 ? 1.5 : 0.9)); ctx.fillStyle = light.tint[0]; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  if (!plain || f.fx?.length) overlay(ctx, W, H, f.fx, p, main || { x: W / 2, y: H / 2, top: H * 0.2, foot: H * 0.8 }, !dark && !im && !(light?.tint[1] > 0.4));
  if (f.fx?.includes('Impact frame') && p > HIT && p < HIT + 0.1) { ctx.fillStyle = '#fff'; for (const mode of ['saturation', 'difference']) { ctx.globalCompositeOperation = mode; ctx.fillRect(0, 0, W, H); } }
  ctx.restore();
  return { boxes, camera: c };
}

const ORDER = Object.keys(SIZES).filter((k) => !['Over-the-shoulder', 'POV', 'Insert'].includes(k));
export const stepSize = (shot, by) => { const i = ORDER.indexOf(shot); return ORDER[Math.max(0, Math.min(ORDER.length - 1, (i < 0 ? 3 : i) + by))]; };
export const angleName = (el) => (el > 62 ? "Bird's eye" : el > 14 ? 'High angle' : el < -38 ? "Worm's eye" : el < -11 ? 'Low angle' : 'Eye level');
