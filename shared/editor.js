// Pure video-editor logic shared by the editor UI, the renderer and the director agent:
// output presets, captions (on-screen transcript), titles, transitions and cut operations.
import { signatureHex } from './palette.js';
import { timeline, lineLength, fitDurations, MIN_SHOT } from './director.js';
import { splitTurns } from './grammar.js';
import { speakerName } from './filler.js';
import { unapproves } from './board.js';

const uid = () => Math.random().toString(36).slice(2, 12);

// ---------- Output presets ----------
// safe: fractions of the frame covered by platform UI (top, bottom, side), used for guides and caption placement.
const V = { top: 0.12, bottom: 0.22, side: 0.06 };
export const PRESETS = [
  { id: 'yt-1080', group: 'YouTube', label: '1080p', w: 1920, h: 1080 },
  { id: 'yt-1440', group: 'YouTube', label: '1440p', w: 2560, h: 1440 },
  { id: 'yt-2160', group: 'YouTube', label: '4K', w: 3840, h: 2160 },
  { id: 'yt-720', group: 'YouTube', label: '720p', w: 1280, h: 720 },
  { id: 'yt-shorts', group: 'YouTube', label: 'Shorts', w: 1080, h: 1920, safe: V },
  { id: 'tiktok', group: 'TikTok', label: 'Video', w: 1080, h: 1920, safe: { top: 0.1, bottom: 0.25, side: 0.1 } },
  { id: 'ig-reels', group: 'Instagram', label: 'Reels', w: 1080, h: 1920, safe: V },
  { id: 'ig-story', group: 'Instagram', label: 'Story', w: 1080, h: 1920, safe: { top: 0.14, bottom: 0.18, side: 0.05 } },
  { id: 'ig-portrait', group: 'Instagram', label: 'Feed 4:5', w: 1080, h: 1350 },
  { id: 'ig-square', group: 'Instagram', label: 'Square', w: 1080, h: 1080 },
  { id: 'x-video', group: 'X', label: 'Landscape', w: 1280, h: 720 },
  { id: 'scope', group: 'Cinema', label: '2.39:1', w: 1920, h: 804 },
];
export const presetOf = (id) => PRESETS.find((p) => p.id === id) || PRESETS[0];
export const ratioOf = (p) => { const g = (a, b) => (b ? g(b, a % b) : a); const d = g(p.w, p.h); const r = `${p.w / d}:${p.h / d}`; return Math.abs(p.w / p.h - 2.39) < 0.01 ? '2.39:1' : r; };
export const vertical = (p) => p.h > p.w;
export const bitrateOf = (p, fps = 30) => Math.round(Math.min(60e6, Math.max(4e6, p.w * p.h * fps * 0.2)));
export const FPS = [24, 30, 60];

// ---------- Defaults ----------
export const CAPTION_DEFAULTS = { on: true, mode: 'smart', prefix: 'name', style: 'outline', font: 'sans', size: 1, position: 'auto', upper: false, words: 0, color: '#ffffff', colors: {} };
export const CAPTION_MODES = [['smart', 'Smart'], ['manual', 'Manual'], ['mono', 'Single']];
export const CAPTION_PREFIX = [['none', 'None'], ['name', 'Name:'], ['caps', 'NAME:'], ['bracket', '[Name]']];
export const CAPTION_STYLES = [['outline', 'Outline'], ['box', 'Box'], ['shadow', 'Shadow'], ['pop', 'Word pop']];
export const CAPTION_FONTS = { sans: "'Inter Variable', 'Segoe UI', sans-serif", serif: "'Fraunces Variable', Georgia, serif", heavy: "'Arial Black', Impact, 'Inter Variable', sans-serif", mono: "'Cascadia Code', Consolas, monospace" };
export const CAPTION_POS = [['auto', 'Auto'], ['bottom', 'Bottom'], ['middle', 'Middle'], ['top', 'Top']];
export const TRANSITIONS = [['cut', 'Cut'], ['dissolve', 'Dissolve'], ['fade', 'Fade in'], ['dip', 'Dip to black'], ['flash', 'Flash'], ['wipe', 'Wipe']];
export const TITLE_STYLES = [['title', 'Title'], ['lower', 'Lower third'], ['card', 'Title card'], ['caption', 'Caption']];
export const MIX_TRACKS = [['clips', 'Clip audio'], ['dialogue', 'Dialogue'], ['music', 'Music'], ['ambience', 'Ambience'], ['sfx', 'SFX']];

