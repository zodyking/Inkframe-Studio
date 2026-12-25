// Director: spots music/SFX, plans media per delivery format and produces it in order.
import { Entities, Series, Assets, uid } from '../db.mjs';
import { formatOf } from '../../shared/schema.js';
import { planJobs, frames, mediumOf, timeline, clipLines } from '../../shared/director.js';
import { planOf, pickSeconds, usd } from '../../shared/budget.js';
import { gridGroups, labelledRefs, motionPrompt, runPrompt, runRefs } from '../../shared/shots.js';
import { chat, safeJSON, video, sound } from './providers.mjs';
import { speak } from './voicebox.mjs';
import { narrator } from './voiceuse.mjs';
import { writeVoices } from './voices.mjs';
import { extraLabel } from '../../shared/filler.js';
import { picturePlan, clipPlan, clipSeconds, clipOf, runsFor, runSeconds, imageTaskOf, aspectOf, learn, clipKey, keepEngine, spend, spentOn, soundPrice } from './costs.mjs';
import { mentionContext } from '../../shared/mentions.js';
import { generateFor, generateGrid, drawPlate, attach, framePath, refData } from './media.mjs';
import { blockAll, toBlock } from './blocking.mjs';
import { look, lookRun, settleTake, peopled } from './takes.mjs';
import { flagged, remedy, addReel } from '../../shared/takes.js';
import { film } from './film.mjs';
import { lighter } from './grid.mjs';
import { timesOf } from '../../shared/runs.js';
import { settle, plateOf, tall, linkedNext, clipSig, pictureSig, pointOf } from '../../shared/continuity.js';

const names = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e.name]));

// AI spotting session: music cues, SFX and ambience placed against shots, plus key shots.
export async function spot(sid, { id, instruction = '', signal }) {
  const e = Entities.get(id), series = Series.get(sid);
  if (!e || e.type !== 'episode') throw new Error('Open an episode');
  const n = names(sid), tl = timeline(e), fmt = formatOf('anime', e.data.format);
  const sheet = tl.shots.map((s) => `${s.path} @${s.start.toFixed(1)}s ${s.dur}s | ${s.f.shot || ''} ${s.f.move || ''} | ${s.f.action || ''}${(s.f.dialogue || []).map((d) => ` | ${n[d.speaker] || extraLabel(d.speaker)}: "${d.text}"`).join('')}`).join('\n');
  const scenes = (e.data.scenes || []).map((s, i) => `Scene ${i}: ${n[s.location] || ''} ${s.time || ''} — ${s.summary || ''} (${s.mood || ''})`).join('\n');
  const system = `You are the sound director and music supervisor of an anime. Series: ${series.name}. ${series.data?.logline || ''} Tone: ${series.data?.tone || ''}. Delivery: ${fmt.label}.
Spot the episode: score cues that follow the emotional arc (not wall-to-wall; leave silence where it hits harder), ambience beds per location, and sound effects on specific shots. Music prompts are production-ready style descriptions for an AI music model: genre, instrumentation, tempo (bpm), mood, arc; no artist names. SFX prompts are concrete and short.${fmt.picture === 'key' ? ' Also list the shots that most need real animation (action, emotional peaks) as key shots — at most a quarter of all shots, in runs of neighbours rather than one here and one there, because neighbours are filmed together' + (planOf(e).speech ? '. Shots with character dialogue are animated anyway, so leave them out.' : '.') : ''}
Reply with JSON only. Shape: {"cues":[{"kind":"music|ambience|sfx","label":"short name","at":"s0.f0","offset":0,"duration":30,"prompt":"","volume":0.8}],"key":["s0.f2"]}`;
  const refs = mentionContext(instruction, Object.fromEntries(Entities.all(sid).map((x) => [x.id, x])));
  const r = await chat({ task: 'spot', system, messages: [{ role: 'user', content: `${scenes}\n\nSHOTS (path @start duration):\n${sheet}\n${instruction ? 'Direction: ' + instruction : ''}${refs ? '\n\n' + refs : ''}` }], json: true, signal, maxTokens: 8000 });
  const out = safeJSON(r.text.replace(/^```(json)?|```\s*$/g, ''));
  const byPath = Object.fromEntries(tl.shots.map((s) => [s.path, s.id]));
  const cues = (out.cues || []).filter((c) => c.prompt).map((c) => ({ id: uid(), kind: ['music', 'sfx', 'ambience'].includes(c.kind) ? c.kind : 'sfx', label: c.label || '', at: byPath[c.at] || tl.shots[0]?.id, offset: +c.offset || 0, duration: +c.duration || (c.kind === 'music' ? 30 : 2), prompt: c.prompt, volume: Math.min(1, Math.max(0, +c.volume || (c.kind === 'music' ? 0.6 : 0.9))) }));
  return { cues, key: (out.key || []).filter((p) => byPath[p]), model: r.model };
}

