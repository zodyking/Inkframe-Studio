// What production work costs: rates learned from real bills, the live catalog, then list prices.
import { Entities, Settings } from '../db.mjs';
import { planJobs, frames, mediumOf, lineSeconds, frameAspect, clipLines, speechSeconds } from '../../shared/director.js';
import { planOf, imagePrice, videoPrice, pickClipModel, animates, pickRes, pickSeconds } from '../../shared/budget.js';
import { gridGroups, wordless } from '../../shared/shots.js';
import { route, listModels, PROVIDERS } from './providers.mjs';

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
export const imageKey = (model, res) => rateKey('image', model, res || '1K');
export const clipKey = (model, res, sound) => rateKey('video', model, res || '', sound ? 'sound' : 'silent');
export const imageRate = (model, res = '1K') => learned(imageKey(model, res)) ?? imagePrice(model, res);

// One character sheet: { each } in dollars, null when the price is not known. Nothing when no image service is connected.
export async function sheetRate() {
  const rt = await route('imageChar');
  if (!rt) return {};
  const maker = { gemini: 'google' }[rt.provider] || rt.provider;
  return { model: rt.model, each: PROVIDERS[rt.provider].local ? 0 : imageRate(rt.model) ?? imagePrice(`${maker}/${rt.model}`) };
}

// ---------- Money spent on a chapter or episode ----------
export const spentOn = (id) => Settings.get(`spend:${id}`, 0);
export function spend(id, cost) { if (cost > 0) Settings.set(`spend:${id}`, Math.round((spentOn(id) + cost) * 1e6) / 1e6); }

// ---------- Choices ----------
export const imageTaskOf = (e) => (mediumOf(e) === 'manga' ? 'imageBulk' : 'imageShot');
export const aspectOf = (e) => (x) => frameAspect(e, x.f);

// Clip settings for an episode: its own model, else the one pinned in Settings, else the quality level's.
export async function clipPlan(e, task = 'videoBulk') {
  const plan = planOf(e), pins = Settings.get('routing', {});
  const rt = await route(task);
  if (!rt) return null;
  const list = rt.provider === 'openrouter' ? await listModels('openrouter', false, 'video').catch(() => []) : [];
  const pinned = (task === 'videoBulk' && pins.videoBulk?.provider) || pins.video?.provider;
  let m = list.find((x) => x.id === plan.model);
  if (!m && !pinned) m = pickClipModel(plan.tier, list);
  m ||= list.find((x) => x.id === rt.model) || { id: rt.model };
  const res = rt.provider === 'openrouter' ? pickRes(plan.res, m.resolutions) || plan.res : '';
  const sound = plan.sound && m.audio !== false;
  // fal's clip models here are silent, so their lines are recorded separately.
  return { provider: rt.provider, model: m.id, name: m.short || m.name || m.id, res, sound, speaks: rt.provider === 'openrouter' && sound && plan.speech, durations: m.durations, rate: learned(clipKey(m.id, res, sound)) ?? videoPrice(m, { res, sound }), list };
}

// Seconds to buy for one shot: long enough for its lines when the clip speaks them.
export function clipSeconds(e, f, clip) {
  const lines = clip?.speaks ? clipLines(e, f, { retake: true }) : [], need = speechSeconds(lines);
  const speaks = lines.length > 0 && need <= Math.max(...(clip.durations?.filter((x) => x > 0) || []), 4) + 0.25;
  return { lines: speaks ? lines : [], want: Math.max(+f?.duration || 3, speaks ? need : 0) };
}

// Picture settings: how many shots share a drawing, and what each drawing costs.
export async function picturePlan(e) {
  const plan = planOf(e), rt = await route(imageTaskOf(e));
  if (!rt) return null;
  const one = imageRate(rt.model), four = imageRate(rt.model, '2K');
  let big = rt.provider === 'gemini' && /gemini-(3|4)|nano-banana-2/.test(rt.model);
  if (rt.provider === 'openrouter') {
    const info = (await listModels('openrouter', false, 'image').catch(() => [])).find((m) => m.id === rt.model);
    big = !!info?.params?.resolution?.values?.includes?.('2K');
  }
  // Manga lettering is drawn into the art, so only panels without words can share a drawing.
  const canGrid = big && frames(e).filter((x) => wordless(e, x.f)).length > 2 && (one == null || four == null || four < one * 3);
  return { ...rt, one, four, canGrid, grid: plan.grid && canGrid };
}

// Voices bill by length on the default speech model; music by the song. Close enough to plan with.
const VOICE_SECOND = 0.00025, SONG = 0.1, EFFECT = 0.02;
export const soundPrice = (e, j) => (j.kind === 'music' ? SONG : j.kind === 'sfx' ? EFFECT : lineSeconds(frames(e).find((x) => x.path === j.path)?.f.dialogue?.[j.line] || {}) * VOICE_SECOND);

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
  const clips = jobs.filter((j) => j.kind === 'video');
  add('video', clips.length, sum(clips, (j) => (clip?.rate == null ? null : clip.rate * pickSeconds(clipSeconds(e, byPath[j.path], clip).want, clip.durations))), { model: clip?.model, talking: clips.filter((j) => j.talks).length });
  for (const k of ['voice', 'music', 'sfx']) { const l = jobs.filter((j) => j.kind === k); add(k, l.length, sum(l, (j) => soundPrice(e, j))); }
  const known = Object.values(kinds).every((k) => k.cost != null);
  return {
    kinds, known, total: Object.values(kinds).reduce((a, k) => a + (k.cost || 0), 0), spent: spentOn(e.id),
    canGrid: !!pic?.canGrid,
    clip: clip && { model: clip.model, name: clip.name, res: clip.res, sound: clip.sound, speaks: clip.speaks, rate: clip.rate },
    models: clip ? clip.list.filter((m) => animates(m) && (!plan.speech || m.audio !== false))
      .map((m) => { const res = pickRes(plan.res, m.resolutions) || plan.res; return { id: m.id, name: m.short || m.name, maker: m.maker, res, rate: videoPrice(m, { res, sound: plan.sound && m.audio !== false }) }; })
      .sort((a, b) => (a.rate ?? 99) - (b.rate ?? 99)) : [],
  };
}
export const estimateFor = (series, id, data) => { const e = Entities.get(id); return estimate(series, data ? { ...e, data: { ...e.data, ...data } } : e); };
