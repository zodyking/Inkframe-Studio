// What production work costs: rates learned from real bills, the live catalog, then list prices.
import { Entities, Settings } from '../db.mjs';
import { planJobs, frames, mediumOf, lineSeconds, frameAspect, clipLines, speechSeconds } from '../../shared/director.js';
import { formatOf } from '../../shared/schema.js';
import { allowed } from './host.mjs';
import { planOf, imagePrice, videoPrice, pickClipModel, animates, pickRes, pickSeconds, follows, guideOf, pickGuided } from '../../shared/budget.js';
import { stagedOf } from '../../shared/blocking.js';
import { cutsOf, leads, runsOf } from '../../shared/runs.js';
import { toBlock } from './blocking.mjs';
import { gridGroups, wordless } from '../../shared/shots.js';
import { route, listModels, cleanRouting, takesSize } from './providers.mjs';

// ---------- Rates ----------
const rateKey = (...x) => x.join('|');
// Remember what a unit (image, or second of video) really cost, weighted to recent work.
export function learn(key, units, cost) {
  if (!(cost > 0) || !(units > 0)) return;
  const all = Settings.get('rates', {}), r = all[key] || { units: 0, cost: 0 };
  const keep = r.units > units * 20 ? 0.8 : 1;
  all[key] = { units: r.units * keep + units, cost: r.cost * keep + cost };
  Settings.set('rates', all);
}
const learned = (key) => { const r = Settings.get('rates', {})[key]; return r?.units ? r.cost / r.units : null; };
export const imageKey = (model, res, quality) => rateKey('image', model, res || '1K', ...(quality ? [quality] : []));
export const clipKey = (model, res, sound, film) => rateKey('video', model, res || '', `${sound ? 'sound' : 'silent'}${film ? ' film' : ''}`);
export const imageRate = ({ provider, model, quality }, res = '1K') => (provider === 'comfyui' ? 0 : learned(imageKey(model, res, quality)) ?? imagePrice(model, res, quality));

// One character sheet, or one picture of another kind of task: { each } in dollars, null when the price is not known. Nothing when no image service is connected.
export async function sheetRate(task = 'imageChar') {
  const rt = await route(task);
  if (!rt) return {};
  return { model: rt.model, each: imageRate(rt, task === 'imageChar' ? '2K' : '1K') };
}

// ---------- Money spent on a chapter or episode ----------
export const spentOn = (id) => Settings.get(`spend:${id}`, 0);
export function spend(id, cost) { if (cost > 0) Settings.set(`spend:${id}`, Math.round((spentOn(id) + cost) * 1e6) / 1e6); }

// ---------- Choices ----------
export const imageTaskOf = (e) => (mediumOf(e) === 'manga' ? 'imageBulk' : 'imageShot');
export const aspectOf = (e) => (x) => frameAspect(e, x.f);

// An episode keeps the models it was started with. Automatic picks move to a newer model the day one comes out,
// and an episode half drawn by another hand looks it. Changing the model or quality yourself still switches.
// Remembered as data.engine = { image: { by, provider, model }, clip: { ... } }; by: the choices that led to it.
const chosen = (...tasks) => { const r = cleanRouting(Settings.get('routing', {})); return tasks.map((t) => r[t]?.model || '').join('|') + '|' + (r.mode || ''); };
const madeBy = (e, kind) => (kind === 'image' ? chosen('imageShot', 'image') : `${chosen('videoBulk', 'video')}|${planOf(e).tier}|${planOf(e).model}`);
const kept = (e, kind) => { const k = e.data.engine?.[kind]; return k && k.by === madeBy(e, kind) ? k : null; };
export async function engineFor(e, kind) {
  const task = kind === 'image' ? imageTaskOf(e) : 'videoBulk', rt = await route(task), k = kept(e, kind);
  if (!rt || !k || k.model === rt.model) return rt;
  const live = await listModels(k.provider, false, kind === 'image' ? 'image' : 'video').catch(() => []);
  return live.some((m) => m.id === k.model) ? { ...rt, provider: k.provider, model: k.model } : rt;
}
export function keepEngine(id, kind, rt, model) {
  const e = Entities.get(id); if (!e || !model || kept(e, kind)?.model === model) return;
  const engine = { ...(e.data.engine || {}), [kind]: { by: madeBy(e, kind), provider: rt?.provider || 'openrouter', model } };
  Entities.update(id, { data: { ...e.data, engine } }, { source: 'ai' });
}