// A few lanes at a time; work inside a lane stays in order.
async function lanes(list, n, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (next < list.length) for (const x of list[next++]) await fn(x); }));
}

// Produce every unfinished job (or only the given ids): stills, then clips, with voices and sound alongside.
// Stops before the chapter or episode goes over its spending limit.
export async function run(sid, { id, only, emit, signal }) {
  let e = Entities.get(id);
  if (!e || !['chapter', 'episode'].includes(e.type)) throw new Error('Open a chapter or episode');
  const plan = planOf(e);
  // Drawing some shots of a scene draws its set first, asked for or not.
  const wanted = only?.length ? new Set(only) : null;
  if (wanted) for (const p of only) if (/^img:s\d+\./.test(p)) wanted.add(`set:${p.slice(4).split('.')[0]}`);
  const todo = planJobs(e).filter((j) => !j.done && (!wanted || wanted.has(j.id)));
  emit({ type: 'plan', total: todo.length, jobs: todo.map((j) => j.id) });
  let ok = 0, failed = 0, skipped = 0, streak = 0, last = '', error = '', stop = '', held = 0, noGrid = 0, noRun = 0;
  const blocked = new Set(); // kinds with nothing connected to make them
  // Whether a second try still fits under the spending limit.
  const room = (price) => !plan.limit || (price != null && spentOn(id) + held + price <= plan.limit);
  const halt = (msg, code) => { if (!stop) { stop = msg; error ||= msg; emit({ type: 'stop', error: msg, code }); } };

  // jobs: one job, or the shots sharing a drawing. price: expected cost, held back until the real bill is in.
  const unit = async (jobs, price, work) => {
    const kind = jobs[0].kind;
    if (stop || signal?.aborted) return;
    if (blocked.has(kind)) { skipped += jobs.length; jobs.forEach((j) => emit({ type: 'job', id: j.id, state: 'skipped' })); return; }
    if (plan.limit && price !== 0 && spentOn(id) + held + (price || 0) > plan.limit) return halt(`Stopped at the ${usd(plan.limit)} limit. ${usd(spentOn(id))} spent.`, 'limit');
    held += price || 0;
    jobs.forEach((j) => emit({ type: 'job', id: j.id, state: 'running' }));
    try {
      const r = await work();
      spend(id, r?.cost || price || 0);
      ok += jobs.length; streak = 0; jobs.forEach((j) => emit({ type: 'job', id: j.id, state: 'done' }));
    } catch (err) {
      if (err.code === 'grid') spend(id, err.cost || price || 0);
      if (signal?.aborted) return;
      if (err.code === 'grid') { noGrid++; return 'alone'; }
      if (err.code === 'apart') { noRun++; return 'alone'; }
      failed += jobs.length; error ||= err.message; jobs.forEach((j) => emit({ type: 'job', id: j.id, state: 'error', error: err.message }));
      if (['no_provider', 'no_voicebox'].includes(err.code)) { blocked.add(kind); return; }
      streak = err.message === last ? streak + 1 : 1; last = err.message;
      // Same failure three times in a row (bad model, no credit, provider down): stop instead of burning the queue.
      if ((streak >= 3 && !ok) || streak >= 6) halt(err.message, err.code);
    } finally { held -= price || 0; }
  };

  const of = (...kinds) => todo.filter((j) => kinds.includes(j.kind));
  const picture = async () => {
    // Scenes nobody has drawn yet are staged as code first, so every picture and clip of them agrees.
    const ahead = toBlock(e, new Set(of('image').map((j) => j.frameId)));
    if (ahead.length && !(plan.limit && spentOn(id) >= plan.limit)) {
      emit({ type: 'note', note: 'Staging scenes' });
      await blockAll(sid, { id, keys: ahead.map((s) => s.key) }, { signal, spent: (cost) => spend(id, cost), step: (p) => p.done && emit({ type: 'note', note: `Staging scenes, ${p.done} of ${ahead.length}` }) });
      emit({ type: 'note', note: 'Pictures' });
      if (signal?.aborted) return; e = Entities.get(id);
    }
    const sets = of('set');
    if (sets.length) { const pic = await picturePlan(e); 
      // Every shot of the scene leans on its set, so a failed one is tried again before they are drawn.
      const draw = (j) => drawPlate(sid, { id, scene: j.scene }, signal);
      for (const j of sets) await unit([j], pic?.one, async () => {
        const r = await draw(j).catch((err) => { if (signal?.aborted || err.code) throw err; return draw(j); }), seen = await peopled(sid, id, j.scene, signal);
        let cost = (r.cost || pic?.one || 0) + seen.cost;
        if (seen.people > 0 && room(pic?.one)) cost += (await drawPlate(sid, { id, scene: j.scene, empty: true }, signal).catch((err) => { if (signal?.aborted) throw err; return null; }))?.cost || 0;
        return { cost };
      });
    }
    const draw = of('image').filter((j) => !j.bank), byPath = Object.fromEntries(draw.map((j) => [j.path, j]));
    if (draw.length) {
      const pic = await picturePlan(e), task = imageTaskOf(e), aspect = aspectOf(e), at = Object.fromEntries(frames(e).map((x) => [x.path, x]));
      const make = (j) => generateFor(sid, { id, frame: j.path, frameId: j.frameId, prompt: at[j.path].f.prompt }, signal, task);
      // A broken picture is drawn again here, before a clip is made from it or other shots follow it.
      const sure = (j) => settleTake(sid, { id, frame: j.path, frameId: j.frameId }, 'image', { signal, again: room(pic?.one) ? () => make(j) : null });
      const alone = (j) => unit([j], pic?.one, async () => { const r = await make(j), v = await sure(j); return { cost: (r.cost || pic?.one || 0) + v.cost }; });
      const groups = [];
      // Shots with a hand-written prompt keep it, so they are drawn alone.
      const own = draw.filter((j) => at[j.path].f.prompt), rest = draw.filter((j) => !at[j.path].f.prompt).map((j) => j.path);
      for (const g of pic?.grid ? gridGroups(e, rest, aspect) : rest.map((p) => [p])) groups.push(g.map((p) => byPath[p]));
      own.forEach((j) => groups.push([j]));
      // One lane per scene or page, so later drawings can follow the first one's light and color.
      const byScene = {};
      for (const g of groups) (byScene[g[0].path.split('.')[0]] ||= []).push(g);
      const draw1 = async (jobs) => {
        if (jobs.length === 1) return alone(jobs[0]);
        // Two grids came back uncut: this model can't do them, so draw the rest one at a time.
        const r = noGrid < 2 ? await unit(jobs, pic.four, async () => { const r = await generateGrid(sid, { id, shots: jobs, aspect: aspect(at[jobs[0].path]) }, signal, task); let cost = r.cost || pic.four || 0; for (const j of jobs) cost += (await sure(j)).cost; return { cost }; }) : 'alone';
        if (r === 'alone') for (const j of jobs) await alone(j);
      };
      const list = Object.values(byScene);
      // The first drawings of an episode set its look, so nothing else starts until they are in.
      if (mediumOf(e) === 'anime' && list.length > 1 && !frames(e).some((x) => x.f.image && x.f.drawn)) { const first = list[0].shift(); await draw1(first); if (!list[0].length) list.shift(); }
      await lanes(list, 3, draw1);
    }
    for (const j of of('image').filter((x) => x.bank)) await unit([j], 0, () => reuse(id, j));
    const clips = of('video').filter((j) => !j.bank), reels = of('video').filter((j) => j.bank);
    const repeat = async () => { for (const j of reels) await unit([j], 0, () => reuseClip(id, j)); };
    if (!clips.length || stop) return repeat();
    const c = await clipPlan(e), at = Object.fromEntries(frames(e).map((x) => [x.path, x.f]));
    if (c?.speaks) await describeVoices(sid, e, clips.map((j) => at[j.path]), signal);
    const price = (j) => { const x = clipOf(e, at[j.path], c); return x?.rate == null ? null : x.rate * pickSeconds(clipSeconds(e, at[j.path], x).want, x.durations); };
    const filmed = async (j, each) => {
      const where = { id, frame: j.path, frameId: j.frameId }, make = () => makeClip(sid, where, signal, 'videoBulk'), r = await make();
      const v = await settleTake(sid, where, 'video', { signal, lines: r.lines, again: plan.reshoot && room(each) ? make : null });
      return { cost: (r.cost || each || 0) + v.cost };
    };
    const one = (j) => unit([j], price(j), () => filmed(j, price(j)));
    // Neighbouring shots are filmed as one clip that cuts between them; a shot that came out broken in it is made again alone.
    const jobOf = new Map(clips.map((j) => [j.frameId, j])), runs = runsFor(e, c, new Set(jobOf.keys())), inRun = new Set(runs.flat().map((x) => x.f.id));
    const together = async (run) => {
      const jobs = run.map((x) => jobOf.get(x.f.id)), cost = c.rate == null ? null : c.rate * runSeconds(e, run, c); let bad = [];
      const r = noRun < 2 ? await unit(jobs, cost, async () => {
        const m = await makeRun(sid, { id, shots: jobs }, signal, c), v = await lookRun(sid, { id, shots: jobs }, { signal, times: m.times, lines: m.lines, video: m.id });
        bad = v.bad; return { cost: (m.cost || cost || 0) + v.cost };
      }) : 'alone';
      if (r === 'alone') for (const j of jobs) await one(j);
      else if (plan.reshoot) for (const j of jobs) if (bad.includes(j.frameId) && !stop && !signal?.aborted && room(price(j))) await again(j);
    };
    // The better of the two takes stays.
    const again = async (j) => {
      const where = { id, frame: j.path, frameId: j.frameId };
      try { const r = await settleTake(sid, where, 'video', { signal, known: true, again: () => makeClip(sid, where, signal, 'videoBulk') }); spend(id, r.cost); } catch (err) { if (!signal?.aborted) error ||= err.message; }
    };
    await lanes([...runs.map((run) => [{ run }]), ...clips.filter((j) => !inRun.has(j.frameId)).map((j) => [{ j }])], 3, (x) => (x.run ? together(x.run) : one(x.j)));
    await repeat();
  };
  const audio = () => lanes(of('voice', 'music', 'sfx').map((j) => [j]), 3, (j) => unit([j], soundPrice(e, j), () => runSound(sid, Entities.get(id), j, signal)));
  await Promise.all([picture(), audio()]);
  // Lines a clip couldn't carry (silent model, or longer than its longest clip) are read by the narrator.
  if (!only?.length && !stop) {
    const known = new Set(todo.map((j) => j.id)), late = planJobs(Entities.get(id)).filter((j) => j.kind === 'voice' && !j.done && !known.has(j.id));
    if (late.length) {
      emit({ type: 'more', total: late.length }); todo.push(...late);
      await lanes(late.map((j) => [j]), 3, (j) => unit([j], soundPrice(e, j), () => runSound(sid, Entities.get(id), j, signal)));
    }
  }
  emit({ type: 'end', ok, failed, error });
  return { ok, failed, skipped, error, stopped: stop, total: todo.length, spent: spentOn(id) };
}

