// Story writers: the series story script and arcs, chapter and episode plans, and single summaries.
// Everything returns a draft; the caller decides what to save.
import { Entities, Series, uid } from '../db.mjs';
import { chat, safeJSON } from './providers.mjs';
import { unusable } from './media.mjs';
import { mentionContext } from '../../shared/mentions.js';
import { scriptText } from '../../shared/director.js';
import { bible, arcsOf, arcText, storyContext, castFor, roster, gist, titled, unitName, isBlank, inOrder, planText, hasDefaultName, STORY_RULE } from '../../shared/story.js';
import { worldBook } from '../../shared/world.js';
import { castBook, standing, waiting, trackOf, CASTING_RULE, ROTATION_RULE, CHANGE_SHAPE } from '../../shared/casting.js';
import { FACE_SHAPE, PRODUCER_RULE, cleanFace, withNewFaces } from '../../shared/showrunner.js';
import { eventOf } from '../../shared/life.js';
import { speakerName } from '../../shared/filler.js';
import { EXPAND_RULE, textSpec, readText } from '../../shared/expand.js';
import { limitsIn, sentencesIn, clip } from '../../shared/fit.js';

const JSON_RULE = 'Reply with JSON only. No commentary.';
const text = (v) => (typeof v === 'string' ? v.trim() : Array.isArray(v) ? v.map(text).filter(Boolean).join('\n\n') : '');
const list = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).map((x) => text(x?.text ?? x).replace(/^[-•\d.\s]+(?=\S)/, '')).filter(Boolean);

async function ask({ task, kind, system, user, ok, signal, maxTokens = 8000 }) {
  let last;
  for (let i = 0; i < 2; i++) {
    const r = await chat({ task, system, messages: [{ role: 'user', content: user }], json: true, signal, maxTokens });
    const out = safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, ''));
    if (out && ok(out)) return { out, model: r.model };
    last = r;
    if (signal?.aborted) break;
  }
  throw unusable(last || {}, kind);
}
function load(sid) {
  const series = Series.get(sid); if (!series) throw new Error('Series not found');
  const all = Entities.all(sid);
  return { series, all, g: Object.fromEntries(all.map((e) => [e.id, e])) };
}
const byName = (all, type, n) => {
  const q = text(n).toLowerCase(); if (!q) return '';
  const of = all.filter((e) => e.type === type);
  return (of.find((e) => e.name.toLowerCase() === q) || of.find((e) => e.name.toLowerCase().split(/\s+/)[0] === q))?.id || '';
};
const castIds = (all, v, point) => [...new Set((Array.isArray(v) ? v : []).map((n) => byName(all, 'character', n?.name ?? n)).filter((id) => id && !waiting(all.find((e) => e.id === id), point)))];
// What a chapter or episode leaves different for each character: the next writer starts from here.
const changesIn = (all, v) => (Array.isArray(v) ? v : []).map((x) => ({ who: byName(all, 'character', x?.name), text: text(x?.now).slice(0, 200), ...(eventOf(x?.event) ? { event: eventOf(x.event) } : {}) })).filter((x) => x.who && (x.text || x.event)).map((x) => ({ id: uid(), ...x }));

