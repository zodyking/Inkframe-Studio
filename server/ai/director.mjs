// Director: spots music/SFX, plans media per delivery format and produces it in order.
import { Entities, Series, Assets, uid } from '../db.mjs';
import { formatOf } from '../../shared/schema.js';
import { planJobs, frames, mediumOf, timeline } from '../../shared/director.js';
import { chat, safeJSON, video, speak, sound } from './providers.mjs';
import { mentionContext } from '../../shared/mentions.js';
import { generateFor, buildImageJob, framePath } from './media.mjs';

const names = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e.name]));

// AI spotting session: music cues, SFX and ambience placed against shots, plus key shots.
export async function spot(sid, { id, instruction = '', signal }) {
  const e = Entities.get(id), series = Series.get(sid);
  if (!e || e.type !== 'episode') throw new Error('Open an episode');
  const n = names(sid), tl = timeline(e), fmt = formatOf('anime', e.data.format);
  const sheet = tl.shots.map((s) => `${s.path} @${s.start.toFixed(1)}s ${s.dur}s | ${s.f.shot || ''} ${s.f.move || ''} | ${s.f.action || ''}${(s.f.dialogue || []).map((d) => ` | ${n[d.speaker] || ''}: "${d.text}"`).join('')}`).join('\n');
  const scenes = (e.data.scenes || []).map((s, i) => `Scene ${i}: ${n[s.location] || ''} ${s.time || ''} — ${s.summary || ''} (${s.mood || ''})`).join('\n');
  const system = `You are the sound director and music supervisor of an anime. Series: ${series.name}. ${series.data?.logline || ''} Tone: ${series.data?.tone || ''}. Delivery: ${fmt.label}.
Spot the episode: score cues that follow the emotional arc (not wall-to-wall; leave silence where it hits harder), ambience beds per location, and sound effects on specific shots. Music prompts are production-ready style descriptions usable in Suno or ElevenLabs: genre, instrumentation, tempo (bpm), mood, arc; no artist names. SFX prompts are concrete and short.${fmt.picture === 'key' ? ' Also list the shots that most need real animation (action, emotional peaks) as key shots — at most a third of all shots.' : ''}
Reply with JSON only. Shape: {"cues":[{"kind":"music|ambience|sfx","label":"short name","at":"s0.f0","offset":0,"duration":30,"prompt":"","volume":0.8}],"key":["s0.f2"]}`;
  const refs = mentionContext(instruction, Object.fromEntries(Entities.all(sid).map((x) => [x.id, x])));
  const r = await chat({ task: 'spot', system, messages: [{ role: 'user', content: `${scenes}\n\nSHOTS (path @start duration):\n${sheet}\n${instruction ? 'Direction: ' + instruction : ''}${refs ? '\n\n' + refs : ''}` }], json: true, signal, maxTokens: 8000 });
  const out = safeJSON(r.text.replace(/^```(json)?|```\s*$/g, ''));
  const byPath = Object.fromEntries(tl.shots.map((s) => [s.path, s.id]));
  const cues = (out.cues || []).filter((c) => c.prompt).map((c) => ({ id: uid(), kind: ['music', 'sfx', 'ambience'].includes(c.kind) ? c.kind : 'sfx', label: c.label || '', at: byPath[c.at] || tl.shots[0]?.id, offset: +c.offset || 0, duration: +c.duration || (c.kind === 'music' ? 30 : 2), prompt: c.prompt, volume: Math.min(1, Math.max(0, +c.volume || (c.kind === 'music' ? 0.6 : 0.9))) }));
  return { cues, key: (out.key || []).filter((p) => byPath[p]), model: r.model };
}

