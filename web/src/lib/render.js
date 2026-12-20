// Compositor shared by the editor monitor and the exporter, so the preview is the render.
import { CAPTION_FONTS, captionAt, shotAt, vertical, bitrateOf } from '@shared/editor.js';
import { assetUrl } from './api.js';

// ---------- Media ----------
export class Media {
  constructor(onLoad) { this.imgs = new Map(); this.vids = new Map(); this.onLoad = onLoad; }
  img(id) {
    if (!id) return null;
    let im = this.imgs.get(id);
    if (!im) { im = new Image(); im.decoding = 'async'; im.onload = () => this.onLoad?.(); im.src = assetUrl(id); this.imgs.set(id, im); }
    return im.complete && im.naturalWidth ? im : null;
  }
  vid(id) {
    if (!id) return null;
    let v = this.vids.get(id);
    if (!v) { v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.onloadeddata = () => this.onLoad?.(); v.onseeked = () => this.onLoad?.(); v.src = assetUrl(id); this.vids.set(id, v); }
    return v;
  }
  ready(v) { return v && v.readyState >= 2 ? v : null; }
  async preload(tl) {
    const waits = [];
    for (const s of tl.shots) {
      if (s.f.image) { this.img(s.f.image); const im = this.imgs.get(s.f.image); waits.push(im.decode().catch(() => {})); }
      if (s.f.video) { const v = this.vid(s.f.video); if (v.readyState < 2) waits.push(new Promise((ok) => { v.addEventListener('loadeddata', ok, { once: true }); v.addEventListener('error', ok, { once: true }); })); }
    }
    await Promise.all(waits);
  }
  pauseAll(except) { for (const v of this.vids.values()) if (v !== except && !v.paused) v.pause(); }
  dispose() { for (const v of this.vids.values()) { v.pause(); v.removeAttribute('src'); v.load(); } this.vids.clear(); this.imgs.clear(); }
}

// Seconds into the source clip for a shot at timeline time t.
export const clipTime = (s, t) => Math.max(0, (+s.f.seek || 0) + (t - s.start));
const prevOf = (tl, s) => tl.shots[tl.shots.indexOf(s) - 1];
const ease = (p) => p * p * (3 - 2 * p);

// ---------- Picture ----------
function moveOf(f, p, local) {
  const m = { z: 1, x: 0, y: 0, r: 0 };
  switch (f.move) {
    case 'Push in': m.z = 1 + 0.1 * p; break;
    case 'Pull out': m.z = 1.1 - 0.1 * p; break;
    case 'Pan': m.z = 1.12; m.x = (0.5 - p) * 0.08; break;
    case 'Tracking': m.z = 1.14; m.x = (0.5 - p) * 0.11; break;
    case 'Tilt': m.z = 1.12; m.y = (0.5 - p) * 0.08; break;
    case 'Crane': m.z = 1.12 - 0.04 * p; m.y = (p - 0.5) * 0.09; break;
    case 'Handheld': m.z = 1.06; m.x = Math.sin(local * 2.1) * 0.006 + Math.sin(local * 5.3) * 0.003; m.y = Math.cos(local * 1.7) * 0.006; break;
    case 'Whip pan': m.z = 1.15; m.x = (0.5 - ease(p)) * 0.12; break;
    case 'Orbit': m.z = 1.12; m.x = Math.sin(p * Math.PI - Math.PI / 2) * 0.05; m.r = (p - 0.5) * 0.03; break;
    default: break;
  }
  return m;
}