// Clip settings for an episode: its own model, else the one pinned in Settings, else the quality level's.
export async function clipPlan(e, task = 'videoBulk') {
  const plan = planOf(e), pins = cleanRouting(Settings.get('routing', {}));
  const rt = await route(task);
  if (!rt) return null;
  const list = await listModels(rt.provider, false, 'video').catch(() => []);
  const pinned = (task === 'videoBulk' && pins.videoBulk?.provider) || pins.video?.provider;
  let m = list.find((x) => x.id === plan.model) || list.find((x) => x.id === kept(e, 'clip')?.model);
  if (!m && !pinned) m = pickClipModel(plan.tier, list);
  m ||= list.find((x) => x.id === rt.model) || { id: rt.model };
  const base = terms(plan, rt, m, list);
  // Coded scenes go to a model that can follow their motion film: the user's choice, else one that takes the file as it is.
  const mine = follows(m, allowed()) ? m : null, by = !plan.guide ? null : plan.model || pinned ? mine : pickGuided(list) || mine;
  return { ...base, guided: by ? { ...terms(plan, rt, by, list, true), film: guideOf(by), ends: false } : null };
}
// The settings that make one shot: the ones that follow its film when it has one. With a model that films shots together,
// only scenes somebody worked on are followed; the rest act from their pictures, so the episode is animated by one hand.
export const clipOf = (e, f, clip) => (clip?.guided && (clip.cuts ? leads(e, f) : stagedOf(e, f)) ? clip.guided : clip);
// The shots of an episode this model films together. want: ids of the shots to film.
export const runsFor = (e, clip, want) => (clip?.cuts ? runsOf(e, { want, secs: (f) => clipSeconds(e, f, clip).want }) : []);
export const runSeconds = (e, run, clip) => pickSeconds(run.reduce((a, x) => a + clipSeconds(e, x.f, clip).want, 0), clip.durations);
function terms(plan, rt, m, list, film) {
  const res = pickRes(plan.res, m.resolutions) || plan.res, sound = plan.sound && m.audio !== false;
  return { provider: rt.provider, model: m.id, ...(rt.provider === 'comfyui' ? { free: true } : {}), name: m.short || m.name || m.id, res, sound, speaks: sound && plan.speech, cuts: plan.together && !film ? cutsOf(m) : null, cadence: plan.cadence, pace: plan.pace, ends: !!m.frames?.includes('last_frame'), durations: film && guideOf(m)?.max ? m.durations?.filter((x) => x <= guideOf(m).max) : m.durations, rate: rt.provider === 'comfyui' ? 0 : learned(clipKey(m.id, res, sound, film)) ?? videoPrice(m, { res, sound, film }), list };
}

// Seconds to buy for one shot: long enough for its lines when the clip speaks them.
export function clipSeconds(e, f, clip) {
  const lines = clip?.speaks ? clipLines(e, f, { retake: true }) : [], need = speechSeconds(lines);
  const speaks = lines.length > 0 && need <= Math.max(...(clip.durations?.filter((x) => x > 0) || []), 4) + 0.25;
  return { lines: speaks ? lines : [], want: Math.max(+f?.duration || 3, speaks ? need : 0) };
}

// Picture settings: how many shots share a drawing, and what each drawing costs.
export async function picturePlan(e) {
  const plan = planOf(e), rt = mediumOf(e) === 'anime' ? await engineFor(e, 'image') : await route(imageTaskOf(e));
  if (!rt) return null;
  const one = imageRate(rt), four = imageRate(rt, '2K');
  const info = (await listModels('openrouter', false, 'image').catch(() => [])).find((m) => m.id === rt.model);
  const big = takesSize(rt.model) || !!info?.params?.resolution?.values?.includes?.('2K');
  // Manga lettering is drawn into the art, so only panels without words can share a drawing.
  const canGrid = big && frames(e).filter((x) => wordless(e, x.f)).length > 2 && (one == null || four == null || four < one * 3);
  return { ...rt, one, four, canGrid, grid: plan.grid && canGrid };
}

// Effects bill by length; music by the song. The narrator runs on this PC. Close enough to plan with.
const SONG = 0.1, EFFECT_SECOND = 0.0025;
export const soundPrice = (e, j) => (j.kind === 'music' ? SONG : j.kind === 'sfx' ? EFFECT_SECOND * ((e.data.cues || []).find((c) => c.id === j.cue)?.duration || 3) : 0);