const STAGE = ['world', 'faction', 'power', 'creature'];
// The whole story, beginning to end, split into arcs. Blank premise fields are filled in too.
export async function writeStory(sid, { instruction = '', revise, signal } = {}) {
  const { series, all, g } = load(sid), d = series.data || {};
  const told = inOrder(all.filter((e) => ['chapter', 'episode'].includes(e.type) && gist(e)));
  const worlds = all.filter((e) => ['world', 'faction', 'power', 'creature'].includes(e.type)).sort((a, b) => STAGE.indexOf(a.type) - STAGE.indexOf(b.type)).slice(0, 18).map((e) => `${e.name}: ${text(e.data.summary)}${e.data.powerSystem ? ` Power system: ${e.data.powerSystem}` : ''}`).join('\n');
  const blank = [!d.logline && '"logline":"one sentence"', !d.genre?.length && '"genre":["2-4 items"]', !d.tone && '"tone":"2-6 words"'].filter(Boolean);
  const cur = d.story || arcsOf(series).length, people = all.some((e) => e.type === 'character');
  const grow = instruction.trim() ? '' : ` ${EXPAND_RULE} Turn notes and fragments into finished prose.`;
  const system = `You are the head writer of an anime and manga series. ${bible(series)}
${PRODUCER_RULE}
${cur ? 'Revise the story script below. Keep everything the direction does not ask to change, and keep arc names that still fit.' + grow : 'Write the story script for the whole series: the overall story that every chapter and episode will follow.'} Tell it in prose from beginning to end, in 5 to 9 short paragraphs: the opening situation, what sets things off, how the conflict grows, the turning points, the climax and the ending. Say what the leads want, how they change, and give away every secret, because this is for the writers. Say who comes into their lives, who leaves and what that costs. Then split it into 3 to 6 arcs in order. ${people ? `${CASTING_RULE} ${ROTATION_RULE} The "cast" of an arc is who matters in it; people not listed in an earlier arc come in there.` : 'Name the leads.'} ${told.length ? 'Chapters and episodes already written are canon; the story must fit them.' : ''} ${JSON_RULE}
Shape: {${[...blank, '"story":"paragraphs separated by blank lines"', `"arcs":[{"name":"2-5 words","summary":"2-3 sentences: goal, conflict, how it ends"${people ? ',"cast":["names of the CAST who matter in it"]' : ''}}]`].join(',')}}`;
  const user = [
    instruction && `Direction: ${instruction}`,
    cur && `CURRENT STORY SCRIPT:\n${d.story || ''}\n\nCURRENT ARCS:\n${arcText(series)}`,
    told.length && `ALREADY WRITTEN:\n${told.map((e) => `${titled(e)}: ${gist(e, 400)}`).join('\n')}`,
    castBook(all, g, { series }), worldBook(g), worlds && `WORLD:\n${worlds}`, mentionContext(instruction, g),
  ].filter(Boolean).join('\n\n') || 'Invent the story.';
  const { out, model } = await ask({ task: 'storyScript', kind: 'story', system, user, signal, ok: (o) => text(o.story) });
  // Arcs keep their identity through a revision, so chapters stay in them.
  const old = arcsOf(series), used = new Set();
  const named = (Array.isArray(out.arcs) ? out.arcs : []).filter((a) => a && (text(a.name) || text(a.summary)));
  const arcs = named.map((a) => { const o = old.find((x) => !used.has(x.id) && text(x.name).toLowerCase() === text(a.name).toLowerCase()); if (o) used.add(o.id); return { id: o?.id, name: text(a.name), summary: text(a.summary) }; });
  arcs.forEach((a, i) => { if (a.id) return; const o = arcs.length === old.length && !used.has(old[i].id) ? old[i] : null; if (o) used.add(o.id); a.id = o?.id || uid(); });
  // Who each arc is about, by id. An arc whose people were left out of the reply keeps them.
  arcs.forEach((a, i) => { const who = castIds(all, named[i].cast), had = old.find((o) => o.id === a.id)?.cast; if (who.length || had?.length) a.cast = who.length ? who : had; });
  const patch = { story: text(out.story), ...(arcs.length ? { arcs } : {}) };
  if (!d.logline && text(out.logline)) patch.logline = text(out.logline);
  if (!d.tone && text(out.tone)) patch.tone = text(out.tone);
  if (!d.genre?.length && list(out.genre).length) patch.genre = list(out.genre);
  return { patch, model, base: { story: d.story || '', arcs: old } };
}

const PLAN_SHAPE = '"title":"2-6 words","summary":"3-5 sentences: what happens, start to finish","moments":["4-6 key moments in order, one sentence each"],"hook":"the last image or line that makes people want the next one","cast":["names of the CAST who appear, no filler"],' + CHANGE_SHAPE;