function patchEntity(id, fn) {
  const cur = Entities.get(id); if (!cur) return;
  const d = structuredClone(cur.data);
  fn(d, cur); Entities.update(id, { data: d }, { source: 'ai' });
}

// A repeated set-up takes the drawing of the shot it returns to.
function reuse(id, j) {
  const src = framePath(Entities.get(id), j.path, j.bank);
  if (!src?.image) throw new Error('The shot this one reuses has no drawing yet');
  const e = Entities.get(id), f = framePath(e, j.path, j.frameId), sc = e.data.scenes?.find((s) => s.shots?.includes(f));
  attach({ id, frame: j.path, frameId: j.frameId, ...(sc ? { drawn: pictureSig(e, sc, f), by: src.by } : {}) }, src.image);
}

function reuseClip(id, j) {
  const src = framePath(Entities.get(id), j.path, j.bank);
  if (!src?.video) throw new Error('The shot this one reuses has no clip yet');
  patchEntity(id, (d, cur) => { const x = framePath({ ...cur, data: d }, j.path, j.frameId), s = d.scenes.find((y) => y.shots?.includes(x)); if (!x) return; x.video = src.video; if (src.seek) x.seek = src.seek; delete x.spoken; x.filmed = clipSig({ ...cur, data: d }, s, x); });
}

