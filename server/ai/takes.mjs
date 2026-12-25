// Watching the takes: a vision model looks at each finished picture and clip and says what plainly went wrong.
// A check that can't be made never holds up the work.
import { Entities, Assets } from '../db.mjs';
import { settle, plateOf } from '../../shared/continuity.js';
import { animated } from '../../shared/director.js';
import { planOf } from '../../shared/budget.js';
import { moveOf } from '../../shared/stage.js';
import { stillQuestion, clipQuestion, judgeStill, judgeClip, runQuestion, judgeRun } from '../../shared/takes.js';
import { chat, safeJSON, route, modelInfo, listModels, newest, keyOf, WATCHES } from './providers.mjs';
import { framePath } from './media.mjs';

const TOO_BIG = 14e6; // base64 characters in one request
// The model picked in Settings if it can take this kind of file, else the automatic one. ChatGPT sign-in only reads text.
export async function eyes(kind, task = 'check') {
  for (const over of [{ provider: 'openrouter' }, { provider: 'openrouter', model: '' }]) {
    const rt = await route(task, over).catch(() => null), takes = rt && (await modelInfo('openrouter', 'text', rt.model))?.takes;
    if (takes?.includes(kind)) return { provider: rt.provider, model: rt.model, effort: rt.effort, hears: takes.includes('audio') };
  }
  const list = (await listModels('openrouter', false, 'text').catch(() => [])).filter((m) => m.takes?.includes(kind)), model = keyOf('openrouter') && newest(list, WATCHES);
  return model ? { provider: 'openrouter', model, hears: !!list.find((m) => m.id === model).takes.includes('audio') } : null;
}
async function ask(rt, kind, asset, question, signal) {
  const b64 = Assets.b64(asset.id); if (!b64 || b64.length > TOO_BIG) return null;
  const r = await chat({ task: 'check', provider: rt.provider, model: rt.model, effort: rt.effort, messages: [{ role: 'user', content: question, [kind === 'video' ? 'videos' : 'images']: [`data:${asset.mime};base64,${b64}`] }], json: true, signal, maxTokens: 3000 });
  const a = safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, ''));
  return { a: a && typeof a === 'object' && !Array.isArray(a) ? a : {}, cost: r.usage?.cost || 0 };
}
const quietly = async (signal, fn) => { try { return await fn(); } catch (err) { if (signal?.aborted) throw err; return null; } };

const open = (sid, { id, frame, frameId }) => {
  const e = Entities.get(id), f = e?.type === 'episode' && framePath(e, frame, frameId); if (!f) return null;
  const g = Object.fromEntries(Entities.all(sid).map((x) => [x.id, x])), scene = e.data.scenes.find((s) => s.shots?.includes(f));
  return { e, f, g, whole: settle(e, scene, f) };
};
export function patchShot({ id, frame, frameId }, fn) {
  const cur = Entities.get(id); if (!cur) return;
  const d = structuredClone(cur.data), f = framePath({ ...cur, data: d }, frame, frameId); if (!f) return;
  fn(f); Entities.update(id, { data: d }, { source: 'ai' });
}
const note = (at, kind, of, { bad, fix }) => patchShot(at, (f) => { if (f[kind] === of) f.check = { ...f.check, [kind]: { of, bad, ...(fix ? { fix } : {}) } }; });

// kind: 'image' | 'video'. Looks at the shot's current take and files what it found. Returns { bad, cost }, or null when nothing was checked.
export async function look(sid, at, kind, { signal, lines = [] } = {}) {
  const x = open(sid, at); if (!x || !planOf(x.e).check) return null;
  const of = x.f[kind], asset = of && Assets.get(of); if (!asset?.mime.startsWith(kind)) return null;
  return quietly(signal, async () => {
    const rt = await eyes(kind); if (!rt) return null;
    const opts = kind === 'image' ? { opens: animated(x.e, x.f) } : { lines, move: moveOf(x.f.move).id, hears: rt.hears && planOf(x.e).sound };
    const r = await ask(rt, kind, asset, (kind === 'image' ? stillQuestion : clipQuestion)(x.g, x.whole, opts), signal); if (!r) return null;
    const v = (kind === 'image' ? judgeStill : judgeClip)(x.g, x.whole, r.a, opts);
    note(at, kind, of, v);
    return { ...v, of, cost: r.cost };
  });
}

