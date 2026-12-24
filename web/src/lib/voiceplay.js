import { useEffect, useState } from 'react';
import { assetUrl } from './api.js';
import { pitchOf, writeWav } from '@shared/wave.js';
import { dress } from '@shared/sfx.js';

// Playing one take at a time, with its loudness on tap for the voice orb and its position for the waveform.
let ctx, tap, node, ended; const subs = new Set();
export const now = { key: null, at: 0, dur: 0, level: 0, sound: null };
const tell = () => subs.forEach((f) => f());
// Whoever started the sound hears whether it played to its end or was cut off.
export const stopTake = (done = false) => { const n = node, say = ended; node = null; ended = null; if (n) { n.onended = null; try { n.stop(); } catch {} } now.key = null; now.level = 0; now.sound = null; tell(); say?.(done === true); };
export async function playTake(key, buffer, from = 0, onEnd) {
  stopTake(); ctx ||= new AudioContext(); if (ctx.state === 'suspended') await ctx.resume();
  if (!tap) { tap = ctx.createAnalyser(); tap.fftSize = 512; tap.connect(ctx.destination); }
  const n = ctx.createBufferSource(); n.buffer = buffer; n.connect(tap); node = n; n.onended = () => { if (node === n) stopTake(true); }; ended = onEnd;
  const start = ctx.currentTime - from, bins = new Float32Array(512); n.start(0, from); Object.assign(now, { key, at: from, dur: buffer.duration, sound: buffer });
  const step = () => { if (node !== n) return; tap.getFloatTimeDomainData(bins); let s = 0; for (const x of bins) s += x * x; now.level = now.level * 0.7 + Math.min(1, Math.sqrt(s / 512) * 5) * 0.3; now.at = ctx.currentTime - start; tell(); requestAnimationFrame(step); };
  step();
}
export function usePlaying() { const [, set] = useState(0); useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []); return now; }

// Sound opened for drawing: { buffer, peaks, pitch }.
const opened = new Map(); let decoder;
export async function decodeSound(data) { decoder ||= new OfflineAudioContext(1, 1, 24000); return decoder.decodeAudioData(data); }
export async function openTake(key, load) {
  if (opened.has(key)) return opened.get(key);
  const got = await load(), buffer = got instanceof AudioBuffer ? got : await decodeSound(got), data = buffer.getChannelData(0), n = 160, size = data.length / n;
  const peaks = Array.from({ length: n }, (_, i) => { let m = 0; for (let j = Math.floor(i * size); j < (i + 1) * size; j += 2) m = Math.max(m, Math.abs(data[j] || 0)); return m; });
  const r = { buffer, peaks, pitch: pitchOf({ rate: buffer.sampleRate, data }) };
  opened.set(key, r); if (opened.size > 40) opened.delete(opened.keys().next().value);
  return r;
}
export const fetchAsset = (id) => () => fetch(assetUrl(id)).then((r) => { if (!r.ok) throw new Error('That take is gone.'); return r.arrayBuffer(); });

// A take with its pace and effects, worked out right here.
export const dressed = (id, fx, pace) => async () => {
  const { buffer } = await openTake(id, fetchAsset(id)), d = dress({ rate: buffer.sampleRate, data: buffer.getChannelData(0) }, { fx, pace }), out = new AudioBuffer({ length: Math.max(1, d.data.length), sampleRate: d.rate, numberOfChannels: 1 });
  out.copyToChannel(d.data, 0); return out;
};

// Any sound file or microphone recording as a clean mono WAV. Voicebox takes 2 to 30 seconds, silence cut off both ends.
export async function toWav(blob, name = 'Recording') {
  let b; try { b = await decodeSound(await blob.arrayBuffer()); } catch { throw new Error('This file has no sound that can be read.'); }
  const mix = new Float32Array(b.length); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) mix[i] += d[i] / b.numberOfChannels; }
  let top = 0; for (const x of mix) top = Math.max(top, Math.abs(x)); if (top < 0.01) throw new Error('This recording is silent.');
  let a = 0, z = mix.length - 1; while (Math.abs(mix[a]) < top * 0.03) a++; while (Math.abs(mix[z]) < top * 0.03) z--;
  const pad = b.sampleRate * 0.12, cut = mix.slice(Math.max(0, a - pad), Math.min(mix.length, z + pad)).slice(0, b.sampleRate * 29.5).map((x) => (x / top) * 0.9);
  if (cut.length < b.sampleRate * 2) throw new Error('Record at least 2 seconds.');
  return new File([writeWav({ rate: b.sampleRate, data: cut })], `${name}.wav`, { type: 'audio/wav' });
}
export async function record(onLevel) {
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); } catch { throw new Error('No microphone, or Windows is blocking it.'); }
  const ac = new AudioContext(), an = ac.createAnalyser(), bins = new Float32Array(512); an.fftSize = 512; ac.createMediaStreamSource(stream).connect(an);
  const rec = new MediaRecorder(stream), parts = []; rec.ondataavailable = (e) => parts.push(e.data); rec.start();
  const tick = setInterval(() => { an.getFloatTimeDomainData(bins); let s = 0; for (const x of bins) s += x * x; onLevel(Math.min(1, Math.sqrt(s / 512) * 6)); }, 60);
  return { stop: () => new Promise((ok) => { rec.onstop = () => { clearInterval(tick); stream.getTracks().forEach((t) => t.stop()); ac.close(); ok(new Blob(parts, { type: rec.mimeType })); }; rec.stop(); }) };
}
