// Writes a scene as code: the set, everyone's moves and every camera in one go, then looks the result over and puts
// right what is wrong with it. Directions typed on the Scene page come back through here as changes to the same code.
import { PNG } from 'pngjs';
import { Entities, Assets, uid } from '../db.mjs';
import { clockOf, lengthOf, openScene, scenesOf, talkLines, withBlocking } from '../../shared/blocking.js';
import { parseScene, printScene, SCENE_LANGUAGE, PANEL_LANGUAGE } from '../../shared/scenetext.js';
import { reviewCode } from '../../shared/scenecheck.js';
import { drawView, figureOf } from '../../shared/raster.js';
import { settle, tall, plateOf, pointOf } from '../../shared/continuity.js';
import { frameAspect, mediumOf } from '../../shared/director.js';
import { planOf } from '../../shared/budget.js';
import { codeMark } from '../../shared/runs.js';
import { entityFacts } from '../../shared/compile.js';
import { extraLabel, extrasOf, speakerName } from '../../shared/filler.js';
import { heightText } from '../../shared/height.js';
import { chat, route, modelInfo } from './providers.mjs';

const num = (aspect) => { const [a, b] = String(aspect || '16:9').split(':').map(Number); return a && b ? a / b : 16 / 9; };
const labelled = (s) => s.frames.map((f, i) => ({ ...f, label: s.labels[i] }));
// Everybody the code may name: the story's people, and the filler people of these shots.
export const namesFor = (g, s) => ({ ...Object.fromEntries(Object.values(g).filter((x) => x.type === 'character').map((c) => [c.id, c.name])), ...Object.fromEntries(s.frames.flatMap((f) => (f.extras || []).concat((f.dialogue || []).map((d) => d.speaker))).filter((x) => extraLabel(x)).map((x) => [x, extraLabel(x)])) });
export const heightsFor = (g, b) => Object.fromEntries(Object.keys(b.people || {}).map((id) => [id, tall(g[id])]));

// The last few versions of a scene are kept with it.
export function versioned(was, next, label) {
  const { past = [], talk, ...old } = was || {}, { past: _, talk: __, ...now } = next;
  return { ...now, ...(talk ? { talk } : {}), past: [...past, ...(was ? [{ at: Date.now(), label, b: old }] : [])].slice(-6) };
}

const RULES = (still) => `You stage scenes for an anime studio: you decide where everything stands, who moves when, and where every camera is, as code in the scene language below. The code is drawn as a rough 3D film first, and the finished ${still ? 'manga panels' : 'pictures and clips'} copy its composition${still ? '' : ', movement and camera'} exactly, so it has to be right.
How to work:
- Write the whole scene on one clock before thinking about cameras. People keep their places from ${still ? 'panel to panel' : 'shot to shot'}; a cut changes where we look from, never where they are.
- Read what each ${still ? 'panel shows' : 'shot says happens'} and make the bodies do it: the right pose, facing the right person, close enough to touch when they touch (0.6 to 0.9 m for a punch or a hug, 1.2 to 2 m for talk). Nobody stands inside anybody or anything.
- Build only the parts of the place that matter for staging: floor levels, walls, a door, a table, a tree. Real sizes. Rooms leave space for the cameras.
- Cameras are placed by hand for every ${still ? 'panel' : 'shot'}, matching the size, angle and move that is asked for. Portrait lenses (50 to 100) for faces, wide ones (18 to 28) for places and power. A close-up is about 0.9 m from the face at 50 mm, a medium 2 m, a full figure 5 m.
- Keep the cameras on one side of the line between two people, so nobody swaps sides. From one ${still ? 'panel' : 'shot'} to the next change the angle by 30 degrees or more, or change the size clearly.
- Whoever the ${still ? 'panel' : 'shot'} is about is in clear view, nothing in front of them, with a readable silhouette. Look at the face for feeling, wider for action.${still ? '\n- A panel freezes the strongest instant: the blow landing, the leap at its top, the face as it falls.\n- Tall panels want tall subjects or low and high cameras; wide panels want width.' : '\n- Fast action needs a wind-up of 0.3 to 0.8 s before it and a moment of rest after it. Walks run at 1.2 to 1.8 m/s, runs at 4 to 8.\n- Move a camera only for a reason, and slowly: most moves cover under 1.5 m. Action continues across a cut: start the next shot where this one ends, unless time passes.\n- Give people small life while they wait: a look, a shift, a turn toward whoever talks.'}
Reply with the code only, all of it, no commentary.

${still ? PANEL_LANGUAGE : SCENE_LANGUAGE}`;