export const captionsOf = (d) => ({ ...CAPTION_DEFAULTS, ...(d?.captions || {}), colors: { ...(d?.captions?.colors || {}) } });
export const outputOf = (d) => ({ preset: 'yt-1080', fps: 30, guides: true, ...(d?.output || {}) });
export const mixOf = (d) => Object.fromEntries(MIX_TRACKS.map(([k]) => [k, { vol: k === 'music' ? 0.7 : 1, mute: false, ...(d?.mix?.[k] || {}) }]));

// ---------- Colors ----------
const hex = (h) => { const m = String(h || '').replace('#', ''); const s = m.length === 3 ? m.split('').map((c) => c + c).join('') : m.slice(0, 6); const n = parseInt(s, 16); return Number.isNaN(n) || s.length !== 6 ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (c) => '#' + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
// Lift a color until it reads on dark footage with an outline (WCAG-ish luminance floor).
export function legible(h, floor = 0.42) {
  let c = hex(h); if (!c) return null;
  for (let i = 0; i < 12 && lum(c) < floor; i++) c = c.map((x) => x + (255 - x) * 0.18);
  return toHex(c);
}
function hashHue(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h) % 360; }
const hsl = (h, s, l) => { s /= 100; l /= 100; const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return toHex([0, 8, 4].map((n) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))))); };
// Smart color: the character's signature color made legible, else a stable hue from their id.
export function smartColor(ch) {
  const sig = signatureHex(ch?.data);
  return (sig && legible(sig)) || (ch ? hsl(hashHue(ch.id), 75, 74) : '#ffffff');
}
export function speakerColor(cfg, speakerId, ents, override) {
  if (override) return override;
  if (cfg.mode === 'mono' || !speakerId) return cfg.color || '#ffffff';
  if (cfg.mode === 'manual') return cfg.colors[speakerId] || cfg.color || '#ffffff';
  return cfg.colors[speakerId] || smartColor(ents?.[speakerId]);
}

// ---------- Captions ----------
export function prefixFor(cfg, name) {
  if (!name || cfg.prefix === 'none') return '';
  return cfg.prefix === 'caps' ? `${name.toUpperCase()}: ` : cfg.prefix === 'bracket' ? `[${name}] ` : `${name}: `;
}
// Caption cues for the whole cut: one per line, or chunks of N words for social styles.
export function captionCues(tl, cfg, ents) {
  const out = [];
  for (const l of tl.lines) {
    const d = l.d; if (!d.text || d.kind === 'sfx' || d.hide) continue;
    const name = speakerName(ents, d.speaker);
    const color = speakerColor(cfg, d.speaker, ents, d.color);
    const text = cfg.upper ? d.text.toUpperCase() : d.text;
    const italic = d.kind === 'thought' || d.kind === 'caption';
    const words = text.split(/\s+/).filter(Boolean);
    const n = cfg.words > 0 ? cfg.words : words.length || 1;
    const per = l.dur / Math.max(1, words.length);
    for (let i = 0; i < words.length; i += n) {
      const chunk = words.slice(i, i + n);
      out.push({ start: l.start + i * per, end: Math.min(l.start + (i + chunk.length) * per, l.start + l.dur), words: chunk, prefix: i === 0 || cfg.words > 0 ? prefixFor(cfg, name) : '', color, italic, speaker: d.speaker, path: l.path, line: l.line });
    }
  }
  return out;
}
export const captionAt = (cues, t) => cues.filter((c) => t >= c.start && t < c.end);