// Plan the next chapters or episodes from the story. Blank ones are filled before new ones are added.
export async function planUnits(sid, { type = 'chapter', count = 5, arc = '', instruction = '', signal } = {}) {
  if (!['chapter', 'episode'].includes(type)) throw new Error('Plan chapters or episodes');
  const { series, all, g } = load(sid), n = Math.max(1, Math.min(24, Math.round(+count) || 5));
  const mine = inOrder(all.filter((e) => e.type === type)), arcs = arcsOf(series), pick = arcs.find((a) => a.id === arc);
  // Only blanks after the last written one: earlier gaps would need to be told backwards.
  const lastTold = Math.max(0, ...mine.filter((e) => !isBlank(e)).map((e) => +e.data.number || 0));
  const slots = mine.filter((e) => isBlank(e) && (+e.data.number || 0) > lastTold).slice(0, n).map((e) => ({ id: e.id, number: +e.data.number }));
  for (let k = Math.max(0, ...mine.map((e) => +e.data.number || 0)); slots.length < n;) slots.push({ number: ++k });
  // Slots the user has started on (a title, a moment, an ending) are planned around those notes.
  const noted = slots.map((s) => s.id && g[s.id]).filter((e) => e && (!hasDefaultName(e) || e.data.moments?.length || e.data.hook)).map((e) => `${titled(e)}\n${planText(e).replace(/^Summary: \n?/, '')}`.trim()).join('\n\n');
  const what = type === 'chapter' ? 'chapter' : 'episode', here = { id: '', type, name: '', data: { number: slots[0].number, arc } };
  const source = type === 'episode' ? inOrder(all.filter((e) => e.type === 'chapter' && gist(e))) : [];
  const system = `You are the head writer planning the ${type === 'chapter' ? 'manga chapters' : 'anime episodes'} of a series. ${bible(series)}
${PRODUCER_RULE}
Plan ${n} ${what}${n > 1 ? 's' : ''}, numbered ${slots.map((s) => s.number).join(', ')}. ${pick ? `They all belong to the arc "${pick.name}".` : arcs.length ? 'Say which arc each one belongs to, moving through the arcs in order.' : ''} Each has its own goal, obstacle and turn, and the ending of one sets up the next. ${source.length ? 'The manga chapters are the source: an episode may adapt one or more of them, in order; list their numbers in adapts.' : ''} ${STORY_RULE} ${withNewFaces(CASTING_RULE)} ${ROTATION_RULE} ${noted ? ` Some already have the author's notes: the plan must use them. ${EXPAND_RULE}` : ''} ${JSON_RULE}
Shape: {"list":[{"number":${slots[0].number},${PLAN_SHAPE.replace('names of the CAST who appear, no filler', 'names of the CAST and newcomers who appear, no filler')},"newcomers":[${FACE_SHAPE}]${arcs.length && !pick ? ',"arc":"arc name"' : ''}${source.length ? ',"adapts":[1]' : ''}}]}`;
  const user = [
    instruction && `Direction: ${instruction}`, storyContext(series, all, here),
    source.length && `MANGA CHAPTERS:\n${source.map((e) => `${titled(e)}: ${gist(e, 400)}`).join('\n')}`,
    noted && `AUTHOR'S NOTES:\n${noted}`, castBook(all, g, { series, track: trackOf(type), at: slots[0].number, first: [...(pick?.cast || []), ...slots.flatMap((s) => g[s.id]?.data.cast || [])] }), worldBook(g, { point: { track: trackOf(type), at: slots[0].number } }), mentionContext(instruction, g),
  ].filter(Boolean).join('\n\n');
  const { out, model } = await ask({ task: 'storyPlan', kind: 'plan', system, user, signal, maxTokens: Math.min(16000, 2000 + n * 850), ok: (o) => Array.isArray(o.list) && o.list.some((x) => text(x?.summary)) });
  // Somebody new is described once and can return in the later ones of this plan.
  const news = new Map();
  for (const f of out.list.flatMap((x) => (Array.isArray(x?.newcomers) ? x.newcomers : [])).map(cleanFace)) if (f && !byName(all, 'character', f.name) && !news.has(f.name.toLowerCase())) news.set(f.name.toLowerCase(), f);
  const units = out.list.filter((x) => text(x?.summary)).slice(0, n).map((x, i) => {
    const a = pick || arcs.find((y) => text(y.name).toLowerCase() === text(x.arc).toLowerCase());
    const who = [...new Set([...(g[slots[i].id]?.data.cast || []), ...castIds(all, x.cast, { track: trackOf(type), at: slots[i].number })])], changes = changesIn(all, x.changes);
    const adapts = source.length && Array.isArray(x.adapts) ? x.adapts.map((k) => source.find((e) => +e.data.number === +k)?.id).filter(Boolean) : [];
    const own = slots[i].id && g[slots[i].id], here = [...(Array.isArray(x.newcomers) ? x.newcomers : []), ...(Array.isArray(x.cast) ? x.cast : [])].map((c) => news.get(text(c?.name ?? c).toLowerCase())).filter(Boolean), faces = [...new Set(here)];
    return { ...slots[i], name: (own && !hasDefaultName(own) && own.name) || text(x.title) || `${unitName({ type, data: slots[i] })}`, data: { synopsis: text(x.summary), moments: list(x.moments), hook: text(x.hook), cast: who, ...(changes.length ? { changes } : {}), ...(a ? { arc: a.id } : {}), ...(adapts.length ? { adapts } : {}) }, ...(faces.length ? { faces } : {}) };
  });
  return { type, units, model };
}