function brief(sid, g, e, s) {
  const loc = g[s.location], still = s.still, clock = clockOf({ shots: {} }, s.frames, still), out = [];
  out.push(`PLACE: ${[loc?.name || 'unnamed', s.time, s.mood, s.light && `${s.light} light`].filter(Boolean).join(', ')}${s.title ? `\nSCENE: ${s.title}` : ''}`);
  if (loc) out.push(entityFacts(loc, g, { focus: 'visual', point: pointOf(e) }).map(([, v]) => v).join('. ').slice(0, 1400));
  const set = loc?.data.stage?.length ? loc.data.stage : null, names = namesFor(g, s);
  if (set) out.push(`This place already has its set. Copy these lines exactly and stage around them:\n${printScene({ set })}`);
  const ids = [...new Set(s.frames.flatMap((f) => [...(f.cast || []).map((c) => c.id), ...extrasOf(f).map((x) => `extra:${x}`)]))];
  out.push(`PEOPLE: ${ids.map((id) => (g[id] ? `"${g[id].name}" (${heightText?.(g[id].data.height) || `${Math.round(tall(g[id]) * 100)} cm`})` : `"${names[id] || extraLabel(id)}"`)).join(', ') || 'nobody'}`);
  out.push(`${still ? 'PANELS' : 'SHOTS'}:\n${s.frames.map((f, i) => {
    const w = e.type === 'episode' ? settle(e, s.scene, f) : f, who = (f.cast || []).map((c) => g[c.id]?.name).concat(extrasOf(f)).filter(Boolean), holds = (w.cast || []).filter((c) => c.holds && g[c.id]).map((c) => `${g[c.id].name} has ${c.holds}`);
    const lines = (f.dialogue || []).filter((d) => d.text?.trim() && !['sfx', 'caption'].includes(d.kind)).map((d) => `${speakerName(g, d.speaker) || 'Narrator'}: "${d.text.trim().slice(0, 120)}"`);
    return `${still ? 'panel' : 'shot'} ${s.labels[i]}${still ? ` (${frameAspect(e, f)})` : ` (${lengthOf(f)} s, from ${Math.round(clock.get(f.id).from * 10) / 10} if nothing is skipped)`}: ${[[f.shot, f.angle].filter(Boolean).join(', '), !still && f.move, f.lens && `${f.lens} mm`, f.on && f.on !== 'all' && g[f.on] && `on ${g[f.on].name}`, f.speed === 'slow' && 'slow motion', f.link && 'runs on from the shot before without a cut'].filter(Boolean).join('; ')}. ${f.action || ''} ${who.length ? `In frame: ${who.join(', ')}.` : 'Nobody in frame.'}${holds.length ? ` ${holds.join('. ')}.` : ''}${lines.length ? ` ${lines.join(' ')}` : ''}`;
  }).join('\n')}`);
  return out.join('\n\n');
}

// The scene in one picture: three frames of every shot, or every panel.
export function contactSheet(b, s, { heights, aspectOf = () => 16 / 9 } = {}) {
  const sc = openScene(b, { frames: s.frames, heights, still: s.still, shapes: s.shapes }), h = 160, per = s.still ? 4 : 3, cells = s.frames.slice(0, 14).flatMap((f) => { const len = sc.clock.get(f.id).len, w = Math.round(Math.min(284, h * aspectOf(f))); return (s.still ? [0] : [0, len / 2, len]).map((t) => ({ f, t, w })); });
  const W = per * 288 + 4, H = Math.ceil(cells.length / per) * (h + 4) + 4, png = new PNG({ width: W, height: H }); png.data.fill(255);
  cells.forEach(({ f, t, w }, i) => { const r = drawView(sc, sc.look(f.id, t), { w, h }), c = new PNG({ width: w, height: h }); c.data = Buffer.from(r.data.buffer, 0, w * h * 4); PNG.bitblt(c, png, 0, 0, w, h, 4 + (i % per) * 288, 4 + Math.floor(i / per) * (h + 4)); });
  return PNG.sync.write(png);
}