// Run every unfinished job (or only the given ids) in dependency order.
export async function run(sid, { id, only, emit, signal }) {
  let e = Entities.get(id);
  if (!e || !['chapter', 'episode'].includes(e.type)) throw new Error('Open a chapter or episode');
  const todo = planJobs(e).filter((j) => !j.done && (!only?.length || only.includes(j.id)));
  emit({ type: 'plan', total: todo.length, jobs: todo.map((j) => j.id) });
  let ok = 0, failed = 0, streak = 0, last = '', error = '';
  for (const j of todo) {
    if (signal?.aborted) break;
    emit({ type: 'job', id: j.id, state: 'running' });
    try {
      await runJob(sid, Entities.get(id), j, signal);
      ok++; streak = 0; emit({ type: 'job', id: j.id, state: 'done' });
    } catch (err) {
      if (signal?.aborted) break;
      failed++; error ||= err.message; emit({ type: 'job', id: j.id, state: 'error', error: err.message });
      streak = err.message === last ? streak + 1 : 1; last = err.message;
      // Same failure three times in a row (bad model, no credit, provider down): stop instead of burning the queue.
      if (err.code === 'no_provider' || (streak >= 3 && !ok) || streak >= 6) { emit({ type: 'stop', error: err.message, code: err.code }); break; }
    }
  }
  emit({ type: 'end', ok, failed, error });
  return { ok, failed, error, total: todo.length };
}

function patchEntity(id, fn) {
  const cur = Entities.get(id); const d = structuredClone(cur.data);
  fn(d, cur); Entities.update(id, { data: d }, { source: 'ai' });
}

const lineOf = (f, j) => (j.lineId ? f?.dialogue?.find((l) => l.id === j.lineId) : f?.dialogue?.[j.line]);

async function runJob(sid, e, j, signal) {
  if (j.kind === 'image') {
    const f = framePath(e, j.path, j.frameId);
    if (!f) return;
    return generateFor(sid, { id: e.id, frame: j.path, frameId: j.frameId, prompt: f?.prompt }, signal, 'imageBulk');
  }
  if (j.kind === 'video') {
    const f = framePath(e, j.path, j.frameId);
    if (!f) return; // deleted since the run started
    if (!f.image) throw new Error('Needs a still first');
    const still = Assets.get(f.image);
    const job = buildImageJob(sid, { id: e.id, frame: j.path, frameId: j.frameId });
    const r = await video({ task: 'videoBulk', prompt: f.prompt || job.prompt, duration: Math.min(10, Math.max(5, Math.round(+f.duration || 5))), image: still ? { mime: still.mime, b64: Assets.b64(still.id) } : null, signal });
    const a = Assets.add(sid, { kind: 'video', mime: r.mime, buf: r.buf, name: `${e.name} ${j.path}`, meta: { model: r.model } });
    return patchEntity(e.id, (d, cur) => { const x = framePath({ ...cur, data: d }, j.path, j.frameId); if (x) { x.video = a.id; delete x.seek; } });
  }
  if (j.kind === 'voice') {
    const f = framePath(e, j.path, j.frameId); const l = lineOf(f, j);
    if (!l?.text) return;
    const ch = l.speaker && Entities.get(l.speaker);
    const r = await speak({ text: l.text, provider: ch?.data?.voiceProvider && ch.data.voiceProvider !== 'browser' ? ch.data.voiceProvider : undefined, voiceId: ch?.data?.voiceId, direction: l.direction, signal });
    const a = Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: `${ch?.name || 'Line'}: ${l.text.slice(0, 40)}`, meta: { text: l.text, character: l.speaker, provider: r.provider, model: r.model } });
    return patchEntity(e.id, (d, cur) => { const x = framePath({ ...cur, data: d }, j.path, j.frameId); const y = lineOf(x, j); if (y) y.audio = a.id; });
  }
  if (j.kind === 'music' || j.kind === 'sfx') {
    const c = (e.data.cues || []).find((x) => x.id === j.cue); if (!c) return;
    const r = await sound({ kind: c.kind, prompt: c.prompt, seconds: c.duration, signal });
    const a = Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: c.label || c.prompt.slice(0, 40), meta: { prompt: c.prompt, cue: c.kind, provider: r.provider, model: r.model } });
    return patchEntity(e.id, (d) => { const x = (d.cues || []).find((y) => y.id === j.cue); if (x) x.audio = a.id; });
  }
}

export { frames, mediumOf };
