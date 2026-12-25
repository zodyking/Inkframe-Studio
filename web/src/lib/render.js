// Compositor shared by the editor monitor and the exporter, so the preview is the render.
import { moveOf } from '@shared/stage.js';
import { overlay, drawSet } from './stage.js';
import { spokenIn } from '@shared/director.js';
import { CAPTION_FONTS, captionAt, shotAt, vertical, bitrateOf } from '@shared/editor.js';
import { assetUrl } from './api.js';
import { RATE, renderSound } from './sound.js';

// ---------- Media ----------
const MAX_VIDS = 10; // browsers cap how many videos a page may hold open
export class Media {
  constructor(onLoad) { this.imgs = new Map(); this.vids = new Map(); this.onLoad = onLoad; }
  img(id) {
    if (!id) return null;
    let im = this.imgs.get(id);
    if (!im) { im = new Image(); im.decoding = 'async'; im.onload = () => this.onLoad?.(); im.src = assetUrl(id); this.imgs.set(id, im); }
    return im.complete && im.naturalWidth ? im : null;
  }
  // slot: a second copy of a clip, for a transition between two shots cut from the same one.
  vid(id, slot = '') {
    if (!id) return null;
    const key = id + slot;
    let v = this.vids.get(key);
    if (v) { this.vids.delete(key); this.vids.set(key, v); return v; }
    v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onloadeddata = v.onseeked = () => this.onLoad?.();
    v.onerror = () => { v.failed = true; this.onLoad?.(); };
    v.src = assetUrl(id); this.vids.set(key, v);
    for (const [k, x] of this.vids) { if (this.vids.size <= MAX_VIDS) break; this.drop(k, x); }
    return v;
  }
  drop(k, v) { v.onloadeddata = v.onseeked = v.onerror = null; v.pause(); v.removeAttribute('src'); v.load(); this.vids.delete(k); }
  ready(v) { return v && v.readyState >= 2 ? v : null; }
  // Resolves once the clip can be drawn, or can't be.
  loaded(v) {
    if (v.readyState >= 2 || v.failed) return Promise.resolve();
    return new Promise((ok) => { const end = () => { clearTimeout(tm); v.removeEventListener('loadeddata', end); v.removeEventListener('error', end); ok(); }; const tm = setTimeout(end, 20000); v.addEventListener('loadeddata', end); v.addEventListener('error', end); });
  }
  async image(id) { if (!id) return; this.img(id); await this.imgs.get(id).decode().catch(() => {}); }
  pauseAll(except) { for (const v of this.vids.values()) if (v !== except && !v.paused) v.pause(); }
  dispose() { for (const [k, v] of [...this.vids]) this.drop(k, v); this.imgs.clear(); }
}

// Seconds into the source clip for a shot at timeline time t.
export const clipTime = (s, t) => Math.max(0, (+s.f.seek || 0) + (t - s.start));
const prevOf = (tl, s) => tl.shots[tl.shots.indexOf(s) - 1];
const ease = (p) => p * p * (3 - 2 * p);