// One chapter or episode: plan it from the story, or sum up what its script already says.
export async function writeSummary(sid, { id, from = 'story', instruction = '', signal } = {}) {
  const { series, all, g } = load(sid), e = g[id];
  if (!e || !['chapter', 'episode'].includes(e.type)) throw new Error('Open a chapter or episode');
  const name = (x) => speakerName(g, x) || x, what = unitName(e).toLowerCase();
  const script = e.data.script?.scenes?.length ? scriptText(e.data.script, name) : (e.data.pages || []).flatMap((p) => p.panels || []).concat((e.data.scenes || []).flatMap((s) => s.shots || [])).map((f) => [f.action, ...(f.dialogue || []).map((d) => `${name(d.speaker) || ''}: "${d.text}"`)].filter(Boolean).join(' ')).join('\n');
  const recap = from === 'script' && script;
  const src = (e.data.adapts || []).map((x) => g[x]).filter(Boolean);
  const cast = castFor(e, g, instruction), point = { track: trackOf(e.type), at: +e.data.number || 0 };
  const system = `You are the head writer of a series. ${bible(series)}
${recap ? `Summarize ${what} exactly as written below. Add nothing that is not in it.` : `${planText(e).replace(/^Summary: $/, '') ? `Improve the plan for ${what}, keeping its ideas and following the direction. ${EXPAND_RULE}` : `Plan ${what}.`} Give it its own goal, obstacle and turn. ${STORY_RULE} ${CASTING_RULE} ${ROTATION_RULE}`} Only characters from this story may be named. ${JSON_RULE}
Shape: {${PLAN_SHAPE}}`;
  const user = recap ? `${titled(e)}\n\n${script.slice(0, 60000)}` : [
    `${titled(e)}\n${planText(e)}`, instruction && `Direction: ${instruction}`,
    src.length && `ADAPTS:\n${src.map((c) => `${titled(c)}: ${gist(c, 1200)}`).join('\n')}`,
    storyContext(series, all, e), castBook(all, g, { series, ...point, first: cast }), standing(all, g, [], point), worldBook(g, { point }), mentionContext(instruction, g, { skip: cast }),
  ].filter(Boolean).join('\n\n');
  const { out, model } = await ask({ task: 'storyPlan', kind: 'summary', system, user, signal, maxTokens: 3000, ok: (o) => text(o.summary) });
  // People the author picked stay in, unless this only sums up what was written.
  const who = [...new Set([...(recap ? [] : (e.data.cast || []).filter((x) => g[x])), ...castIds(all, out.cast, point)])], changes = changesIn(all, out.changes);
  return { patch: { synopsis: text(out.summary), moments: list(out.moments), hook: text(out.hook), ...(who.length ? { cast: who } : {}), ...(changes.length || recap ? { changes } : {}) }, name: hasDefaultName(e) ? text(out.title) : '', recap: !!recap, model, base: { synopsis: e.data.synopsis || '', moments: e.data.moments || [], hook: e.data.hook || '' } };
}