// Clips can only match a voice they can read about, so characters without a voice description get one first.
async function describeVoices(sid, e, shots, signal) {
  const ids = [...new Set(shots.flatMap((f) => clipLines(e, f, { retake: true }).map((d) => d.speaker)))];
  const blank = ids.filter((id) => { const c = Entities.get(id); return c && !c.data.voiceDesc?.trim(); });
  if (!blank.length) return;
  try { await writeVoices(sid, { ids: blank }, { signal });
  } catch (err) { if (signal?.aborted) throw err; } // age and gender still describe the voice
}

// Animate one shot from its still, with the episode's clip settings.
export async function makeClip(sid, { id, frame, frameId }, signal, task = 'videoBulk') {
  const e = Entities.get(id), f = framePath(e, frame, frameId);
  if (!f) throw new Error('That shot was deleted');
  if (!f.image) throw new Error('Needs a still first');
  const plan = await clipPlan(e, task), still = Assets.get(f.image);
  const g = Object.fromEntries(Entities.all(sid).map((x) => [x.id, x]));
  const scene = e.data.scenes?.find((s) => s.shots?.includes(f)), whole = settle(e, scene, f), made = clipSig(e, scene, f);
  const again = f.filmed === made && flagged(f, 'video') ? `.\n${remedy(flagged(f, 'video'))}` : '', opening = still ? { mime: still.mime, b64: Assets.b64(still.id) } : null;
  const shoot = async (c) => {
    const { lines, want } = clipSeconds(e, f, c), common = { task, provider: c?.provider, model: c?.model, resolution: c?.res, sound: c?.sound, duration: want, signal };
    if (c?.film) {
      // The model is shown the scene moving, how it is drawn, and everybody's design.
      const seconds = pickSeconds(want, c.durations), size = c.film.size, guide = await film(filmJob(whole, g, seconds, { ...(size ? { w: size[0], h: size[1] } : {}), look: c.film.look }), signal);
      const cast = refData(labelledRefs(g, [whole], { point: pointOf(e) }).slice(0, 4));
      return { c, lines, prompt: motionPrompt(g, { frame: whole, sound: c.sound, lines, model: c.model, film: true, point: pointOf(e), cadence: planOf(e).cadence }) + again, ask: { ...common, guide: { mime: 'video/mp4', buf: guide.buf, link: c.film.by === 'link' }, refs: [opening, ...cast].filter(Boolean) } };
    }
    // A shot that runs into the next one ends on the next one's opening picture, so the join doesn't show.
    const next = c?.ends && linkedNext(scene, f), last = next?.image && next.image !== f.image ? Assets.get(next.image) : null;
    return { c, lines, last, prompt: motionPrompt(g, { frame: whole, sound: c?.sound, lines, model: c?.model, ends: !!last, point: pointOf(e), cadence: planOf(e).cadence }) + again, ask: { ...common, image: opening, last: last ? { mime: last.mime, b64: Assets.b64(last.id) } : null } };
  };
  let x = await shoot(clipOf(e, f, plan)), r;
  try { r = await video({ ...x.ask, prompt: x.prompt }); } catch (err) {
    // A film this model would not take: the shot is made from its picture and words instead.
    if (!x.c?.film || signal?.aborted || ![400, 404, 413, 415, 422].includes(err.status)) throw err;
    x = await shoot({ ...plan, guided: null }); r = await video({ ...x.ask, prompt: x.prompt });
  }
  const { c, lines, last, prompt } = x;
  if (c) learn(clipKey(r.model, c.res, c.sound, !!c.film), r.seconds, r.cost);
  const a = Assets.add(sid, { kind: 'video', mime: r.mime, buf: r.buf, name: `${e.name} ${frame}`, meta: { model: r.model, prompt } });
  patchEntity(id, (d, cur) => { const x = framePath({ ...cur, data: d }, frame, f.id); if (!x) return; x.reels = addReel(x, { video: a.id, spoken: lines.length > 0, filmed: made }); x.video = a.id; delete x.seek; delete x.loose; delete x.spoken; x.filmed = made; if (last) x.duration = r.seconds; if (lines.length) { x.spoken = a.id; x.duration = Math.max(+x.duration || 3, r.seconds); } });
  if (e.type === 'episode' && !c?.film) keepEngine(id, 'clip', c, r.model);
  return { ...a, cost: r.cost, lines };
}
// Neighbouring shots of one scene as a single clip with cuts. Every shot gets the clip and its own stretch of it.
// shots: [{ path, frameId }] in order. Refused by the model twice over, it throws code 'apart' and the shots are made one by one.
export async function makeRun(sid, { id, shots }, signal, c) {
  const e = Entities.get(id), fs = shots.map((s) => framePath(e, s.path, s.frameId));
  if (fs.some((f) => !f)) throw new Error('A shot of this scene was deleted');
  if (fs.some((f) => !f.image)) throw new Error('Needs a still first');
  const series = Series.get(sid), g = Object.fromEntries(Entities.all(sid).map((x) => [x.id, x])), scene = e.data.scenes.find((s) => s.shots?.includes(fs[0])), point = pointOf(e);
  const whole = fs.map((f) => settle(e, scene, f)), made = fs.map((f) => clipSig(e, scene, f)), each = fs.map((f) => clipSeconds(e, f, c)), lines = each.map((x) => x.lines), needs = each.map((x) => x.want);
  const seconds = pickSeconds(needs.reduce((a, x) => a + x, 0), c.durations), times = timesOf(needs, seconds);
  const words = (opening) => runPrompt(g, { series, shots: whole, times, lines, sound: c.sound, model: c.model, point, opening, cadence: c.cadence, pace: c.pace });
  const common = { task: 'videoBulk', provider: c.provider, model: c.model, resolution: c.res, sound: c.sound, duration: seconds, signal }, picky = (err) => !signal?.aborted && (err.refused || [400, 404, 413, 415, 422].includes(err.status));
  let r;
  try { r = await video({ ...common, prompt: words(false), refs: refData(runRefs(g, whole, { plate: plateOf(e, scene), point, max: c.cuts.pics })).map(lighter), tag: c.cuts.tag }); } catch (err) {
    // Reference pictures not taken: the clip opens on the first shot's picture instead, and the cuts follow in words.
    if (!picky(err)) throw err;
    try { r = await video({ ...common, prompt: words(true), image: refData([fs[0].image]).map(lighter)[0] }); } catch (err2) { throw picky(err2) ? Object.assign(err2, { code: 'apart' }) : err2; }
  }
  learn(clipKey(r.model, c.res, c.sound), r.seconds, r.cost);
  const a = Assets.add(sid, { kind: 'video', mime: r.mime, buf: r.buf, name: `${e.name} ${shots[0].path} to ${shots.at(-1).path.split('.')[1]}`, meta: { model: r.model, prompt: words(false), shots: shots.length } });
  const cut = r.seconds === seconds ? times : timesOf(needs, r.seconds);
  patchEntity(id, (d, cur) => fs.forEach((f, i) => {
    const x = framePath({ ...cur, data: d }, shots[i].path, f.id); if (!x) return;
    const seek = cut[i], duration = Math.round((cut[i + 1] - cut[i]) * 1000) / 1000, spoken = lines[i].length > 0;
    x.reels = addReel(x, { video: a.id, spoken, filmed: made[i], ...(seek ? { seek } : {}), duration, part: true });
    x.video = a.id; if (seek) x.seek = seek; else delete x.seek;
    x.duration = duration; x.loose = a.id; x.filmed = made[i]; if (spoken) x.spoken = a.id; else delete x.spoken;
  }));
  keepEngine(id, 'clip', c, r.model);
  return { id: a.id, cost: r.cost, times: cut, lines };
}
// What the motion film of a shot shows. It runs on past the cut when the clip is sold longer than the shot.
export const filmJob = (whole, g, seconds, more = {}) => ({ b: whole.staged.b, frames: whole.staged.frames, ids: [whole.staged.id], seconds, sun: whole.sun, heights: Object.fromEntries(Object.keys(whole.staged.b.people || {}).map((id) => [id, tall(g[id])])), ...more });
// One picture or clip made by hand is looked at too, and only flagged: whether to try again is up to the user.
export const looked = async (sid, b, kind, r, signal) => { const v = await look(sid, b, kind, { signal, lines: r.lines }); return { ...r, cost: (r.cost || 0) + (v?.cost || 0) }; };