function drawSource(ctx, W, H, src, sw, sh, f, p, local, still) {
  const m = still ? moveOf(f, p, local) : { z: 1, x: 0, y: 0, r: 0 };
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
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#1d1a2c'); g.addColorStop(1, '#2a2240');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const u = Math.min(W, H);
  ctx.fillStyle = '#ffffff55'; ctx.font = `600 ${u * 0.032}px ${CAPTION_FONTS.sans}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`${s.scene + 1}.${+s.path.split('.f')[1] + 1}  ${(s.f.shot || 'Shot').toUpperCase()}`, W / 2, H / 2 - u * 0.07);
  ctx.fillStyle = '#ffffffaa'; ctx.font = `${u * 0.04}px ${CAPTION_FONTS.serif}`;
  wrap(ctx, s.f.action || '', W * 0.7).slice(0, 3).forEach((l, i) => ctx.fillText(l, W / 2, H / 2 + i * u * 0.055));
}

function drawShot(ctx, W, H, s, t, media) {
  const f = s.f, local = t - s.start, p = Math.max(0, Math.min(1, local / s.dur));
  const v = f.video && media.ready(media.vid(f.video));
  if (v) return drawSource(ctx, W, H, v, v.videoWidth, v.videoHeight, f, p, local, false);
  const im = media.img(f.image);
  if (im) return drawSource(ctx, W, H, im, im.naturalWidth, im.naturalHeight, f, p, local, true);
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
  const pt = prev.start + prev.dur - 0.001;
  if (tr === 'dip') {
    if (p < 0.5) { ctx.globalAlpha = 1 - p * 2; drawShot(ctx, W, H, prev, pt, media); }
    else { ctx.globalAlpha = p * 2 - 1; drawShot(ctx, W, H, s, t, media); }
    ctx.globalAlpha = 1; return;
  }
  drawShot(ctx, W, H, prev, pt, media);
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
      const g = ctx.createLinearGradient(bx, 0, bx + u * 0.012, 0); g.addColorStop(0, '#ff7a96'); g.addColorStop(1, '#8a6cff');
      ctx.fillStyle = g; ctx.fillRect(bx, by, u * 0.012, x.sub ? u * 0.13 : u * 0.085);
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

// ---------- Audio ----------
// Every audible item on the cut with its envelope, honoring the mix.
export function audioItems(tl, mix) {
  const out = [];
  const gain = (k) => (mix?.[k]?.mute ? 0 : mix?.[k]?.vol ?? 1);
  for (const l of tl.lines) if (l.d.audio && gain('dialogue')) out.push({ key: 'l' + l.path + '.' + l.line, src: l.d.audio, start: l.start, vol: gain('dialogue') });
  for (const c of tl.cues) {
    const k = c.kind === 'music' ? 'music' : c.kind === 'ambience' ? 'ambience' : 'sfx';
    if (c.audio && gain(k)) out.push({ key: 'c' + c.id, src: c.audio, start: c.start, end: c.start + c.dur, vol: (c.volume ?? 0.8) * gain(k), fade: k !== 'sfx' });
  }
  return out;
}
export const envelope = (it, t) => (!it.fade || !it.end ? it.vol : it.vol * Math.max(0, Math.min(1, (t - it.start + 0.05) / 0.6, (it.end - t) / 1.5)));

const decoded = new Map();
async function decode(ctx, id) {
  if (!decoded.has(id)) decoded.set(id, fetch(assetUrl(id)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null));
  return decoded.get(id);
}
const RATE = 48000;
async function renderAudio(items, a, b) {
  const len = Math.max(1, Math.round((b - a) * RATE));
  const ctx = new OfflineAudioContext(2, len, RATE);
  for (const it of items) {
    const buf = await decode(ctx, it.src); if (!buf) continue;
    const end = Math.min(it.end ?? it.start + buf.duration, it.start + buf.duration);
    if (end <= a || it.start >= b) continue;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(); src.connect(g).connect(ctx.destination);
    g.gain.setValueAtTime(envelope(it, a), 0);
    if (it.fade && it.end) for (const pt of [it.start + 0.6, it.end - 1.5, it.end]) if (pt > a && pt < b) g.gain.linearRampToValueAtTime(envelope(it, pt), pt - a);
    const from = Math.max(it.start, a);
    src.start(from - a, from - it.start, end - from);
  }
  return ctx.startRendering();
}

// ---------- Export ----------
export async function exportVideo({ tl, cues, cfg, preset, fps = 30, mix, onProgress, signal }) {
  const mb = await import('mediabunny');
  const W = preset.w, H = preset.h;
  const vcodec = await mb.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H });
  if (!vcodec) throw new Error(`This device can't encode ${W}×${H} video.`);
  const acodec = await mb.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: RATE });
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const media = new Media();
  await media.preload(tl);
  if (document.fonts?.ready) await document.fonts.ready;
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const video = new mb.CanvasSource(canvas, { codec: vcodec, bitrate: bitrateOf(preset, fps), keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  const items = audioItems(tl, mix);
  const audio = acodec && items.length ? new mb.AudioBufferSource({ codec: acodec, bitrate: 192e3 }) : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  const total = Math.max(1 / fps, tl.total), frames = Math.ceil(total * fps), SEG = 10;
  const model = { tl, cues, cfg, preset };
  try {
    for (let a = 0; a < total; a += SEG) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      const b = Math.min(total, a + SEG);
      if (audio) await audio.add(await renderAudio(items, a, b));
      for (let i = Math.round(a * fps); i < Math.min(frames, Math.round(b * fps)); i++) {
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
        const t = i / fps;
        await seekVideos(tl, t, media);
        drawFrame(ctx, W, H, t, model, media);
        await video.add(t, 1 / fps);
        if (i % 6 === 0) onProgress?.(i / frames);
      }
    }
    video.close(); audio?.close();
    await output.finalize();
  } catch (err) { await output.cancel().catch(() => {}); media.dispose(); throw err; }
  media.dispose();
  onProgress?.(1);
  return new Blob([target.buffer], { type: 'video/mp4' });
}

// Put every clip needed at time t on its exact frame.
async function seekVideos(tl, t, media) {
  const s = shotAt(tl, t); if (!s) return;
  const need = [s];
  const p = prevOf(tl, s);
  if (p && (s.f.transition || 'cut') !== 'cut' && t - s.start < (+s.f.tdur || 0.5)) need.push(p);
  await Promise.all(need.filter((x) => x.f.video).map((x) => {
    const v = media.vid(x.f.video); if (!v.duration) return null;
    const want = Math.min(v.duration - 0.02, clipTime(x, x === s ? t : x.start + x.dur - 0.001));
    if (Math.abs(v.currentTime - want) < 0.001) return null;
    return new Promise((ok) => { const done = () => ok(); v.addEventListener('seeked', done, { once: true }); setTimeout(done, 1500); v.currentTime = want; });
  }));
}

// A still of one moment, e.g. for thumbnails.
export async function exportStill({ tl, cues, cfg, preset, t }) {
  const canvas = document.createElement('canvas'); canvas.width = preset.w; canvas.height = preset.h;
  const media = new Media(); await media.preload(tl); await seekVideos(tl, t, media);
  drawFrame(canvas.getContext('2d'), preset.w, preset.h, t, { tl, cues, cfg: { ...cfg, on: false }, preset }, media);
  media.dispose();
  return new Promise((ok) => canvas.toBlob(ok, 'image/png'));
}
export { vertical };
