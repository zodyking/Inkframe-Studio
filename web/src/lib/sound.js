// Sound for the editor: decoding, waveforms, and one scheduler used by both live playback and export,
// so what plays in the preview is what lands in the file.
import { useEffect, useState } from 'react';
import { assetUrl } from './api.js';

export const RATE = 48000;
const KEEP = 400e6; // decoded audio kept in memory
const PEAKS = 40; // waveform points per second

const buffers = new Map(); // id -> AudioBuffer, oldest first
const pending = new Map(); // id -> Promise<AudioBuffer | null>
const infos = new Map(); // id -> { dur, peaks } or { none: true }
let decoder, busy = 0;
const line = [];
const turn = () => new Promise((ok) => { if (busy < 4) { busy++; ok(); } else line.push(ok); });
const done = () => { const n = line.shift(); if (n) n(); else busy--; };

const bytes = (b) => b.length * b.numberOfChannels * 4;
function keep(id, b) {
  buffers.set(id, b);
  let sum = 0; for (const x of buffers.values()) sum += bytes(x);
  for (const [k, x] of buffers) { if (sum <= KEEP || k === id) break; buffers.delete(k); sum -= bytes(x); }
}
export function peaksOf(b) {
  const step = Math.floor(b.sampleRate / PEAKS), n = Math.ceil(b.length / step), out = new Float32Array(n), ch = b.getChannelData(0);
  for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step, e = Math.min(b.length, j + step); j < e; j += 4) { const v = Math.abs(ch[j]); if (v > m) m = v; } out[i] = m; }
  return out;
}

const ready = (id) => { const b = buffers.get(id); if (b) { buffers.delete(id); buffers.set(id, b); } return b; };
// Sound of any asset, including the audio track of a video. null when it has none.
export function decode(id) {
  const have = ready(id); if (have) return Promise.resolve(have);
  if (infos.get(id)?.none) return Promise.resolve(null);
  if (!pending.has(id)) pending.set(id, (async () => {
    await turn();
    try {
      const r = await fetch(assetUrl(id));
      if (!r.ok) { if (r.status === 404) infos.set(id, { none: true }); return null; }
      const data = await r.arrayBuffer();
      decoder ||= new OfflineAudioContext(2, 1, RATE);
      let b; try { b = await decoder.decodeAudioData(data); } catch { infos.set(id, { none: true }); return null; }
      if (!infos.has(id)) infos.set(id, { dur: b.duration, peaks: peaksOf(b) });
      keep(id, b);
      return b;
    } catch { return null; } finally { pending.delete(id); done(); }
  })());
  return pending.get(id);
}
export async function soundInfo(id) { if (!infos.has(id)) await decode(id); return infos.get(id) || null; }
export function useSound(id) {
  const [, set] = useState(0);
  useEffect(() => { let on = true; if (id && !infos.has(id)) soundInfo(id).then(() => on && set((n) => n + 1)); return () => { on = false; }; }, [id]);
  return id ? infos.get(id) : undefined;
}

// Timeline second at which an item goes quiet.
export const endOf = (it, dur) => (it.loop ? it.end : Math.min(it.end ?? Infinity, it.start + dur - (it.from || 0)));
// Loudness 0..1 at time t, from the item's fades.
export const envelope = (it, t, end = it.end) => Math.max(0, Math.min(1, it.fadeIn ? (t - it.start) / it.fadeIn : 1, it.fadeOut ? (end - t) / it.fadeOut : 1));

// Play the part of an item from timeline second t on, where t is `at` on the context clock. until: stop early.
export function place(ctx, it, buf, t, at, until = Infinity) {
  const end = endOf(it, buf.duration), a = Math.max(it.start, t), b = Math.min(end, until);
  if (!(b - a > 0.001)) return null;
  const on = (x) => at + (x - t);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const env = ctx.createGain(), vol = ctx.createGain(); vol.gain.value = it.vol;
  src.connect(env).connect(vol).connect(ctx.destination);
  env.gain.setValueAtTime(envelope(it, a, end), on(a));
  const fi = it.fadeIn || 0, fo = it.fadeOut || 0, L = end - it.start;
  const pts = fi + fo > L ? [it.start + (L * fi) / (fi + fo), end] : [it.start + fi, end - fo, end];
  for (const p of pts) if (p > a) env.gain.linearRampToValueAtTime(envelope(it, p, end), on(p));
  const from = (it.from || 0) + (a - it.start);
  if (it.loop) { src.loop = true; src.start(on(a), from % buf.duration, b - a); } else src.start(on(a), from, b - a);
  return { src, vol };
}

const sigOf = (it) => [it.src, it.start, it.end, it.from, it.loop, it.fadeIn, it.fadeOut].join('|');
// Live playback. Called every frame with the clock; picks up seeks, mutes, new takes and moved clips by itself.
export class Mixer {
  constructor() { this.live = new Map(); this.ctx = null; this.anchor = null; }
  sync(items, t) {
    this.ctx ||= new AudioContext({ sampleRate: RATE });
    const { ctx, live } = this;
    if (ctx.state !== 'running') { ctx.resume().catch(() => {}); this.silence(); this.warm(items, t); return; }
    const pos = this.anchor && this.anchor.t + (ctx.currentTime - this.anchor.c);
    if (pos == null || Math.abs(pos - t) > 0.08) { this.silence(); this.anchor = { t, c: ctx.currentTime }; }
    const now = this.anchor.t + (ctx.currentTime - this.anchor.c);
    const want = new Map(items.map((it) => [it.key, it]));
    for (const [k, n] of live) { const it = want.get(k); if (!it || sigOf(it) !== n.sig) { n.src.stop(); live.delete(k); } else if (it.vol !== n.v) { n.v = it.vol; n.vol.gain.setTargetAtTime(it.vol, ctx.currentTime, 0.02); } }
    for (const it of items) {
      if (live.has(it.key) || it.start > now + 1 || (it.end ?? Infinity) <= now) continue;
      const buf = ready(it.src); if (!buf) continue;
      const n = place(ctx, it, buf, now, ctx.currentTime);
      if (n) live.set(it.key, { ...n, sig: sigOf(it), v: it.vol });
    }
    this.warm(items, now);
  }
  warm(items, t) { for (const it of items) if (it.start < t + 12 && (it.end ?? it.start + 60) > t && !buffers.has(it.src)) decode(it.src); }
  silence() { for (const n of this.live.values()) n.src.stop(); this.live.clear(); this.anchor = null; }
  close() { this.silence(); this.ctx?.close().catch(() => {}); this.ctx = null; }
}

export async function renderSound(items, a, b, missing) {
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.round((b - a) * RATE)), RATE);
  for (const it of items) {
    if (it.start >= b || (it.end ?? Infinity) <= a) continue;
    const buf = await decode(it.src);
    if (buf) place(ctx, it, buf, a, 0, b); else if (!it.clip) missing?.add(it.src);
  }
  return ctx.startRendering();
}