const lineOf = (f, j) => (j.lineId ? f?.dialogue?.find((l) => l.id === j.lineId) : f?.dialogue?.[j.line]);
async function runSound(sid, e, j, signal) {
  if (j.kind === 'voice') {
    const f = framePath(e, j.path, j.frameId); const l = lineOf(f, j);
    if (!l?.text) return;
    const r = await speak({ text: l.text, direction: l.direction, voice: narrator(Series.get(sid), formatOf('anime', e.data.format).id === 'motion' ? 'motion' : 'episode'), signal });
    const a = Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: `Narrator: ${l.text.slice(0, 40)}`, meta: { text: l.text, provider: r.provider, model: r.model } });
    return patchEntity(e.id, (d, cur) => { const x = lineOf(framePath({ ...cur, data: d }, j.path, j.frameId), j); if (x) x.audio = a.id; });
  }
  if (j.kind === 'music' || j.kind === 'sfx') {
    const c = (e.data.cues || []).find((x) => x.id === j.cue); if (!c) return;
    const r = await sound({ kind: c.kind, prompt: c.prompt, seconds: c.duration, signal });
    const a = Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: c.label || c.prompt.slice(0, 40), meta: { prompt: c.prompt, cue: c.kind, provider: r.provider, model: r.model } });
    patchEntity(e.id, (d) => { const x = (d.cues || []).find((y) => y.id === j.cue); if (x) x.audio = a.id; });
    return { cost: r.cost };
  }
}

export { frames, mediumOf };
