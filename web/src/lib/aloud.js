// Read aloud, for the whole app: one voice at a time, the series' narrator. While Voicebox is not set up, or can't run
// here, the voice built into Windows reads instead, so there is always something to hear. No interface lives here.
import { useMemo, useSyncExternalStore } from 'react';
import { pieces } from '@shared/aloud.js';
import { plain } from '@shared/rich.js';
import { stretch } from '@shared/wave.js';
import { narratorVoice } from '@shared/voices.js';
import { api, ApiError } from './api.js';
import { useStudio } from './store.jsx';
import { loadNarrator } from './narrator.js';
import { decodeSound, now, playTake, stopTake } from './voiceplay.js';

const IDLE = { phase: 'idle', key: null, title: '', i: 0, n: 0, text: '', bar: false, error: '', slow: false, quick: false };
const pref = (k, d) => { try { return JSON.parse(localStorage.getItem(`ink.aloud.${k}`)) ?? d; } catch { return d; } };
let S = { ...IDLE, voice: 'narrator', setup: false, auto: pref('auto', true), exact: pref('exact', false), rate: pref('rate', 1) };
const subs = new Set(), set = (p) => { S = { ...S, ...p }; subs.forEach((f) => f()); };
const keepPref = (k, v) => { localStorage.setItem(`ink.aloud.${k}`, JSON.stringify(v)); set({ [k]: v }); };
export const RATES = [0.75, 1, 1.25, 1.5, 2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- The narrator's voice ----------
const made = new Map(); // what is asked for -> { sound: promise of an AudioBuffer, ac, held }
const keyOf = ({ sid, series }, text) => JSON.stringify([sid, narratorVoice(series), S.exact, text]);
function get(who, text, held) {
  const key = keyOf(who, text); let x = made.get(key);
  if (!x) {
    const ac = new AbortController();
    x = { ac, sound: fetch(`/api/series/${who.sid}/aloud`, { method: 'POST', signal: ac.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, exact: S.exact }) }).then(async (r) => {
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new ApiError(d.error || 'The narrator could not read that.', r.status, d); }
      const b = await decodeSound(await r.arrayBuffer()); x.done = true; return b;
    }) };
    x.sound.catch(() => { if (made.get(key) === x) made.delete(key); });
  } else made.delete(key);
  x.held ||= held; made.set(key, x);
  for (const [k, y] of made) { if (made.size <= 90) break; if (y.done) made.delete(k); }
  return x;
}
// Pieces nobody will hear any more, so the next ones don't wait behind them.
const dropUnheard = (keep) => { for (const [k, x] of made) if (!x.done && !x.held && !keep?.has(k)) { made.delete(k); x.ac.abort(); } };
function paced(b) {
  if (S.rate === 1) return b;
  const { rate, data } = stretch({ rate: b.sampleRate, data: b.getChannelData(0) }, S.rate), out = new AudioBuffer({ length: Math.max(1, data.length), numberOfChannels: 1, sampleRate: rate });
  out.copyToChannel(data, 0); return out;
}

// ---------- The voice built into the system ----------
// Only voices that speak on this PC: the online ones would send the story away.
let utter = null, beat = 0;
async function systemVoice(series) {
  const synth = window.speechSynthesis; if (!synth) return null;
  for (let i = 0; i < 10 && !synth.getVoices().length; i++) await sleep(100);
  const v = narratorVoice(series), male = v.traits.gender !== 'Female', own = synth.getVoices().filter((x) => x.localService);
  const score = (x) => (x.lang.toLowerCase().startsWith(v.lang) ? 4 : 0) + ((male ? /George|David|Mark|James|Guy|Ryan/ : /Hazel|Zira|Susan|Linda|Aria/).test(x.name) ? 2 : 0) + (x.default ? 1 : 0);
  return own.sort((a, b) => score(b) - score(a))[0] || null;
}
const speakSystem = (voice, text) => new Promise((ok) => {
  const u = (utter = new SpeechSynthesisUtterance(text)); u.voice = voice; u.lang = voice.lang; u.rate = S.rate;
  const end = (done) => { if (utter === u) utter = null; ok(done); };
  u.onboundary = () => { beat = performance.now(); }; u.onstart = u.onboundary; u.onend = () => end(true); u.onerror = () => end(false);
  speechSynthesis.speak(u);
});
// How loud the voice is right now, 0 to 1. Read it from an animation frame.
export const level = () => {
  if (S.phase !== 'playing') return 0;
  if (!utter) return now.key === 'aloud' ? now.level : 0;
  const t = performance.now(); return Math.max(0.15, 0.75 * Math.exp((beat - t) / 260)) * (0.8 + 0.2 * Math.sin(t / 45));
};