// Looks once at a clip that several shots share and files a verdict with each. shots: [{ path, frameId }]. Returns { bad: ids of the broken ones, cost }.
export async function lookRun(sid, { id, shots }, { signal, times, lines = [], video }) {
  const none = { bad: [], cost: 0 }, all = shots.map((s) => open(sid, { id, frame: s.path, frameId: s.frameId }));
  if (all.some((x) => !x) || !planOf(all[0].e).check) return none;
  const asset = Assets.get(video); if (!asset?.mime.startsWith('video')) return none;
  return (await quietly(signal, async () => {
    const rt = await eyes('video'); if (!rt) return none;
    const g = all[0].g, fs = all.map((x) => x.whole), hears = rt.hears && planOf(all[0].e).sound;
    const r = await ask(rt, 'video', asset, runQuestion(g, fs, { times, lines, hears }), signal); if (!r) return none;
    const v = judgeRun(g, fs, r.a, { lines, hears });
    shots.forEach((s, i) => note({ id, frame: s.path, frameId: s.frameId }, 'video', video, v[i]));
    return { cost: r.cost, bad: shots.filter((_, i) => v[i].bad.length).map((s) => s.frameId) };
  })) || none;
}

// Looks at a take that was just made and, when it is broken, makes it once more. The better of the two stays; both are kept as takes.
// again(): makes the new take and returns { cost, ... }; the shot's own flag tells it what to put right.
export async function settleTake(sid, at, kind, { signal, again, lines, known }) {
  // known: this take was already looked at.
  const had = known && open(sid, at)?.f, first = known ? had && { bad: had.check?.[kind]?.bad || [], of: had[kind] } : await look(sid, at, kind, { signal, lines }); let cost = first?.cost || 0;
  if (!first?.bad.length || !again) return { cost, bad: first?.bad || [] };
  const before = structuredClone(open(sid, at)?.f || {});
  let redo; try { redo = await again(); } catch (err) { if (signal?.aborted) throw err; return { cost, bad: first.bad }; }
  cost += redo?.cost || 0;
  const second = await look(sid, at, kind, { signal, lines: redo?.lines || lines }); cost += second?.cost || 0;
  if (!second || second.bad.length < first.bad.length) return { cost, bad: second?.bad || [] };
  patchShot(at, (f) => { if (f[kind] !== second.of) return; for (const k of kind === 'image' ? ['image', 'drawn', 'by', 'check'] : ['video', 'seek', 'loose', 'spoken', 'filmed', 'duration', 'check']) if (before[k] === undefined) delete f[k]; else f[k] = before[k]; });
  return { cost, bad: first.bad };
}

// An empty set with somebody in it puts that person in every shot of the scene.
export async function peopled(sid, id, sceneId, signal) {
  const e = Entities.get(id), s = e?.data.scenes?.find((x) => x.id === sceneId), asset = s && Assets.get(plateOf(e, s) || '');
  if (!asset || !planOf(e).check) return { cost: 0 };
  return (await quietly(signal, async () => {
    const rt = await eyes('image'); if (!rt) return null;
    const r = await ask(rt, 'image', asset, 'This picture is the empty set of an anime scene. Count the people or characters in it, any size. Statues, posters and shadows do not count. Reply with JSON only: {"people":0}', signal);
    return r && { cost: r.cost, people: parseInt(r.a.people, 10) || 0 };
  })) || { cost: 0 };
}