// One text box outside the record sections: premise, look, an arc, a scene summary. Blank ones are written,
// filled ones are expanded. where: see shared/expand.js.
export async function writeText(sid, { where, instruction = '', signal } = {}) {
  const spec = textSpec(where); if (!spec) throw new Error('Unknown field');
  const { series, all, g } = load(sid), d = series.data || {}, base = readText(where, series, g);
  if (base === undefined) throw new Error('This was deleted');
  const now = [].concat(base).map(text).filter(Boolean), e = where.at === 'note' ? undefined : g[where.id], file = where.at === 'note' && g[where.id], lim = limitsIn(spec.len);
  const looks = ['artStyle', 'coloring', 'mangaStyle', 'animeStyle', 'negative'].filter((k) => k !== where.k && d[k]).map((k) => `${textSpec({ at: 'series', k }).label}: ${d[k]}`).join('\n');
  const arc = where.at === 'arc' && arcsOf(series).find((a) => a.id === where.arc);
  const scenes = e?.data.script?.scenes || [], at = scenes.findIndex((s) => s.id === where.scene);
  const system = `You are the head writer of an anime and manga series. ${bible(series)}
Write one field: "${spec.label}"${spec.hint ? ` (${spec.hint})` : ''}. Length: ${spec.len}${now.length && !lim.words ? ', or longer if the author already wrote more' : ''}. ${now.length ? EXPAND_RULE : 'Make it specific to this story.'} ${spec.look ? 'Describe only the drawing style, never plot or characters.' : `${STORY_RULE} ${CASTING_RULE}`} ${JSON_RULE}
Shape: ${spec.list ? '{"value":["item"]}' : '{"value":"text"}'}`;
  const user = [
    now.length && `CURRENT TEXT:\n${now.join('\n')}`, instruction && `Direction: ${instruction}`,
    looks && `LOOK:\n${looks}`,
    !spec.look && !e && d.story && `STORY SCRIPT:\n${String(d.story).slice(0, 12000)}`,
    !spec.look && !e && arcsOf(series).length && `ARCS:\n${arcText(series)}`,
    file && `This is the file "${file.name}" in the author's notes.`,
    arc && `This is arc ${arcsOf(series).indexOf(arc) + 1}, "${arc.name || 'untitled'}".`,
    e && `${titled(e)}\n${planText(e)}`, e && storyContext(series, all, e, { full: where.at === 'unit' }),
    at >= 0 && `SCENES:\n${scenes.map((s, i) => `${i + 1}. ${s.heading || 'Scene'}: ${s.summary || ''}`).join('\n')}\n\nThis is scene ${at + 1}:\n${scriptText({ scenes: [scenes[at]] }, (x) => speakerName(g, x) || x)}`,
    !spec.look && !e && !file && castBook(all, g, { series, max: 10, first: arc?.cast || [] }),
    !spec.look && (e || file ? roster(g, [], e && { track: trackOf(e.type), at: +e.data.number || 0 }) : worldBook(g)),
  ].filter(Boolean).join('\n\n');
  const read = (o) => (spec.list ? list(o.value) : text(o.value));
  const { out, model } = await ask({ task: 'records', kind: 'text', system, user, signal, maxTokens: 2500, ok: (o) => read(o).length });
  // Same length rules as record fields; the author's own longer prose sets its own limit.
  const cap = (s, old) => clip(s, lim.sentences && old ? { ...lim, sentences: Math.max(lim.sentences, sentencesIn(old).length + 2) } : lim);
  const got = read(out);
  return { value: spec.list ? got.map((x) => cap(x, '')).slice(0, Math.max(lim.items || 99, now.length)) : lim.words && now.length && now[0].split(/\s+/).length > lim.words ? got : cap(got, now[0]), base, model };
}