// ---------- Picture ----------
// A held drawing under a moving camera: every move has a version that works on one flat picture.
function drift(f, p, local) {
  const m = { z: 1, x: 0, y: 0, r: 0 }, q = ease(p), snap = (at, len) => 1 - (1 - Math.max(0, Math.min(1, (p - at) / len))) ** 3;
  switch (moveOf(f.move).id) {
    case 'Push in': m.z = 1 + 0.12 * p; break;
    case 'Pull out': m.z = 1.14 - 0.12 * p; break;
    case 'Pan left': m.z = 1.14; m.x = (p - 0.5) * 0.1; break;
    case 'Pan right': m.z = 1.14; m.x = (0.5 - p) * 0.1; break;
    case 'Tracking': m.z = 1.16; m.x = (0.5 - p) * 0.13; m.y = Math.sin(local * 7) * 0.003; break;
    case 'Tilt up': m.z = 1.14; m.y = (p - 0.5) * 0.1; break;
    case 'Tilt down': m.z = 1.14; m.y = (0.5 - p) * 0.1; break;
    case 'Crane up': m.z = 1.16 - 0.06 * p; m.y = (p - 0.5) * 0.1; break;
    case 'Crane down': m.z = 1.1 + 0.06 * p; m.y = (0.5 - p) * 0.09; break;
    case 'Handheld': m.z = 1.06; m.x = Math.sin(local * 2.1) * 0.006 + Math.sin(local * 5.3) * 0.003; m.y = Math.cos(local * 1.7) * 0.006; break;
    case 'Orbit': m.z = 1.14; m.x = Math.sin(p * Math.PI - Math.PI / 2) * 0.055; m.r = (p - 0.5) * 0.03; break;
    case 'Crash zoom': m.z = 1 + 0.45 * snap(0.2, 0.15); break;
    case 'Whip pan': m.z = 1.3; m.x = 0.15 * (1 - snap(0, 0.25)); break;
    case 'Dolly zoom': m.z = 1.3 - 0.28 * q; break;
    case '360 orbit': case 'Bullet time': m.z = 1.2; m.x = Math.cos(p * Math.PI) * 0.09; m.r = (0.5 - p) * 0.05; break;
    case 'Drone dive': m.z = 1.6 - 0.55 * q; m.r = (1 - q) * 0.12; break;
    case 'Ground rush': m.z = 1 + 0.4 * p * p; break;
    case 'Barrel roll': m.z = 1.25 + 0.1 * p; m.r = (q - 0.5) * 0.22; break;
    default: break;
  }
  if (f.fx?.includes('Screen shake')) { const k = Math.exp(-local * 3); m.z = Math.max(m.z, 1.06); m.x += Math.sin(local * 71) * 0.018 * k; m.y += Math.cos(local * 83) * 0.018 * k; }
  return m;
}
// Weather, sparks and flashes keep moving over a held drawing.
const LIVE_FX = ['Speed lines', 'Rain', 'Embers', 'Petals', 'Lightning', 'Lens flare'];
function liven(ctx, W, H, f, local) {
  const fx = (f.fx || []).filter((x) => LIVE_FX.includes(x));
  if (fx.length) overlay(ctx, W, H, fx, local * 0.4, { x: W / 2, y: H / 2, top: H * 0.1, foot: H * 0.9 });
  if (f.fx?.includes('Impact frame') && local < 0.1) { ctx.save(); ctx.globalCompositeOperation = 'difference'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}

function drawSource(ctx, W, H, src, sw, sh, f, p, local, still) {
  const m = still ? drift(f, p, local) : { z: 1, x: 0, y: 0, r: 0 };
  const fx = f.focus?.x ?? 0.5, fy = f.focus?.y ?? 0.5;
  const sc = Math.max(W / sw, H / sh) * m.z * (+f.zoom || 1);
  const dw = sw * sc, dh = sh * sc;
  let dx = (W - dw) * fx + m.x * W, dy = (H - dh) * fy + m.y * H;
  dx = Math.min(0, Math.max(W - dw, dx)); dy = Math.min(0, Math.max(H - dh, dy));
  if (m.r) { ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(m.r); ctx.translate(-W / 2, -H / 2); }
  ctx.drawImage(src, dx, dy, dw, dh);
  if (m.r) ctx.restore();
}

function placeholder(ctx, W, H, s) {
  ctx.fillStyle = '#232728'; ctx.fillRect(0, 0, W, H);
  const u = Math.min(W, H);
  ctx.fillStyle = '#ffffff55'; ctx.font = `600 ${u * 0.032}px ${CAPTION_FONTS.sans}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`${s.scene + 1}.${+s.path.split('.f')[1] + 1}  ${(s.f.shot || 'Shot').toUpperCase()}`, W / 2, H / 2 - u * 0.07);
  ctx.fillStyle = '#ffffffaa'; ctx.font = `${u * 0.04}px ${CAPTION_FONTS.serif}`;
  wrap(ctx, s.f.action || '', W * 0.7).slice(0, 3).forEach((l, i) => ctx.fillText(l, W / 2, H / 2 + i * u * 0.055));
}

function drawShot(ctx, W, H, s, t, media, slot) {
  const f = s.f, local = t - s.start, p = Math.max(0, Math.min(1, local / s.dur));
  const v = f.video && media.ready(media.vid(f.video, slot));
  if (v) return drawSource(ctx, W, H, v, v.videoWidth, v.videoHeight, f, p, local, false);
  const im = media.img(f.image);
  if (im) { drawSource(ctx, W, H, im, im.naturalWidth, im.naturalHeight, f, p, local, true); return liven(ctx, W, H, f, local); }
  // Not drawn yet: play its set-up, so the cut can be watched before anything is paid for.
  const set = media.sets?.(s);
  if (set) { ctx.save(); drawSet(ctx, W, H, { ...set, p, plain: true, dark: true }); ctx.restore(); return; }
  placeholder(ctx, W, H, s);
}

function drawPicture(ctx, W, H, tl, t, media) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const s = shotAt(tl, t); if (!s) return;
  const tr = s.f.transition || 'cut', td = Math.min(+s.f.tdur || 0.5, s.dur * 0.9), local = t - s.start;
  const prev = prevOf(tl, s);
  if (tr === 'cut' || local >= td) return drawShot(ctx, W, H, s, t, media);
  const p = ease(local / td);
  if (tr === 'fade') { ctx.globalAlpha = p; drawShot(ctx, W, H, s, t, media); ctx.globalAlpha = 1; return; }
  if (tr === 'flash') { drawShot(ctx, W, H, s, t, media); ctx.fillStyle = `rgba(255,255,255,${1 - p})`; ctx.fillRect(0, 0, W, H); return; }
  if (!prev) { ctx.globalAlpha = p; drawShot(ctx, W, H, s, t, media); ctx.globalAlpha = 1; return; }
  const pt = prev.start + prev.dur - 0.001, slot = slotOf(s, prev);
  if (tr === 'dip') {
    if (p < 0.5) { ctx.globalAlpha = 1 - p * 2; drawShot(ctx, W, H, prev, pt, media, slot); }
    else { ctx.globalAlpha = p * 2 - 1; drawShot(ctx, W, H, s, t, media); }
    ctx.globalAlpha = 1; return;
  }
  drawShot(ctx, W, H, prev, pt, media, slot);
  if (tr === 'wipe') { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W * p, H); ctx.clip(); drawShot(ctx, W, H, s, t, media); ctx.restore(); return; }
  ctx.globalAlpha = p; drawShot(ctx, W, H, s, t, media); ctx.globalAlpha = 1;
}

// ---------- Text ----------
function wrap(ctx, text, max) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/).filter(Boolean)) { const n = line ? line + ' ' + w : w; if (ctx.measureText(n).width > max && line) { out.push(line); line = w; } else line = n; }
  if (line) out.push(line);
  return out;
}
function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

function drawCaptions(ctx, W, H, cues, cfg, t, safe) {
  const active = captionAt(cues, t).slice(-2);
  if (!active.length) return;
  const vert = H > W, base = (vert ? W * 0.062 : H * 0.048) * (cfg.size || 1);
  const pop = cfg.style === 'pop';
  const fam = CAPTION_FONTS[pop && cfg.font === 'sans' ? 'heavy' : cfg.font] || CAPTION_FONTS.sans;
  const size = pop ? base * 1.25 : base;
  const max = W * (vert ? 0.8 : 0.84);
  // Layout: tokens with color/weight, wrapped into lines.
  const lines = [];
  for (const c of active) {
    const italic = c.italic ? 'italic ' : '';
    const toks = [];
    if (c.prefix) toks.push({ text: c.prefix.trimEnd(), font: `${italic}800 ${size}px ${fam}`, color: c.color, gap: true });
    const n = c.words.length, per = (c.end - c.start) / Math.max(1, n), cur = Math.min(n - 1, Math.floor((t - c.start) / per));
    c.words.forEach((w, i) => toks.push({ text: w, font: `${italic}${pop ? 900 : 650} ${size}px ${fam}`, color: pop ? (i === cur ? c.color : '#ffffff') : c.color, big: pop && i === cur }));
    let line = [], wsum = 0;
    for (const tk of toks) {
      ctx.font = tk.font; tk.w = ctx.measureText(tk.text).width * (tk.big ? 1.12 : 1);
      const space = ctx.measureText(' ').width;
      if (line.length && wsum + space + tk.w > max) { lines.push({ toks: line, w: wsum }); line = []; wsum = 0; }
      wsum += (line.length ? space : 0) + tk.w; tk.space = line.length ? space : 0; line.push(tk);
    }
    if (line.length) lines.push({ toks: line, w: wsum });
  }
  const lh = size * 1.28, total = lines.length * lh;
  const pos = cfg.position === 'auto' ? (vert ? 'lower' : 'bottom') : cfg.position;
  let y = pos === 'top' ? H * ((safe?.top || 0) + 0.05) : pos === 'middle' ? H / 2 - total / 2 : pos === 'lower' ? H * 0.7 - total / 2 : H * (1 - Math.max(0.07, safe?.bottom || 0)) - total;
  ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
  for (const ln of lines) {
    let x = (W - ln.w) / 2;
    if (cfg.style === 'box') { ctx.fillStyle = 'rgba(8,6,16,.66)'; rrect(ctx, x - size * 0.4, y - size * 0.12, ln.w + size * 0.8, lh, size * 0.22); ctx.fill(); }
    for (const tk of ln.toks) {
      x += tk.space; ctx.font = tk.font;
      ctx.save();
      if (tk.big) { ctx.translate(x + tk.w / 2, y + size / 2); ctx.scale(1.12, 1.12); ctx.translate(-(x + tk.w / 2), -(y + size / 2)); }
      if (cfg.style === 'shadow') { ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = size * 0.25; ctx.shadowOffsetY = size * 0.06; }
      if (cfg.style === 'outline' || pop) { ctx.strokeStyle = '#000'; ctx.lineWidth = size * (pop ? 0.2 : 0.14); ctx.strokeText(tk.text, x + (tk.big ? tk.w * 0.054 : 0), y); }
      ctx.fillStyle = tk.color; ctx.fillText(tk.text, x + (tk.big ? tk.w * 0.054 : 0), y);
      ctx.restore();
      x += tk.w;
    }
    y += lh;
  }
}

function drawTitles(ctx, W, H, titles, t) {
  const u = Math.min(W, H);
  for (const x of titles) {
    if (t < x.start || t >= x.start + x.dur) continue;
    const a = Math.max(0, Math.min(1, (t - x.start) / 0.45, (x.start + x.dur - t) / 0.45));
    ctx.save(); ctx.globalAlpha = a; ctx.textBaseline = 'middle';
    if (x.style === 'card') { ctx.globalAlpha = 1; ctx.fillStyle = `rgba(6,5,12,${a})`; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = a; }
    if (x.style === 'lower') {
      const slide = (1 - Math.min(1, (t - x.start) / 0.45)) * -W * 0.05;
      ctx.font = `700 ${u * 0.05}px ${CAPTION_FONTS.sans}`; const tw = ctx.measureText(x.text || '').width;
      ctx.font = `${u * 0.032}px ${CAPTION_FONTS.sans}`; const sw = ctx.measureText(x.sub || '').width;
      const bx = W * 0.06 + slide, by = H * 0.74, bw = Math.max(tw, sw) + u * 0.08;
      ctx.fillStyle = 'rgba(10,8,20,.72)'; rrect(ctx, bx, by, bw, x.sub ? u * 0.13 : u * 0.085, u * 0.012); ctx.fill();
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(bx, by, u * 0.012, x.sub ? u * 0.13 : u * 0.085);
      ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = `700 ${u * 0.05}px ${CAPTION_FONTS.sans}`; ctx.fillText(x.text || '', bx + u * 0.04, by + u * 0.045);
      if (x.sub) { ctx.fillStyle = '#ffffffb8'; ctx.font = `${u * 0.032}px ${CAPTION_FONTS.sans}`; ctx.fillText(x.sub, bx + u * 0.04, by + u * 0.097); }
    } else if (x.style === 'caption') {
      ctx.textAlign = 'left'; ctx.font = `italic 500 ${u * 0.034}px ${CAPTION_FONTS.serif}`; ctx.fillStyle = '#fff';
      ctx.shadowColor = '#000'; ctx.shadowBlur = u * 0.02; ctx.fillText(x.text || '', W * 0.05, H * 0.08);
    } else {
      const big = x.style === 'card' ? 0.085 : 0.1;
      ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = u * 0.03;
      ctx.font = `600 ${u * big}px ${CAPTION_FONTS.serif}`;
      const ls = wrap(ctx, x.text || '', W * 0.84), lh = u * big * 1.15;
      const y0 = H / 2 - ((ls.length - 1) * lh) / 2 - (x.sub ? u * 0.03 : 0);
      ls.forEach((l, i) => ctx.fillText(l, W / 2, y0 + i * lh));
      if (x.sub) { ctx.font = `500 ${u * 0.036}px ${CAPTION_FONTS.sans}`; ctx.fillStyle = '#ffffffcc'; ctx.fillText(x.sub.toUpperCase(), W / 2, y0 + ls.length * lh + u * 0.01); }
    }
    ctx.restore();
  }
}

function drawGuides(ctx, W, H, safe) {
  ctx.save(); ctx.setLineDash([6, 6]); ctx.lineWidth = Math.max(1, W / 900); ctx.strokeStyle = 'rgba(255,255,255,.35)';
  const s = safe || { top: 0.05, bottom: 0.05, side: 0.05 };
  ctx.strokeRect(W * s.side, H * s.top, W * (1 - 2 * s.side), H * (1 - s.top - s.bottom));
  if (safe) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(0, 0, W, H * s.top); ctx.fillRect(0, H * (1 - s.bottom), W, H * s.bottom); }
  ctx.restore();
}

// model: { tl, cues, cfg, preset, guides }
export function drawFrame(ctx, W, H, t, model, media) {
  ctx.save();
  drawPicture(ctx, W, H, model.tl, t, media);
  drawTitles(ctx, W, H, model.tl.titles || [], t);
  if (model.cfg?.on) drawCaptions(ctx, W, H, model.cues, model.cfg, t, model.preset?.safe);
  if (model.guides) drawGuides(ctx, W, H, model.preset?.safe);
  ctx.restore();
}

// ---------- Keeping clips on time ----------
const TAIL = 0.04;
// Clips visible at t: the shot, plus the one before it during a transition.
export function clipsAt(tl, t) {
  const s = shotAt(tl, t); if (!s) return [];
  const out = s.f.video ? [{ id: s.f.video, slot: '', at: clipTime(s, Math.min(t, s.start + s.dur - 0.001)) }] : [];
  const p = prevOf(tl, s);
  if (p?.f.video && inTransition(s, t)) out.push({ id: p.f.video, slot: slotOf(s, p), at: clipTime(p, p.start + p.dur - 0.001) });
  return out;
}
const inTransition = (s, t) => (s.f.transition || 'cut') !== 'cut' && t - s.start < Math.min(+s.f.tdur || 0.5, s.dur * 0.9);
const slotOf = (s, p) => (p.f.video === s.f.video ? '#prev' : '');
const within = (v, x) => (Number.isFinite(v.duration) ? Math.max(0, Math.min(v.duration - TAIL, x)) : x);

// Live preview: play the current clip, hold its last frame when the shot runs longer, and cue up the next one.
export function syncClips(tl, t, media, playing) {
  const list = clipsAt(tl, t), s = shotAt(tl, t);
  let live = null;
  list.forEach((c, i) => {
    const v = media.vid(c.id, c.slot), want = within(v, c.at);
    const run = playing && i === 0 && s?.f.video === c.id && c.slot === '' && want >= c.at - 0.001;
    if (run) { live = v; if (Math.abs(v.currentTime - want) > 0.2 && !v.seeking) v.currentTime = want; if (v.paused) v.play().catch(() => {}); }
    else { if (!v.paused) v.pause(); if (Math.abs(v.currentTime - want) > 0.02 && !v.seeking) v.currentTime = want; }
  });
  const next = tl.shots[tl.shots.indexOf(s) + 1];
  if (next?.f.video && !list.some((c) => c.id === next.f.video)) { const v = media.vid(next.f.video), want = within(v, clipTime(next, next.start)); if (v.paused && !v.seeking && Math.abs(v.currentTime - want) > 0.02) v.currentTime = want; }
  if (next?.f.image) media.img(next.f.image);
  media.pauseAll(live);
  return live;
}

// Export: every clip needed at t, on its exact frame.
async function seekClips(tl, t, media) {
  const s = shotAt(tl, t); if (!s) return;
  const p = inTransition(s, t) && prevOf(tl, s);
  await Promise.all([media.image(s.f.image), p && media.image(p.f.image), ...clipsAt(tl, t).map(async (c) => {
    const v = media.vid(c.id, c.slot); await media.loaded(v);
    if (v.readyState < 1) return;
    const want = within(v, c.at);
    if (Math.abs(v.currentTime - want) < 0.001) return;
    await new Promise((ok) => { const end = () => { clearTimeout(tm); v.removeEventListener('seeked', end); ok(); }; const tm = setTimeout(end, 3000); v.addEventListener('seeked', end); v.currentTime = want; });
    await media.loaded(v);
  })]);
}

// ---------- Sound ----------
// Every audible item on the cut, honoring the mix: clip sound, voices, music, ambience and effects.
export function audioItems(tl, mix) {
  const out = [];
  const gain = (k) => (mix?.[k]?.mute ? 0 : mix?.[k]?.vol ?? 1);
  for (const s of tl.shots) {
    const f = s.f, vol = (f.volume ?? 1) * gain('clips');
    // A recorded take replaces the voice in the clip.
    const retaken = spokenIn(f) && (f.dialogue || []).some((d) => d.speaker && d.audio);
    if (!f.video || f.mute || retaken || !vol) continue;
    const from = +f.seek || 0, last = out.at(-1);
    // Pieces split from one clip and still side by side play as one.
    if (last && last.src === f.video && last.vol === vol && Math.abs(last.end - s.start) < 0.001 && Math.abs(last.from + last.end - last.start - from) < 0.011) { last.end = s.start + s.dur; continue; }
    out.push({ key: 'v' + s.id, clip: true, src: f.video, start: s.start, end: s.start + s.dur, from, vol, fadeIn: 0.008, fadeOut: 0.008 });
  }
  for (const l of tl.lines) if (l.d.audio && gain('dialogue') && l.start < tl.total) out.push({ key: `l${l.d.id || l.path + '.' + l.line}`, src: l.d.audio, start: l.start, end: tl.total, vol: gain('dialogue') });
  for (const c of tl.cues) {
    const k = c.kind === 'music' ? 'music' : c.kind === 'ambience' ? 'ambience' : 'sfx', vol = (c.volume ?? 0.8) * gain(k);
    if (!c.audio || !vol || c.start >= tl.total) continue;
    const soft = k !== 'sfx';
    out.push({ key: 'c' + c.id, src: c.audio, start: c.start, end: Math.min(tl.total, c.start + c.dur), from: +c.seek || 0, vol, loop: k === 'ambience', fadeIn: soft && !c.joined ? 0.6 : 0.008, fadeOut: soft && !c.tail ? 1.5 : 0.008 });
  }
  return out;
}

// ---------- Export ----------
export async function exportVideo({ tl, cues, cfg, preset, fps = 30, mix, onProgress, signal, sink }) {
  const mb = await import('mediabunny');
  const W = preset.w, H = preset.h;
  const vcodec = await mb.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H });
  if (!vcodec) throw new Error(`This device can't encode ${W}×${H} video.`);
  const acodec = await mb.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: RATE });
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const items = audioItems(tl, mix);
  if (items.length && !acodec) throw new Error("This device can't encode sound.");
  const media = new Media(), missing = new Set();
  if (document.fonts?.ready) await document.fonts.ready;
  // With a sink the file is written out as it renders, so long episodes don't have to fit in memory.
  const target = sink ? new mb.StreamTarget(new WritableStream({ write: ({ data, position }) => sink(data, position) }), { chunked: true, chunkSize: 8 * 1024 * 1024 }) : new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: sink ? false : 'in-memory' }), target });
  const video = new mb.CanvasSource(canvas, { codec: vcodec, bitrate: bitrateOf(preset, fps), keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  const audio = items.length ? new mb.AudioBufferSource({ codec: acodec, bitrate: 192e3 }) : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  const total = Math.max(1 / fps, tl.total), frames = Math.ceil(total * fps), SEG = 10;
  const model = { tl, cues, cfg, preset };
  try {
    for (let a = 0; a < total; a += SEG) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      const b = Math.min(total, a + SEG);
      if (audio) await audio.add(await renderSound(items, a, b, missing));
      for (let i = Math.round(a * fps); i < (b >= total ? frames : Math.round(b * fps)); i++) {
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
        const t = i / fps;
        await seekClips(tl, t, media);
        drawFrame(ctx, W, H, t, model, media);
        await video.add(t, 1 / fps);
        if (i % 6 === 0) onProgress?.(i / frames, canvas);
      }
    }
    video.close(); audio?.close();
    await output.finalize();
  } catch (err) { await output.cancel().catch(() => {}); media.dispose(); throw err; }
  media.dispose();
  onProgress?.(1);
  return { blob: sink ? null : new Blob([target.buffer], { type: 'video/mp4' }), missing: missing.size };
}

// A still of one moment, e.g. for thumbnails.
export async function exportStill({ tl, cues, cfg, preset, t }) {
  const canvas = document.createElement('canvas'); canvas.width = preset.w; canvas.height = preset.h;
  const media = new Media(); await seekClips(tl, t, media);
  drawFrame(canvas.getContext('2d'), preset.w, preset.h, t, { tl, cues, cfg: { ...cfg, on: false }, preset }, media);
  media.dispose();
  return new Promise((ok) => canvas.toBlob(ok, 'image/png'));
}
export { vertical };