// Everything still to make for a chapter or episode, priced.
export async function estimate(series, e) {
  const jobs = planJobs(e).filter((j) => !j.done), byPath = Object.fromEntries(frames(e).map((x) => [x.path, x.f]));
  const plan = planOf(e), anime = mediumOf(e) === 'anime';
  const pic = await picturePlan(e), clip = anime ? await clipPlan(e) : null;
  const kinds = {};
  const draw = jobs.filter((j) => j.kind === 'image' && !j.bank).map((j) => j.path);
  const groups = pic?.grid ? gridGroups(e, draw, aspectOf(e)) : draw.map((p) => [p]);
  const sum = (list, fn) => list.reduce((a, x) => { const c = fn(x); return a == null || c == null ? null : a + c; }, 0);
  const add = (kind, n, cost, extra) => { if (n) kinds[kind] = { n, cost, ...extra }; };
  add('image', jobs.filter((j) => j.kind === 'image').length, sum(groups, (x) => (pic ? (x.length > 1 ? pic.four : pic.one) : null)), { calls: groups.length, reused: jobs.filter((j) => j.bank).length, model: pic?.model });
  const sets = jobs.filter((j) => j.kind === 'set'), clips = jobs.filter((j) => j.kind === 'video');
  // Writing a scene as code: a page or two of text, once.
  const staged = toBlock(e, new Set(draw.map((p) => byPath[p]?.id))).length; add('code', staged, staged * 0.06);
  add('set', sets.length, sum(sets, () => pic?.one ?? null));
  const clipCost = (j) => { const c = clipOf(e, byPath[j.path], clip); return j.bank ? 0 : c?.rate == null ? null : c.rate * pickSeconds(clipSeconds(e, byPath[j.path], c).want, c.durations); };
  // Looking at the takes, on the automatic model.
  const looked = anime && plan.check ? draw.length + clips.filter((j) => !j.bank).length : 0;
  add('check', looked, draw.length * 0.003 + clips.filter((j) => !j.bank).length * 0.005);
  // Shots filmed together share the cost of one clip.
  const runs = clip ? runsFor(e, clip, new Set(clips.map((j) => j.frameId))) : [], share = new Map();
  for (const r of runs) { const each = clip.rate == null ? null : (clip.rate * runSeconds(e, r, clip)) / r.length; for (const x of r) share.set(x.path, each); }
  const shotCost = (j) => (share.has(j.path) ? share.get(j.path) : clipCost(j));
  // The same prices scene by scene.
  const scenes = {}, at = (p) => (scenes[p.split('.')[0]] ||= { image: 0, video: 0 });
  if (anime) { for (const x of groups) at(x[0]).image += (x.length > 1 ? pic?.four : pic?.one) || 0; for (const j of sets) at(j.path).image += pic?.one || 0; for (const j of clips) at(j.path).video += shotCost(j) || 0; }
  add('video', clips.length, sum(clips, shotCost), { takes: runs.length + clips.filter((j) => !j.bank && !share.has(j.path)).length, model: clip?.model, reused: clips.filter((j) => j.bank).length, talking: clips.filter((j) => j.talks).length });
  for (const k of ['voice', 'music', 'sfx']) { const l = jobs.filter((j) => j.kind === k); add(k, l.length, sum(l, (j) => soundPrice(e, j))); }
  // Before there is a shot list: a rough figure from the script and the planned length.
  let guess = null;
  if (anime && !frames(e).length && e.data.script?.scenes?.length && pic?.one != null) {
    const fmt = formatOf('anime', e.data.format).picture, lines = e.data.script.scenes.flatMap((s) => (s.beats || []).filter((b) => b.kind === 'line' && b.speaker));
    const talk = lines.reduce((a, d) => a + lineSeconds(d), 0), secs = Math.max(talk, (e.data.targetMinutes || Math.max(1, (talk * 2) / 60)) * 60), shots = secs / 3.2;
    const drawings = shots * (plan.thrift ? 0.7 : 0.8) + new Set(e.data.script.scenes.map((s) => s.location)).size;
    // Clips are sold in whole lengths, so about a third more is bought than shown; far less when shots are filmed together.
    const moving = fmt === 'image' ? 0 : fmt === 'video' ? secs : (plan.speech ? talk : 0) + secs * 0.12;
    if (!moving || clip?.rate != null) guess = drawings * (pic.grid && pic.four != null ? pic.four / 4 + pic.one / 12 : pic.one) + moving * (clip?.cuts ? 1.1 : 1.33) * (clip?.rate || 0) + 0.5;
  }
  const known = Object.values(kinds).every((k) => k.cost != null);
  return {
    kinds, known, guess, total: Object.values(kinds).reduce((a, k) => a + (k.cost || 0), 0), spent: spentOn(e.id),
    canGrid: !!pic?.canGrid, scenes, one: pic?.one ?? null, drawnWith: pic?.model,
    clip: clip && { model: clip.model, name: clip.name, res: clip.res, sound: clip.sound, speaks: clip.speaks, rate: clip.rate, joins: !!clip.ends, together: !!cutsOf({ id: clip.model }) },
    models: clip ? clip.list.filter((m) => animates(m) && (!plan.speech || m.audio !== false))
      .map((m) => { const res = pickRes(plan.res, m.resolutions) || plan.res; return { id: m.id, name: m.short || m.name, maker: m.maker, res, rate: videoPrice(m, { res, sound: plan.sound && m.audio !== false }) }; })
      .sort((a, b) => (a.rate ?? 99) - (b.rate ?? 99)) : [],
  };
}
export const estimateFor = (series, id, data) => { const e = Entities.get(id); return estimate(series, data ? { ...e, data: { ...e.data, ...data } } : e); };
