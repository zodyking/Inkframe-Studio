// Pure production logic shared by the server director and the UI:
// stage state, job planning per delivery format, and timeline placement.
import { STAGES, formatOf, PAGE_LAYOUTS } from './schema.js';
import { plain, plainLine } from './rich.js';
import { setsToDraw } from './continuity.js';
import { isExtra, extraLabel } from './filler.js';

export const mediumOf = (e) => (e.type === 'chapter' ? 'manga' : 'anime');

// Stable short hash of anything JSON-able (ignores generated media so art doesn't re-open a stage).
const MEDIA_KEYS = new Set(['image', 'video', 'audio', 'takes', 'prompt', 'asset', 'key', 'seconds', 'timed', 'spoken', 'plate', 'drawn', 'filmed', 'by', 'check', 'reels', 'final', 'fine']);
export function sig(v) {
  const s = JSON.stringify(v ?? null, (k, x) => (MEDIA_KEYS.has(k) ? undefined : x));
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export const boardOf = (e) => (mediumOf(e) === 'manga' ? e.data.pages || [] : e.data.scenes || []);
const content = (e, stage) => (stage === 'script' ? e.data.script?.scenes || [] : stage === 'board' ? boardOf(e) : null);
const hasContent = (e, stage) => (content(e, stage) || []).length > 0;

// The summary a script was written from. A change to it marks the script out of date.
export const planSig = (e) => sig([e.data.synopsis || '', e.data.moments || [], e.data.hook || '']);
export const writtenFrom = (e) => {
  const { from, ...script } = e.data.stages?.script || {};
  return { ...(e.data.stages || {}), script: e.data.synopsis?.trim() ? { ...script, from: planSig(e) } : script };
};

// For each stage: { status: 'todo'|'draft'|'approved'|'edited'|'stale'|'locked', open: bool }
export function stageState(e) {
  const st = e.data.stages || {};
  const out = {};
  let prevOk = true, prevChangedSince = false;
  for (const { id } of STAGES) {
    const a = st[id];
    let status;
    if (id === 'production' || id === 'delivery') {
      const jobs = id === 'production' ? planJobs(e) : null;
      status = id === 'production' ? (jobs.length && jobs.every((j) => j.done) ? 'approved' : jobs.some((j) => j.done) ? 'draft' : 'todo') : 'todo';
    } else if (!hasContent(e, id)) status = 'todo';
    else if (!a?.approved) status = 'draft';
    else if (a.sig !== sig(content(e, id))) status = 'edited';
    else status = 'approved';
    // Built from an older version of the previous stage?
    if (id === 'board' && hasContent(e, 'board') && st.board?.from && st.board.from !== sig(content(e, 'script'))) prevChangedSince = true;
    else prevChangedSince = false;
    if (prevChangedSince && status !== 'todo') status = 'stale';
    // Script written from an older summary? It stays usable, so later stages keep their place.
    const signed = status === 'approved';
    if (id === 'script' && status !== 'todo' && a?.from && a.from !== planSig(e)) status = 'stale';
    const open = prevOk || hasContent(e, id);
    out[id] = { status: open ? status : 'locked', open };
    prevOk = signed || (id === 'board' && status === 'stale') || (id === 'production' && open);
  }
  return out;
}
export const approve = (e, stage) => ({ ...(e.data.stages || {}), [stage]: { ...(e.data.stages?.[stage] || {}), approved: Date.now(), sig: sig(content(e, stage)) } });
// Record which script a storyboard was built from.
export const builtFrom = (e) => ({ ...(e.data.stages || {}), board: { ...(e.data.stages?.board || {}), from: sig(content(e, 'script')) } });

// ---------- Frames ----------
// Every panel/shot with its address: manga "p<page>.f<panel>", anime "s<scene>.f<shot>".
export function frames(e) {
  const out = [];
  if (mediumOf(e) === 'manga') (e.data.pages || []).forEach((p, i) => (p.panels || []).forEach((f, j) => out.push({ path: `p${i}.f${j}`, f, group: i, index: j })));
  else (e.data.scenes || []).forEach((s, i) => (s.shots || []).forEach((f, j) => out.push({ path: `s${i}.f${j}`, f, group: i, index: j, scene: s })));
  return out;
}

// ---------- Who speaks where ----------
// Characters speak inside the clip of their shot. The narrator reads everything else: lines without a speaker, and
// lines no clip can carry. f.spoken is the clip that carries the shot's lines, so a silent or imported clip is read over.
export function clipLines(e, f, { retake } = {}) {
  const p = e.data.plan || {};
  if (mediumOf(e) !== 'anime') return [];
  if (!spokenIn(f) || retake) {
    if (formatOf('anime', e.data.format).picture === 'image' || p.sound === false || p.speech === false) return [];
    if (f.video && !retake) return [];
  }
  return (f.dialogue || []).filter((d) => d.text?.trim() && d.speaker && !d.audio && !['caption', 'sfx'].includes(d.kind));
}
// Whether the shot's clip carries its characters' voices.
export const spokenIn = (f) => !!f?.video && f.spoken === f.video;
// Seconds a clip needs to get through its lines.
export const speechSeconds = (lines) => (lines.length ? lines.reduce((a, d) => a + lineSeconds(d) + 0.2, 0.3) : 0);

// Whether the shot is made into a clip, so its picture is an opening frame and not a held drawing.
export function animated(e, f) {
  if (mediumOf(e) !== 'anime') return false;
  const picture = formatOf('anime', e.data.format).picture;
  return picture === 'video' || (picture === 'key' && (!!f.key || clipLines(e, f, { retake: true }).length > 0));
}

// ---------- Job planning ----------
// job: { id, kind: image|video|voice|music|sfx, path?, line?, cue?, label, done, after? }
export function planJobs(e) {
  const medium = mediumOf(e), fmt = formatOf(medium, e.data.format);
  const jobs = [];
  // The empty set of each place comes first: the scene's shots are drawn against it.
  const undrawn = new Set(setsToDraw(e).map((x) => x.scene));
  if (medium === 'anime') (e.data.scenes || []).forEach((s, i) => { if (s.plate || undrawn.has(s)) jobs.push({ id: `set:s${i}`, kind: 'set', path: `s${i}`, scene: s.id, label: `Scene ${i + 1} set`, done: !!s.plate }); });
  const all = frames(e), ids = new Set(all.map((x) => x.f.id));
  for (const { path, f } of all) {
    // bank: the earlier shot whose drawing this one reuses.
    const bank = f.bank && f.bank !== f.id && ids.has(f.bank) ? f.bank : undefined;
    const label = medium === 'manga' ? `Page ${+path.split('.')[0].slice(1) + 1}, panel ${+path.split('.')[1].slice(1) + 1}` : `Scene ${+path.split('.')[0].slice(1) + 1}, shot ${+path.split('.')[1].slice(1) + 1}`;
    jobs.push({ id: `img:${path}`, kind: 'image', path, frameId: f.id, ...(bank ? { bank } : {}), label, done: !!f.image });
    const inClip = clipLines(e, f);
    const wantsVideo = fmt.picture === 'video' || (fmt.picture === 'key' && (f.key || inClip.length > 0));
    // A silent repeat of an animated shot takes that shot's clip as well.
    const src = bank && !inClip.length && all.find((x) => x.f.id === bank)?.f, reel = src && !src.bank && src.key && !clipLines(e, src, { retake: true }).length ? bank : undefined;
    if (medium === 'anime' && wantsVideo) jobs.push({ id: `vid:${path}`, kind: 'video', path, frameId: f.id, ...(reel ? { bank: reel } : {}), ...(inClip.length ? { talks: true } : {}), label, done: !!f.video, after: `img:${path}` });
    if (fmt.audio) (f.dialogue || []).forEach((d, k) => { if (d.text && (d.kind || 'speech') !== 'caption' && d.kind !== 'sfx' && !inClip.includes(d)) jobs.push({ id: `vo:${path}.${k}`, kind: 'voice', path, frameId: f.id, line: k, lineId: d.id, label: `${label}, line ${k + 1}`, done: !!d.audio }); });
  }
  if (fmt.audio) for (const c of e.data.cues || []) if (c.prompt) jobs.push({ id: `cue:${c.id}`, kind: c.kind === 'music' ? 'music' : 'sfx', cue: c.id, label: c.label || c.prompt.slice(0, 48), done: !!c.audio });
  return jobs;
}

export function jobSummary(jobs) {
  const by = {};
  for (const j of jobs) { by[j.kind] ||= { total: 0, done: 0 }; by[j.kind].total++; if (j.done) by[j.kind].done++; }
  return by;
}

// ---------- Timeline ----------
// Place shots back to back, dialogue from its shot, and cues by anchor (shot id) + offset.
// A line runs after the one before it unless it has its own time in the shot (d.at).
export const MIN_SHOT = 0.25;
const WPS = 2.6; // spoken words per second, for line length estimates
export const lineSeconds = (d) => Math.max(1, (String(d.text || '').split(/\s+/).filter(Boolean).length / WPS) + 0.3);

export const lineLength = (d) => +d.seconds || lineSeconds(d);

export function timeline(e) {
  const shots = [], lines = [], cues = [];
  let t = 0;
  const startOf = {};
  (e.data.scenes || []).forEach((s, si) => (s.shots || []).forEach((f, fi) => {
    const dur = Math.max(MIN_SHOT, +f.duration || 3);
    startOf[f.id] = t;
    shots.push({ path: `s${si}.f${fi}`, id: f.id, scene: si, start: t, dur, f });
    let lt = t + 0.25;
    (f.dialogue || []).forEach((d, k) => {
      if (!d.text) return;
      const len = lineLength(d), start = d.at != null ? t + Math.max(0, +d.at || 0) : lt;
      lines.push({ path: `s${si}.f${fi}`, shot: f.id, line: k, start, dur: len, d, over: start + len > t + dur + 0.05 });
      lt = start + len + 0.2;
    });
    t += dur;
  }));
  const sceneStart = (si) => shots.find((x) => x.scene === si)?.start ?? 0;
  for (const c of e.data.cues || []) {
    const base = c.at != null && startOf[c.at] != null ? startOf[c.at] : c.scene != null ? sceneStart(c.scene) : 0;
    const start = Math.max(0, base + (+c.offset || 0));
    cues.push({ ...c, start, dur: Math.max(0.5, +c.duration || (c.kind === 'music' ? 30 : 2)) });
  }
  return { shots, lines, cues, total: t };
}

// Flag shots whose dialogue runs longer than the shot.
export const overruns = (tl) => tl.lines.filter((l) => l.over);

// ---------- Still-image manga: pick a layout that fits the panel count ----------
export function layoutFor(n) {
  const fits = Object.entries(PAGE_LAYOUTS).filter(([k, r]) => r.length === n && k !== 'splash');
  if (fits.length) return fits[0][0];
  return n <= 1 ? 'splash' : n >= 6 ? '6' : String(n);
}

// Picture shape closest to the panel's own, so the page crops as little of the art (and its lettering) as possible.
const PAGE_RATIO = 0.7;
const SHAPES = { '16:9': 16 / 9, '3:2': 1.5, '1:1': 1, '2:3': 2 / 3, '9:16': 9 / 16 };
export function panelAspect(layout, i) {
  const r = (PAGE_LAYOUTS[layout] || PAGE_LAYOUTS['4'])[i];
  if (!r) return '2:3';
  const off = (x) => Math.abs(Math.log(SHAPES[x] / ((r[2] / r[3]) * PAGE_RATIO)));
  return Object.keys(SHAPES).reduce((a, b) => (off(b) < off(a) ? b : a));
}
export const frameAspect = (e, f) => {
  if (mediumOf(e) === 'anime') return '16:9';
  const page = (e.data.pages || []).find((p) => (p.panels || []).includes(f));
  return f.aspect || panelAspect(page?.layout, page ? page.panels.indexOf(f) : -1);
};

// ---------- Script text (for prompts and export) ----------
export function scriptText(script, name = (id) => id) {
  const says = (v) => { const n = name(v); return (isExtra(n) ? '' : n) || extraLabel(v); };
  return (script?.scenes || []).map((s, i) => [
    `${i + 1}. ${(s.heading || name(s.location) || 'SCENE').toUpperCase()}${s.time ? ' — ' + s.time.toUpperCase() : ''}`,
    s.summary ? `(${plain(s.summary)})` : '',
    ...(s.beats || []).map((b) => b.kind === 'line' || b.kind === 'thought'
      ? `  ${String(says(b.speaker) || '?').toUpperCase()}${b.kind === 'thought' ? ' (thinking)' : ''}${b.direction ? ` (${b.direction})` : ''}: ${plainLine(b.text)}`
      : `  [${b.kind}] ${plainLine(b.text)}`),
  ].filter(Boolean).join('\n')).join('\n\n');
}

// Stretch shots so their dialogue fits; returns new scenes (never shortens).
export function fitDurations(scenes) {
  return (scenes || []).map((s) => ({ ...s, shots: (s.shots || []).map((f) => {
    let lt = 0.25, need = 0;
    for (const d of f.dialogue || []) if (d.text) { const end = (d.at != null ? Math.max(0, +d.at || 0) : lt) + lineLength(d); need = Math.max(need, end + 0.05); lt = end + 0.2; }
    const cur = +f.duration || 3;
    return need > cur ? { ...f, duration: Math.ceil(need * 2) / 2 } : f;
  }) }));
}

// Suno-style handoff text for a music cue (style line + optional lyrics).
export const sunoText = (c) => [c.prompt, c.lyrics ? `\n[Lyrics]\n${c.lyrics}` : '[Instrumental]'].join('\n');