// ---------- Reading ----------
let run = 0, jump = null, held = null, at = 0, ctl = null; // jump: piece to go to; held: a promise while paused
const hush = () => { if (now.key === 'aloud') stopTake(); if (utter) { utter = null; speechSynthesis.cancel(); } };
export function stop() { run++; hush(); held?.go(); held = null; jump = null; ctl?.onPiece?.(null); ctl = null; dropUnheard(); if (S.phase !== 'idle' || S.bar || S.error) set(IDLE); }
export function pause() {
  if (S.phase !== 'playing' && S.phase !== 'loading') return;
  let go; const p = new Promise((r) => { go = r; }); held = { p, go }; at = now.key === 'aloud' ? now.at : 0; set({ phase: 'paused' }); hush();
}
export function resume() { const h = held; if (!h) return; held = null; set({ phase: 'loading' }); h.go(); }
export function skip(by) {
  if (!ctl) return; const l = ctl.list, b = l[S.i].block;
  // Back goes to the start of the paragraph first, like a music player does with a song.
  let i = S.i; if (by > 0) { while (i < l.length && l[i].block === b) i++; } else { const head = l.findIndex((p) => p.block === b); i = S.i > head ? head : Math.max(0, l.findIndex((p) => p.block === l[Math.max(0, head - 1)].block)); }
  if (i >= l.length) return stop();
  jump = i; at = 0; hush(); if (held) resume();
}

// text: words, or [{ text, pause }] per paragraph. onPiece(piece | null) follows along on the page.
async function speak(who, text, { key = 'text', title = '', bar = true, onPiece } = {}) {
  stop(); const me = ++run, gone = () => me !== run;
  const list = pieces(Array.isArray(text) ? text : plain(text).split(/\n+/).map((t) => ({ text: t })));
  if (!list.length) return 'done';
  ctl = { list, onPiece }; set({ ...IDLE, phase: 'loading', key, title, bar, n: list.length, text: list[0].say });
  try {
    const st = await loadNarrator(); if (gone()) return 'stopped';
    const system = !st?.ready; let voice = null;
    if (system) { voice = await systemVoice(who.series); if (gone()) return 'stopped'; }
    set({ setup: system, voice: system ? 'system' : 'narrator' });
    if (!system) localStorage.setItem('ink.aloud.used', 'true');
    if (system && !voice) throw new Error('Set up the narrator to hear this.');
    if (!system) api.get(`/series/${who.sid}/aloud${S.exact ? '?exact=1' : ''}`).then((v) => !gone() && set({ quick: v.quick, slow: v.slow })).catch(() => {});
    for (let i = 0; i < list.length;) {
      const p = list[i]; set({ i, text: p.say }); jump = null;
      let heard;
      if (held) { await held.p; if (gone()) return 'stopped'; if (jump != null) { i = jump; continue; } }
      if (system) { onPiece?.(p); set({ phase: 'playing' }); heard = await speakSystem(voice, p.say); }
      else {
        const ahead = list.slice(i, i + 3).map((x) => x.say); dropUnheard(new Set(ahead.map((x) => keyOf(who, x))));
        const [mine] = ahead.map((x) => get(who, x)); if (!mine.done) set({ phase: held ? 'paused' : 'loading' });
        const sound = await Promise.race([mine.sound, (async () => { while (!gone() && jump == null) await sleep(60); })()]);
        if (gone()) return 'stopped'; if (jump != null) { i = jump; continue; }
        if (held) { await held.p; if (gone()) return 'stopped'; if (jump != null) { i = jump; continue; } }
        onPiece?.(p); set({ phase: 'playing' }); const from = at; at = 0;
        heard = await new Promise((ok) => { playTake('aloud', paced(sound), from, ok).then(() => { if (gone() || held) hush(); }, () => ok(false)); });
      }
      if (gone()) return 'stopped';
      if (jump != null) { i = jump; continue; }
      if (held) continue; // paused in the middle: the same piece goes on afterwards
      // Another sound was started somewhere in the app, so the reading makes way for it.
      if (!heard) { stop(); return 'stopped'; }
      if (++i < list.length) await sleep((p.pause * 1000) / S.rate);
      if (gone()) return 'stopped';
    }
    stop(); return 'done';
  } catch (e) {
    if (gone()) return 'stopped';
    run++; ctl?.onPiece?.(null); ctl = null; held = null; dropUnheard(); hush();
    set({ ...IDLE, key, title, bar, error: e.message }); return 'error';
  }
}

let warmed = 0;
async function prepare(who, text) {
  const st = await loadNarrator(); if (!st?.ready) return;
  for (const p of pieces(Array.isArray(text) ? text : plain(text).split(/\n+/).map((t) => ({ text: t })))) get(who, p.say, true);
}
// Starting the engine takes a while, so it can be asked to get ready before anyone presses play.
const warm = (who) => { if (S.phase !== 'idle' || Date.now() - warmed < 8 * 60e3) return; warmed = Date.now(); prepare(who, 'Ready.').catch(() => {}); };

// Someone who has listened before finds the engine running when they open the first page to read in a session. It
// needs about half a minute to start, and stops by itself when nobody uses it.
let early = false;
const expect = (who) => { if (early || !pref('used', false)) return; early = true; warm(who); };

export function useAloud() {
  const { sid, series } = useStudio(), s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => S);
  const calls = useMemo(() => { const who = { sid, series }; return {
    speak: (text, o) => (series ? speak(who, text, o) : Promise.resolve('error')), prepare: (text) => (series ? prepare(who, text).catch(() => {}) : Promise.resolve()), warm: () => series && warm(who), expect: () => series && expect(who),
    stop, pause, resume, skip, setAuto: (v) => keepPref('auto', !!v), setExact: (v) => keepPref('exact', !!v), setRate: (v) => keepPref('rate', v),
  }; }, [sid, series]);
  return { ...s, ...calls };
}