const clean = (t) => { const m = /```\w*\n([\s\S]*?)```/.exec(t || ''); return (m ? m[1] : t || '').trim(); };
// What it says it did about each comment: lines like "# 1: Goro now kneels" above the code.
export const answers = (t) => Object.fromEntries([...clean(t).matchAll(/^\s*#\s*(\d+)\s*[:.)]\s*(.+)$/gm)].map((m) => [+m[1], m[2].trim().slice(0, 300)]));
// One scene. talk: ids of comments kept with the scene. key: from scenesOf(). instruction: what to change, or how to stage it. at: { frameId, t, who } the comment points to.
// auto: a production run staged it on its own.
export async function block(sid, { id, key, instruction = '', at, fresh, talk = [], auto }, { signal, step = () => {} } = {}) {
  const e = Entities.get(id); if (!e || !['chapter', 'episode'].includes(e.type)) throw new Error('Open a chapter or episode');
  const s = scenesOf(e).find((x) => x.key === key); if (!s) throw new Error('That scene was deleted');
  if (!s.frames.length) throw new Error('This scene has no shots yet');
  const g = Object.fromEntries(Entities.all(sid).map((x) => [x.id, x])), people = namesFor(g, s), frames = labelled(s), was = s.blocking, revise = !!was && !fresh, aspectOf = (f) => num(frameAspect(e, f));
  const said = (was?.talk || []).filter((c) => talk.includes(c.id) && !c.done); if (talk.length && !said.length) throw new Error('Those comments are gone');
  const look = (text) => {
    const p = parseScene(text, { people, frames, was }), b = p.blocking, saved = g[s.location]?.data.stage;
    if (saved?.length && !revise) b.set = structuredClone(saved);
    const filled = Object.keys(b.people).length + b.set.length > 0, sc = filled && openScene(b, { frames: s.frames, heights: heightsFor(g, b), still: s.still, shapes: s.shapes });
    const missing = s.frames.filter((f) => !b.shots[f.id]).map((f) => s.labels[s.frames.indexOf(f)]);
    return { text, b, filled, errors: p.errors, missing, notes: sc ? reviewCode(sc, { name: (x) => speakerName(g, x), aspectOf }) : [] };
  };
  const score = (x) => (x.filled ? 0 : 1000) + x.errors.length * 4 + x.missing.length * 6 + x.notes.length;
  const note = at?.frameId ? ` (about ${s.still ? 'panel' : 'shot'} ${s.labels[s.frames.findIndex((f) => f.id === at.frameId)] || '?'}${at.t != null && !s.still ? ` at ${Math.round(at.t * 10) / 10} s into it` : ''}${at.who?.length ? `, pointing at ${at.who.join(' and ')}` : ''})` : '';
  const ask = revise ? `CODE NOW:\n${printScene(was, { people, frames, still: s.still })}\nThe director says${said.length ? `:\n${talkLines(s, said)}` : `${note}: ${instruction || 'Look it over and make it better.'}`}\nChange what this asks for and whatever has to follow from it, and keep every other line exactly as it is.${said.length ? ' Above the code, answer each number on its own line like "# 1: " and one short, plain sentence on what you changed, or why you could not.' : ''} Reply with the whole code.` : `${instruction ? `The director says: ${instruction}\n` : ''}Write the code for this scene, with a ${s.still ? 'panel' : 'shot'} entry and camera lines for every ${s.still ? 'panel' : 'shot'}.`;
  const messages = [{ role: 'user', content: `${brief(sid, g, e, s)}\n\n${ask}` }], rt = await route('blocking'); let cost = 0; const told = {};
  const sees = rt?.provider === 'openrouter' && (await modelInfo('openrouter', 'text', rt.model))?.takes?.includes('image');
  const turn = async () => { const r = await chat({ task: 'blocking', system: RULES(s.still), messages, signal, maxTokens: 14000 }); cost += r.usage?.cost || 0; messages.push({ role: 'assistant', content: r.text }); Object.assign(told, answers(r.text)); return look(clean(r.text)); };
  let best = await turn();
  for (let round = 0; round < 2 && (score(best) > 0 || (sees && !round)); round++) {
    step({ note: 'Looking it over' });
    const wrong = [best.errors.length && `These lines could not be read:\n${best.errors.slice(0, 20).map((x) => `line ${x.line}: ${x.text}`).join('\n')}`, best.missing.length && `No entry for ${s.still ? 'panel' : 'shot'} ${best.missing.join(', ')}.`, best.notes.length && `An assistant noticed (some may be on purpose):\n${best.notes.slice(0, 24).map((n) => `${n.id ? `${s.still ? 'panel' : 'shot'} ${s.labels[s.frames.findIndex((f) => f.id === n.id)]}: ` : ''}${n.text}${n.t != null ? ` (${n.t} s)` : ''}`).join('\n')}`].filter(Boolean);
    const colors = Object.keys(best.b.people).map((x, i) => `${figureOf(i)[0]} is ${speakerName(g, x) || extraLabel(x)}`).join(', ');
    const pic = sees && best.filled ? contactSheet(best.b, s, { heights: heightsFor(g, best.b), aspectOf }) : null;
    messages.splice(1, messages.length - 1, { role: 'assistant', content: best.text }, { role: 'user', content: `${pic ? `Here it is drawn: ${s.still ? 'the panels in reading order, four to a row' : 'one row per shot, its first, middle and last frame'}. ${colors}. Judge it as a director: is each ${s.still ? 'panel' : 'shot'} framed on what matters, are the bodies doing what the text says, is anybody cut off, hidden, floating or facing the wrong way?\n` : ''}${wrong.join('\n\n')}\n\nFix everything that is wrong in one go. Reply with the whole code${score(best) ? '' : ', unchanged if it is already right'}.`, ...(pic ? { images: [`data:image/png;base64,${pic.toString('base64')}`] } : {}) });
    const next = await turn().catch((err) => { if (signal?.aborted) throw err; return null; });
    if (!next) break; if (score(next) <= score(best)) best = next;
  }
  if (!best.filled) throw new Error('The AI did not write a scene. Try again.');
  // Saved onto the record as it is now: it may have been edited meanwhile.
  const cur = Entities.get(id), now = cur && scenesOf(cur).find((x) => x.key === key || x.frames.some((f) => s.frames.some((y) => y.id === f.id))); if (!now) throw new Error('That scene was deleted');
  // An approved picture keeps the camera it was approved with.
  const b = best.b; if (was) for (const f of now.frames) if (f.final && was.shots?.[f.id]) b.shots[f.id] = was.shots[f.id];
  const next = versioned(now.blocking, b, (said[0]?.text || instruction).slice(0, 80) || 'Written again');
  if (said.length && next.talk) next.talk = next.talk.map((c) => { const i = said.findIndex((x) => x.id === c.id); return i < 0 ? c : { ...c, done: true, reply: told[i + 1] || 'Changed' }; });
  if (auto) next.auto = codeMark(next); else delete next.auto;
  Entities.update(id, { data: withBlocking(cur, now.key, next, uid()) }, { source: 'ai' });
  // The first scene played somewhere gives that place its set, so the next one there looks the same.
  const loc = s.location && Entities.get(s.location); if (loc && !loc.data.stage?.length && b.set.length) Entities.update(loc.id, { data: { ...loc.data, stage: b.set } }, { source: 'ai' });
  return { ok: true, key: now.key, cost, notes: best.notes.length, errors: best.errors.length };
}

// Scenes a production run should stage first: nothing drawn yet, somebody or something to place, and no code.
export const toBlock = (e, wanted) => (planOf(e).block ? scenesOf(e).filter((s) => !s.blocking && s.frames.length && s.location && !s.frames.some((f) => f.image || f.video) && s.frames.some((f) => f.cast?.length || extrasOf(f).length) && (!wanted || s.frames.some((f) => wanted.has(f.id)))) : []);
// All of them, a few at a time. One that can't be written is drawn from its shot list as before.
export async function blockAll(sid, { id, keys, instruction }, { signal, step = () => {}, spent = () => {} } = {}) {
  const e = Entities.get(id), list = keys ? scenesOf(e).filter((s) => keys.includes(s.key)) : toBlock(e); let done = 0, failed = 0, error = '', next = 0;
  step({ total: list.length, done });
  await Promise.all([0, 1, 2].map(async () => { while (next < list.length && !signal?.aborted) { const s = list[next++]; try { const r = await block(sid, { id, key: s.key, instruction, auto: !instruction }, { signal }); spent(r.cost); } catch (err) { if (signal?.aborted) return; failed++; error ||= err.message; if (err.code === 'no_provider') next = list.length; } step({ done: ++done, failed }); } }));
  return { ok: list.length - failed, failed, error };
}
export const sheetOf = (sid, { id, key }) => { const e = Entities.get(id), s = e && scenesOf(e).find((x) => x.key === key); if (!s?.blocking) return null; const g = Object.fromEntries(Entities.all(sid).map((x) => [x.id, x])); return contactSheet(s.blocking, s, { heights: heightsFor(g, s.blocking), aspectOf: (f) => num(frameAspect(e, f)) }); };
