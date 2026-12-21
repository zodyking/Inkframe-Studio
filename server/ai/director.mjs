// Director: spots music/SFX, plans media per delivery format and produces it in order.
import { Entities, Series, Assets, uid } from '../db.mjs';
import { formatOf } from '../../shared/schema.js';
import { planJobs, frames, mediumOf, timeline, clipLines } from '../../shared/director.js';
import { planOf, pickSeconds, usd } from '../../shared/budget.js';
import { gridGroups, motionPrompt } from '../../shared/shots.js';
import { chat, safeJSON, video, speak, sound } from './providers.mjs';
import { picturePlan, clipPlan, clipSeconds, imageTaskOf, aspectOf, learn, clipKey, spend, spentOn, soundPrice } from './costs.mjs';
import { mentionContext } from '../../shared/mentions.js';
import { generateFor, generateGrid, attach, framePath, quick } from './media.mjs';

const names = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e.name]));

// AI spotting session: music cues, SFX and ambience placed against shots, plus key shots.
export async function spot(sid, { id, instruction = '', signal }) {
  const e = Entities.get(id), series = Series.get(sid);
  if (!e || e.type !== 'episode') throw new Error('Open an episode');
  const n = names(sid), tl = timeline(e), fmt = formatOf('anime', e.data.format);
  const sheet = tl.shots.map((s) => `${s.path} @${s.start.toFixed(1)}s ${s.dur}s | ${s.f.shot || ''} ${s.f.move || ''} | ${s.f.action || ''}${(s.f.dialogue || []).map((d) => ` | ${n[d.speaker] || ''}: "${d.text}"`).join('')}`).join('\n');
  const scenes = (e.data.scenes || []).map((s, i) => `Scene ${i}: ${n[s.location] || ''} ${s.time || ''} — ${s.summary || ''} (${s.mood || ''})`).join('\n');
  const system = `You are the sound director and music supervisor of an anime. Series: ${series.name}. ${series.data?.logline || ''} Tone: ${series.data?.tone || ''}. Delivery: ${fmt.label}.
Spot the episode: score cues that follow the emotional arc (not wall-to-wall; leave silence where it hits harder), ambience beds per location, and sound effects on specific shots. Music prompts are production-ready style descriptions usable in Suno or ElevenLabs: genre, instrumentation, tempo (bpm), mood, arc; no artist names. SFX prompts are concrete and short.${fmt.picture === 'key' ? ' Also list the shots that most need real animation (action, emotional peaks) as key shots — at most a quarter of all shots' + (planOf(e).speech ? '. Shots with character dialogue are animated anyway, so leave them out.' : '.') : ''}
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
  const e = Entities.get(id);
  if (!e || !['chapter', 'episode'].includes(e.type)) throw new Error('Open a chapter or episode');
  const plan = planOf(e);
  const todo = planJobs(e).filter((j) => !j.done && (!only?.length || only.includes(j.id)));
  emit({ type: 'plan', total: todo.length, jobs: todo.map((j) => j.id) });
  let ok = 0, failed = 0, skipped = 0, streak = 0, last = '', error = '', stop = '', held = 0, noGrid = 0;
  const blocked = new Set(); // kinds with nothing connected to make them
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
      failed += jobs.length; error ||= err.message; jobs.forEach((j) => emit({ type: 'job', id: j.id, state: 'error', error: err.message }));
      if (err.code === 'no_provider') { blocked.add(kind); return; }
      streak = err.message === last ? streak + 1 : 1; last = err.message;
      // Same failure three times in a row (bad model, no credit, provider down): stop instead of burning the queue.
      if ((streak >= 3 && !ok) || streak >= 6) halt(err.message, err.code);
    } finally { held -= price || 0; }
  };

  const of = (...kinds) => todo.filter((j) => kinds.includes(j.kind));
  const picture = async () => {
    const draw = of('image').filter((j) => !j.bank), byPath = Object.fromEntries(draw.map((j) => [j.path, j]));
    if (draw.length) {
      const pic = await picturePlan(e), task = imageTaskOf(e), aspect = aspectOf(e), at = Object.fromEntries(frames(e).map((x) => [x.path, x]));
      const alone = (j) => unit([j], pic?.one, () => generateFor(sid, { id, frame: j.path, frameId: j.frameId, prompt: at[j.path].f.prompt }, signal, task));
      const groups = [];
      // Shots with a hand-written prompt keep it, so they are drawn alone.
      const own = draw.filter((j) => at[j.path].f.prompt), rest = draw.filter((j) => !at[j.path].f.prompt).map((j) => j.path);
      for (const g of pic?.grid ? gridGroups(e, rest, aspect) : rest.map((p) => [p])) groups.push(g.map((p) => byPath[p]));
      own.forEach((j) => groups.push([j]));
      // One lane per scene or page, so later drawings can follow the first one's light and color.
      const byScene = {};
      for (const g of groups) (byScene[g[0].path.split('.')[0]] ||= []).push(g);
      await lanes(Object.values(byScene), 3, async (jobs) => {
        if (jobs.length === 1) return alone(jobs[0]);
        // Two grids came back uncut: this model can't do them, so draw the rest one at a time.
        const r = noGrid < 2 ? await unit(jobs, pic.four, () => generateGrid(sid, { id, shots: jobs, aspect: aspect(at[jobs[0].path]) }, signal, task)) : 'alone';
        if (r === 'alone') for (const j of jobs) await alone(j);
      });
    }
    for (const j of of('image').filter((x) => x.bank)) await unit([j], 0, () => reuse(id, j));
    const clips = of('video');
    if (!clips.length || stop) return;
    const c = await clipPlan(e), at = Object.fromEntries(frames(e).map((x) => [x.path, x.f]));
    if (c?.speaks) await describeVoices(sid, e, clips.map((j) => at[j.path]), signal);
    await lanes(clips.map((j) => [j]), 3, (j) => unit([j], c?.rate == null ? null : c.rate * pickSeconds(clipSeconds(e, at[j.path], c).want, c.durations), () => makeClip(sid, { id, frame: j.path, frameId: j.frameId }, signal, 'videoBulk')));
  };
  const audio = () => lanes(of('voice', 'music', 'sfx').map((j) => [j]), 3, (j) => unit([j], soundPrice(e, j), () => runSound(sid, Entities.get(id), j, signal)));
  await Promise.all([picture(), audio()]);
  // Lines a clip couldn't carry (silent model, or longer than its longest clip) are recorded after all.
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
  attach({ id, frame: j.path, frameId: j.frameId }, src.image);
}

// Clips can only match a voice they can read about, so characters without a voice description get one first.
async function describeVoices(sid, e, shots, signal) {
  const ids = [...new Set(shots.flatMap((f) => clipLines(e, f, { retake: true }).map((d) => d.speaker)))];
  const list = ids.map((id) => Entities.get(id)).filter((c) => c && !c.data.voiceDesc?.trim());
  if (!list.length) return;
  try {
    const r = await quick(`Describe the speaking voice of each anime character so a voice actor could match it every time: pitch, age, texture, pace, accent. One sentence each, clearly different from one another.\n${list.map((c) => `${c.name}: ${[c.data.gender, c.data.age, ...(c.data.traits || []), c.data.personality].filter(Boolean).join(', ')}`).join('\n')}\nReply with JSON only: {"name":"voice"}`, signal);
    const out = safeJSON(r.replace(/^```(json)?|```\s*$/g, ''));
    for (const c of list) if (typeof out?.[c.name] === 'string' && out[c.name].trim()) patchEntity(c.id, (d) => { d.voiceDesc ||= out[c.name].trim(); });
  } catch (err) { if (signal?.aborted) throw err; } // age and gender still describe the voice
}

// Animate one shot from its still, with the episode's clip settings.
export async function makeClip(sid, { id, frame, frameId }, signal, task = 'video') {
  const e = Entities.get(id), f = framePath(e, frame, frameId);
  if (!f) throw new Error('That shot was deleted');
  if (!f.image) throw new Error('Needs a still first');
  const c = await clipPlan(e, task), still = Assets.get(f.image);
  const g = Object.fromEntries(Entities.all(sid).map((x) => [x.id, x]));
  const { lines, want } = clipSeconds(e, f, c);
  const prompt = motionPrompt(g, { frame: f, sound: c?.sound, lines, model: c?.model });
  const r = await video({ task, provider: c?.provider, model: c?.model, resolution: c?.res, sound: c?.sound, prompt, duration: want, image: still ? { mime: still.mime, b64: Assets.b64(still.id) } : null, signal });
  if (c) learn(clipKey(r.model, c.res, c.sound), r.seconds, r.cost);
  const a = Assets.add(sid, { kind: 'video', mime: r.mime, buf: r.buf, name: `${e.name} ${frame}`, meta: { model: r.model, prompt } });
  patchEntity(id, (d, cur) => { const x = framePath({ ...cur, data: d }, frame, f.id); if (!x) return; x.video = a.id; delete x.seek; delete x.spoken; if (lines.length) { x.spoken = a.id; x.duration = Math.max(+x.duration || 3, r.seconds); } });
  return { ...a, cost: r.cost };
}

// Voice settings for a recorded line: the character's, or the narrator's when nobody on screen says it.
export function voiceFor(sid, ch, direction) {
  const v = (ch ? ch.data : Series.get(sid).data?.narrator) || {};
  return { provider: v.voiceProvider && v.voiceProvider !== 'browser' ? v.voiceProvider : undefined, voiceId: v.voiceId, direction: [ch ? '' : v.voiceDesc, direction].filter(Boolean).join('. ') || undefined };
}
const lineOf = (f, j) => (j.lineId ? f?.dialogue?.find((l) => l.id === j.lineId) : f?.dialogue?.[j.line]);
async function runSound(sid, e, j, signal) {
  if (j.kind === 'voice') {
    const f = framePath(e, j.path, j.frameId); const l = lineOf(f, j);
    if (!l?.text) return;
    const ch = l.speaker ? Entities.get(l.speaker) : null;
    const r = await speak({ text: l.text, ...voiceFor(sid, ch, l.direction), signal });
    const a = Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: `${ch?.name || 'Narrator'}: ${l.text.slice(0, 40)}`, meta: { text: l.text, character: l.speaker, provider: r.provider, model: r.model } });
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