const ts = (s, sep) => { const ms = Math.max(0, Math.round(s * 1000)); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, x = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}${sep}${String(ms % 1000).padStart(3, '0')}`; };
export const toSrt = (cues) => cues.map((c, i) => `${i + 1}\n${ts(c.start, ',')} --> ${ts(c.end, ',')}\n${c.prefix}${c.words.join(' ')}\n`).join('\n');
export const toVtt = (cues) => 'WEBVTT\n\n' + cues.map((c) => `${ts(c.start, '.')} --> ${ts(c.end, '.')}\n${c.prefix ? `<v ${c.prefix.replace(/[:[\]]/g, '').trim()}>` : ''}${c.words.join(' ')}\n`).join('\n');

// ---------- Full cut: timeline + titles + transitions ----------
export function cut(e) {
  const tl = timeline(e);
  const startOf = Object.fromEntries(tl.shots.map((s) => [s.id, s.start]));
  const titles = (e.data.titles || []).map((x) => ({ ...x, start: Math.max(0, (startOf[x.at] ?? 0) + (+x.offset || 0)), dur: Math.max(0.5, +x.duration || 3) }));
  const scenes = [];
  tl.shots.forEach((s) => { const last = scenes.at(-1); if (last && last.index === s.scene) last.end = s.start + s.dur; else scenes.push({ index: s.scene, start: s.start, end: s.start + s.dur, scene: e.data.scenes[s.scene] }); });
  return { ...tl, titles, scenes };
}
export const shotAt = (tl, t) => tl.shots.find((s) => t >= s.start && t < s.start + s.dur) || (t >= tl.total ? tl.shots.at(-1) : tl.shots[0]);
// Re-anchor an absolute time to the shot it falls in (for cues and titles that move with edits).
export function anchor(tl, t) {
  const s = shotAt(tl, Math.max(0, t));
  return s ? { at: s.id, offset: Math.round((t - s.start) * 100) / 100 } : { at: undefined, offset: Math.max(0, t) };
}

// ---------- Cut operations (used by the editor and the director agent) ----------
// Shots are addressed by id. Every op returns new data; unknown targets are ignored.
function locate(scenes, id) {
  for (let si = 0; si < scenes.length; si++) { const fi = (scenes[si].shots || []).findIndex((f) => f.id === id); if (fi >= 0) return [si, fi]; }
  return null;
}
const mapShot = (scenes, id, fn) => scenes.map((s) => ({ ...s, shots: (s.shots || []).map((f) => (f.id === id ? fn(f) : f)) }));
const blank = (x = {}) => ({ id: uid(), duration: 3, cast: [], dialogue: [], ...x, });

// A shot that ran on from one that is no longer before it starts with a cut again.
const unlink = (shots, i) => { if (shots[i]?.link) shots[i] = { ...shots[i], link: undefined }; };

export function applyOp(data, op) {
  const d = { ...data, scenes: (data.scenes || []).map((s) => ({ ...s, shots: [...(s.shots || [])] })) };
  const list = (k) => [...(d[k] || [])];
  const r2 = (x) => Math.round(x * 100) / 100;
  switch (op.op) {
    case 'set_shot': d.scenes = mapShot(d.scenes, op.shot, (f) => ({ ...f, ...op.set, ...(unapproves(f, op.set || {}) ? { final: undefined } : {}) })); break;
    case 'add_shot': {
      const at = op.after && locate(d.scenes, op.after);
      const shot = blank({ ...(op.set || op.shot || {}), id: uid(), dialogue: ((op.set || op.shot || {}).dialogue || []).map((l) => ({ id: uid(), ...l })) });
      if (at) d.scenes[at[0]].shots.splice(at[1] + 1, 0, shot);
      else {
        const si = Number.isInteger(op.scene) && d.scenes[op.scene] ? op.scene : d.scenes.length - 1;
        if (si < 0) d.scenes.push({ id: uid(), summary: '', shots: [shot] });
        else if (op.first) d.scenes[si].shots.unshift(shot); else d.scenes[si].shots.push(shot);
      }
      d._last = shot.id; break;
    }
    case 'duplicate_shot': {
      const at = locate(d.scenes, op.shot); if (!at) break;
      const src = d.scenes[at[0]].shots[at[1]];
      const copy = { ...structuredClone(src), id: uid(), link: undefined, final: undefined, dialogue: (src.dialogue || []).map((l) => ({ ...l, id: uid() })) };
      d.scenes[at[0]].shots.splice(at[1] + 1, 0, copy); d._last = copy.id; break;
    }
    case 'delete_shot': {
      const at = locate(d.scenes, op.shot); if (!at) break;
      d.scenes[at[0]].shots.splice(at[1], 1); unlink(d.scenes[at[0]].shots, at[1]);
      if (!d.scenes[at[0]].shots.length) d.scenes.splice(at[0], 1);
      break;
    }
    case 'move_shot': {
      const at = locate(d.scenes, op.shot); if (!at || op.after === op.shot) break;
      const [moved] = d.scenes[at[0]].shots.splice(at[1], 1), f = moved.link ? { ...moved, link: undefined } : moved; unlink(d.scenes[at[0]].shots, at[1]);
      const to = op.after && locate(d.scenes, op.after);
      if (to) d.scenes[to[0]].shots.splice(to[1] + 1, 0, f);
      else if (op.before && locate(d.scenes, op.before)) { const b = locate(d.scenes, op.before); d.scenes[b[0]].shots.splice(b[1], 0, f); }
      else d.scenes[Number.isInteger(op.scene) && d.scenes[op.scene] ? op.scene : 0].shots.unshift(f);
      d.scenes = d.scenes.filter((s) => s.shots.length);
      break;
    }
    case 'split_shot': {
      const at = locate(d.scenes, op.shot); if (!at) break;
      const f = d.scenes[at[0]].shots[at[1]], dur = +f.duration || 3, cutAt = r2(Math.max(MIN_SHOT, Math.min(dur - MIN_SHOT, +op.at || dur / 2)));
      if (dur < MIN_SHOT * 2) break;
      // Dialogue goes with the half where it starts and keeps its place in time.
      let t = 0.25; const a = [], b = [];
      for (const l of f.dialogue || []) { const at = l.at != null ? +l.at || 0 : t; if (at < cutAt) a.push(l); else b.push({ ...l, at: r2(at - cutAt) }); if (l.text) t = at + lineLength(l) + 0.2; }
      const second = { ...f, id: uid(), duration: r2(dur - cutAt), dialogue: b, transition: undefined, link: undefined, seek: r2((+f.seek || 0) + cutAt) };
      const follow = (x) => (x.at === f.id && (+x.offset || 0) >= cutAt ? { ...x, at: second.id, offset: r2(+x.offset - cutAt) } : x);
      if (d.cues) d.cues = d.cues.map(follow);
      if (d.titles) d.titles = d.titles.map(follow);
      d.scenes[at[0]].shots.splice(at[1], 1, { ...f, duration: cutAt, dialogue: a }, second);
      d._last = second.id; break;
    }
    // A shot where several people talk becomes one shot per turn.
    case 'split_turns': { const at = locate(d.scenes, op.shot); if (at) d.scenes[at[0]].shots.splice(at[1], 1, ...splitTurns(d.scenes[at[0]].shots[at[1]], (id) => op.names?.[id])); break; }
    case 'set_line': if (op.id) { d.scenes = d.scenes.map((s) => ({ ...s, shots: s.shots.map((f) => ((f.dialogue || []).some((l) => l.id === op.id) ? { ...f, dialogue: f.dialogue.map((l) => (l.id === op.id ? { ...l, ...op.set } : l)) } : f)) })); break; }
      d.scenes = mapShot(d.scenes, op.shot, (f) => ({ ...f, dialogue: (f.dialogue || []).map((l, i) => (i === op.line ? { ...l, ...op.set } : l)) })); break;
    case 'add_line': d.scenes = mapShot(d.scenes, op.shot, (f) => { const ls = [...(f.dialogue || [])], l = { id: uid(), kind: 'speech', speaker: '', text: '', ...(op.set || op.line_data || {}) }; ls.splice(Number.isInteger(op.line) ? op.line : ls.length, 0, l); return { ...f, dialogue: ls }; }); break;
    case 'delete_line': d.scenes = mapShot(d.scenes, op.shot, (f) => ({ ...f, dialogue: (f.dialogue || []).filter((_, i) => i !== op.line) })); break;
    case 'move_line': {
      const from = locate(d.scenes, op.shot), to = locate(d.scenes, op.to || op.shot); if (!from || !to) break;
      const l = d.scenes[from[0]].shots[from[1]].dialogue?.[op.line]; if (!l) break;
      const moved = { ...l, at: op.at == null ? undefined : r2(Math.max(0, +op.at || 0)) };
      if (op.to && op.to !== op.shot) {
        d.scenes = mapShot(d.scenes, op.shot, (f) => ({ ...f, dialogue: f.dialogue.filter((_, i) => i !== op.line) }));
        d.scenes = mapShot(d.scenes, op.to, (f) => ({ ...f, dialogue: [...(f.dialogue || []), moved] }));
      } else d.scenes = mapShot(d.scenes, op.shot, (f) => ({ ...f, dialogue: f.dialogue.map((x, i) => (i === op.line ? moved : x)) }));
      break;
    }
    // Real length of recorded lines: { audioId: seconds }.
    case 'time_lines': d.scenes = d.scenes.map((s) => ({ ...s, shots: s.shots.map((f) => ((f.dialogue || []).some((l) => op.lengths[l.audio] && l.timed !== l.audio) ? { ...f, dialogue: f.dialogue.map((l) => (op.lengths[l.audio] ? { ...l, seconds: op.lengths[l.audio], timed: l.audio } : l)) } : f)) })); break;
    // Lengthen shots (one, or all) until their dialogue fits.
    case 'fit_lines': d.scenes = d.scenes.map((s) => ({ ...s, shots: s.shots.map((f) => (!op.shot || f.id === op.shot ? fitDurations([{ shots: [f] }])[0].shots[0] : f)) })); break;
    case 'set_scene': if (d.scenes[op.scene]) d.scenes[op.scene] = { ...d.scenes[op.scene], ...op.set }; break;
    case 'add_scene': { const s = { id: uid(), summary: '', ...(op.set || {}), shots: [blank()] }; d.scenes.splice(Number.isInteger(op.at) ? op.at : d.scenes.length, 0, s); d._last = s.shots[0].id; break; }
    case 'delete_scene': d.scenes.splice(op.scene, 1); break;
    case 'move_scene': { const to = Math.max(0, Math.min(d.scenes.length - 1, +op.to)); if (!d.scenes[op.scene] || !Number.isInteger(to)) break; const [s] = d.scenes.splice(op.scene, 1); d.scenes.splice(to, 0, s); break; }
    case 'add_cue': { const c = { id: uid(), kind: 'sfx', offset: 0, duration: 2, volume: 0.9, label: '', prompt: '', ...op.set }; d.cues = [...list('cues'), c]; d._last = c.id; break; }
    case 'set_cue': d.cues = list('cues').map((c) => (c.id === op.id ? { ...c, ...op.set } : c)); break;
    case 'split_cue': {
      const c = list('cues').find((x) => x.id === op.id), at = r2(+op.at || 0); if (!c) break;
      const dur = +c.duration || (c.kind === 'music' ? 30 : 2); if (at < MIN_SHOT || at > dur - MIN_SHOT) break;
      const second = { ...c, id: uid(), offset: r2((+c.offset || 0) + at), duration: r2(dur - at), seek: r2((+c.seek || 0) + at), joined: true };
      d.cues = list('cues').flatMap((x) => (x.id === c.id ? [{ ...x, duration: at, tail: true }, second] : [x])); d._last = second.id; break;
    }
    case 'delete_cue': d.cues = list('cues').filter((c) => c.id !== op.id); break;
    case 'add_title': { const x = { id: uid(), style: 'title', text: '', offset: 0, duration: 3, ...op.set }; d.titles = [...list('titles'), x]; d._last = x.id; break; }
    case 'set_title': d.titles = list('titles').map((x) => (x.id === op.id ? { ...x, ...op.set } : x)); break;
    case 'delete_title': d.titles = list('titles').filter((x) => x.id !== op.id); break;
    case 'set_captions': d.captions = { ...(d.captions || {}), ...op.set, colors: { ...(d.captions?.colors || {}), ...(op.set?.colors || {}) } }; break;
    case 'set_output': d.output = { ...(d.output || {}), ...op.set }; break;
    case 'set_mix': d.mix = Object.fromEntries(MIX_TRACKS.map(([k]) => [k, { ...(d.mix?.[k] || {}), ...(op.set?.[k] || {}) }])); break;
    default: break;
  }
  return d;
}
// Cues and titles whose shot is gone stay where they were in time instead of jumping to the start.
export function keepAnchors(before, after) {
  const ids = (x) => new Set((x.scenes || []).flatMap((s) => (s.shots || []).map((f) => f.id)));
  const was = ids(before), now = ids(after);
  const lost = (x) => x.at != null && was.has(x.at) && !now.has(x.at);
  if (!(after.cues || []).some(lost) && !(after.titles || []).some(lost)) return after;
  const old = cut({ data: before }), tl = timeline({ data: after });
  const fix = (list, from) => (list || []).map((x) => { const o = lost(x) && from.find((y) => y.id === x.id); return o ? { ...x, ...anchor(tl, o.start) } : x; });
  return { ...after, cues: fix(after.cues, old.cues), titles: fix(after.titles, old.titles) };
}
export function applyOps(data, ops) {
  let d = data, last;
  for (const op of ops || []) { const prev = d; d = applyOp(d, op); if (/^(delete|move)_s/.test(op.op)) { const l = d._last; d = keepAnchors(prev, d); if (l) d._last = l; } if (d._last) { last = d._last; delete d._last; } }
  return last ? Object.defineProperty(d, '_last', { value: last, enumerable: false }) : d;
}

// ---------- Merging work that lands while the cut is being edited ----------
// Media the AI attached between two versions (base -> theirs), laid over mine by shot, line and cue id.
const MEDIA = ['image', 'video', 'takes', 'audio', 'seconds', 'timed', 'spoken', 'drawn', 'filmed', 'by', 'plate', 'check', 'reels', 'loose'];
const kids = (d) => [...(d?.scenes || []).flatMap((s) => s.shots || []), ...(d?.pages || []).flatMap((p) => p.panels || [])];
const parts = (d) => [...(d?.scenes || []), ...kids(d), ...kids(d).flatMap((f) => f.dialogue || []), ...(d?.cues || [])].filter((x) => x?.id);
export function carryMedia(base, theirs, mine) {
  const old = new Map(parts(base).map((x) => [x.id, x])), patch = new Map();
  for (const x of parts(theirs)) {
    const o = old.get(x.id); if (!o) continue;
    const p = {}; for (const k of MEDIA) if (JSON.stringify(x[k]) !== JSON.stringify(o[k])) p[k] = x[k];
    // A clip shared by several shots says which stretch of it this one plays.
    if (p.video) { if (x.seek !== o.seek) p.seek = x.seek; if (x.loose === x.video && x.duration !== o.duration) p.duration = x.duration; }
    if (Object.keys(p).length) patch.set(x.id, p);
  }
  // The models an episode is made with travel with its art.
  if (theirs?.engine && theirs.engine !== mine.engine) mine = { ...mine, engine: theirs.engine };
  if (!patch.size) return mine;
  const on = (x) => (patch.has(x?.id) ? { ...x, ...patch.get(x.id) } : x);
  const frame = (f) => { const n = on(f); return n.dialogue?.some((l) => patch.has(l.id)) ? { ...n, dialogue: n.dialogue.map(on) } : n; };
  return { ...mine, ...(mine.scenes && { scenes: mine.scenes.map((s) => ({ ...on(s), shots: (s.shots || []).map(frame) })) }), ...(mine.pages && { pages: mine.pages.map((p) => ({ ...p, panels: (p.panels || []).map(frame) })) }), ...(mine.cues && { cues: mine.cues.map(on) }) };
}
// True when two versions differ only by attached media.
export function onlyMedia(a, b) {
  const s = (d) => JSON.stringify(d, (k, v) => (MEDIA.includes(k) || k === 'seek' || k === 'engine' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v));
  return s(a) === s(b);
}

// ---------- Compact cut listing for prompts ----------
const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
export function cutDigest(e, ents, limit = 9000) {
  const c = cut(e), name = (id) => ents?.[id]?.name || id || '?';
  const out = [];
  let lastScene = -1;
  for (const s of c.shots) {
    if (s.scene !== lastScene) { const sc = e.data.scenes[s.scene]; out.push(`SCENE ${s.scene} — ${sc.summary || ''} @${name(sc.location)} ${sc.time || ''} ${sc.light || ''}`); lastScene = s.scene; }
    const f = s.f;
    out.push(`  shot ${f.id} ${fmt(s.start)}+${s.dur}s [${[f.shot, f.angle, f.lens && `${f.lens}mm`, f.move, f.speed, ...(f.fx || []), f.link && 'runs on from the shot before', f.transition && f.transition !== 'cut' ? `in:${f.transition}` : ''].filter(Boolean).join(', ')}]${f.image ? ' art' : ''}${f.video ? ' clip' : ''}${f.final ? ' APPROVED' : ''} ${f.action || ''}`);
    (f.dialogue || []).forEach((l, i) => out.push(`    line ${i} ${speakerName(ents, l.speaker) || name(l.speaker)}${l.direction ? ` (${l.direction})` : ''}: ${l.text}${l.audio ? ' [voiced]' : ''}`));
  }
  for (const x of c.cues) out.push(`cue ${x.id} ${x.kind} ${fmt(x.start)}+${x.dur}s "${x.label || x.prompt}"${x.audio ? ' [audio]' : ''}`);
  for (const x of c.titles) out.push(`title ${x.id} ${x.style} ${fmt(x.start)}+${x.dur}s "${x.text}"`);
  out.push(`total ${fmt(c.total)}; captions ${JSON.stringify(captionsOf(e.data))}; output ${JSON.stringify(outputOf(e.data))}; mix ${JSON.stringify(mixOf(e.data))}`);
  const s = out.join('\n');
  return s.length > limit ? s.slice(0, limit) + '\n…' : s;
}
