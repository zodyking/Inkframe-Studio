import { Entities, Series, Assets, uid } from '../db.mjs';
import { TYPES, fieldsOf, normalizeData, lenOf } from '../../shared/schema.js';
import { entityBlock, sceneContext, framePrompt, refImages, optimizePrompt } from '../../shared/compile.js';
import { chat, image, safeJSON, route, PROVIDERS } from './providers.mjs';
import { artFor, artRules, guardDraft } from '../../shared/seen.js';
import { scriptText, mediumOf, layoutFor } from '../../shared/director.js';
import { formatOf } from '../../shared/schema.js';
import { characterJob, designNotes } from '../../shared/charprompt.js';
import { itemJob } from '../../shared/itemprompt.js';
import { mentionContext } from '../../shared/mentions.js';

// Shots name only the story's own cast; anyone else is an anonymous extra.
const CAST_RULE = 'Only characters from this story may be named or listed in cast; never use characters from other works. Describe anyone else as unnamed background extras.';
const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));
const refData = (ids) => ids.map((id) => Assets.get(id)).filter((a) => a && a.mime.startsWith('image/')).map((a) => ({ mime: a.mime, b64: Assets.b64(a.id) }));
// Art the writer can look at: formats every vision model reads, under the 5 MB per-image limit.
const VISION = /^image\/(png|jpe?g|webp|gif)$/;
const visionData = (list) => list.map((x) => ({ ...x, data: refData([x.asset])[0] })).filter((x) => x.data && VISION.test(x.data.mime) && x.data.b64.length < 5e6);

export function framePath(e, path) {
  const [a, b] = String(path).split('.');
  const i = +a.slice(1), j = +b.slice(1);
  return e.type === 'chapter' ? e.data.pages?.[i]?.panels?.[j] : e.data.scenes?.[i]?.shots?.[j];
}
const pointOf = (e) => (e.type === 'chapter' ? { track: 'manga', at: e.data.number || 0 } : e.type === 'episode' ? { track: 'anime', at: e.data.number || 0 } : undefined);

// Build the image prompt + refs for any target. Used by preview (no spend) and generation.
export function buildImageJob(sid, { id, slot, frame, extra, part, brief, notes }) {
  const g = graphOf(sid), e = g[id], series = Series.get(sid);
  if (!e) throw new Error('Record not found');
  const s = series.data || {};
  let prompt, refs = [], aspect = '1:1', transparent = false;
  if (frame) {
    const f = framePath(e, frame); if (!f) throw new Error('Frame not found');
    const medium = e.type === 'chapter' ? 'manga' : 'anime';
    const scene = e.type === 'episode' ? e.data.scenes[+frame.split('.')[0].slice(1)] : null;
    const fmt = formatOf(medium, e.data.format);
    prompt = framePrompt(g, { series, frame: { ...f, location: f.location || scene?.location, time: f.time || scene?.time, mood: f.mood || scene?.mood }, medium, color: !!fmt.color, point: pointOf(e) });
    refs = refImages(g, { ...f, location: f.location || scene?.location });
    aspect = medium === 'anime' ? '16:9' : f.aspect || (fmt.vertical ? '3:4' : '2:3');
  } else if (e.type === 'character') {
    ({ prompt, refs, aspect, transparent } = characterJob(e, g, series, { slot, part, brief, notes }));
  } else if (e.type === 'item') {
    ({ prompt, refs, aspect, transparent } = itemJob(e, g, series, { brief, notes }));
  } else {
    const look = entityBlock(e, g, { focus: 'visual' }).split('\n').slice(1).join(', ');
    const kind = e.type === 'location' ? `establishing shot of ${e.name}, ${e.data.kind || 'place'}, environment concept art, no characters` : e.type === 'item' ? `prop design of ${e.name}, isolated object` : `concept art of ${e.name}`;
    prompt = [kind, s.artStyle || 'anime background art, painterly', look].join('\n');
    aspect = e.type === 'location' || e.type === 'world' ? '16:9' : '1:1';
  }
  if (extra) prompt += `\n${extra}`;
  if (notes && e.type !== 'character' && e.type !== 'item') prompt += `\n${designNotes(notes)}`;
  return { prompt: optimizePrompt(prompt).text, refs, aspect, transparent };
}

export async function generateFor(sid, args, signal, task = 'image') {
  const job = buildImageJob(sid, args);
  const prompt = args.prompt || job.prompt;
  const r = await image({ task, prompt, refs: refData(job.refs), aspect: job.aspect, transparent: job.transparent, signal });
  const asset = Assets.add(sid, { kind: 'image', mime: r.images[0].mime, buf: r.images[0].buf, name: Entities.get(args.id).name, meta: { prompt, provider: r.provider, model: r.model, target: args } });
  attach(args, asset.id);
  return { ok: true, asset: asset.id };
}

export function attach({ id, slot, frame, part }, assetId) {
  const e = Entities.get(id); const d = structuredClone(e.data);
  if (part) return; // list item images are placed by the editor, which holds the unsaved list
  if (frame) { const f = framePath({ ...e, data: d }, frame); f.image = assetId; f.takes = [...(f.takes || []), assetId].slice(-12); }
  else if (e.type === 'character') {
    const slotName = slot || 'Front';
    d.views = (d.views || []).filter((v) => v.slot !== slotName);
    d.views.push({ slot: slotName, asset: assetId });
  } else d.images = [...(d.images || []), { asset: assetId }];
  Entities.update(id, { data: d }, { source: 'ai' });
}

const JSON_RULE = 'Reply with JSON only. No commentary.';

// Drafts: AI writes structured content for review. Returns a patch; nothing is saved here.
export async function draft(sid, { id, kind, section, instruction = '', revise, scope, art, signal }) {
  const g = graphOf(sid), series = Series.get(sid);
  let e = g[id];
  if (!e) throw new Error('Record not found');
  const bible = `Series: ${series.name}. ${series.data?.logline || ''} Tone: ${series.data?.tone || ''}`;
  let system, user, task = 'write', sec, shown = [], seen = false, rt;
  if (kind === 'section') {
    sec = TYPES[e.type].sections.find((s) => s.id === section);
    if (!sec) throw new Error('Unknown section');
    // The writer looks at the record's art (and likeness photo) and describes it instead of inventing.
    // art: views just made in the editor and not saved yet ([{ slot, asset }]).
    if (Array.isArray(art) && art.length) e = { ...e, data: { ...e.data, [e.type === 'character' ? 'views' : 'images']: art.filter((x) => x?.asset) } };
    rt = await route(task);
    shown = visionData(artFor(e, sec));
    seen = !!rt && PROVIDERS[rt.provider]?.kind !== 'chatgpt' && shown.length > 0;
    const L = (k, f) => { const n = lenOf(e.type, k, f); return n ? ` (${n})` : ''; };
    const sub = (f, x) => `"${x.k}": ${x.opts ? `one of ${x.opts.join('|')}` : x.t === 'colors' ? '[{"hex":"#rrggbb","name":""}]' : x.t === 'ref' ? `name of existing ${x.ref}` : `string${L(`${f.k}.${x.k}`, x)}`}`;
    const spec = sec.fields.filter((f) => f.t !== 'images').map((f) => f.t === 'list' ? `"${f.k}": [{${f.of.filter((x) => x.t !== 'images' && x.t !== 'unlock').map((x) => sub(f, x)).join(', ')}}]` : `"${f.k}": ${f.t === 'tags' ? `[strings]${L(f.k, f)}` : f.t === 'colors' ? `[{"hex":"#rrggbb","name":""}]${L(f.k, f)}` : f.t === 'ref' || f.t === 'refs' ? `name of existing ${f.ref}` : f.opts ? `one of ${f.opts.join('|')}` : `string${L(f.k, f)}`}`).join(',\n');
    const related = (e.data.relations || []).map((r) => r.target).filter((x) => g[x]).slice(0, 4);
    system = `You are a senior story developer on an anime/manga series. ${bible}\nFill the "${sec.label}" section for this ${TYPES[e.type].label.toLowerCase()}. Keep everything consistent with known facts. Keep existing values unless asked; fill blanks with specific, production-usable detail. Respect the length given for each field: short fields get a word or two, never a sentence; only prose fields get sentences. For list sections, return the complete list (existing items kept, new ones added). ${JSON_RULE}${sec.fields.some((f) => f.k === 'relations') ? ' In relations, kind is what that character is to this one (their father → "Father").' : ''}\n${artRules(e, sec, shown, { seen })}\nShape:\n{${spec}}`;
    user = `${entityBlock(e, g, { focus: 'all' })}\n\n${sceneContext(g, { cast: related.map((x) => ({ id: x })), focus: 'story' })}\n\nCurrent ${sec.label} JSON: ${JSON.stringify(Object.fromEntries(sec.fields.map((f) => [f.k, e.data[f.k]])))}\n${instruction ? 'Direction: ' + instruction : ''}`;
  } else if (kind === 'script') {
    const medium = mediumOf(e);
    const src = (e.data.adapts || []).map((x) => g[x]).filter(Boolean);
    const cast = (e.data.cast || []).map((x) => ({ id: x }));
    const cur = e.data.script?.scenes || [];
    const scoped = Number.isInteger(scope) && cur[scope];
    const target = medium === 'manga' ? `about ${e.data.targetPages || 18} manga pages` : `a ${e.data.targetMinutes || 22} minute episode`;
    system = `You are the head writer of an ${medium} series. ${bible}\n${scoped ? `Rewrite ONLY scene ${scope + 1} of the script below, keeping it consistent with the scenes around it.` : cur.length && revise ? 'Revise the script below. Keep everything the direction does not ask to change.' : `Write the full script for ${target}.`} Scenes have a heading, a location, time of day, a one-line summary and ordered beats. Beat kinds: action (what we see), line (spoken), thought, caption (narration), sfx, music (score cue), transition. Lines need a speaker and may have a delivery direction. Use character and location NAMES exactly as given. ${CAST_RULE} Respect world rules and what each character knows at this point. ${JSON_RULE}\nShape: {"scenes":[{"heading":"","location":"name","time":"","summary":"","beats":[{"kind":"action|line|thought|caption|sfx|music|transition","speaker":"name","text":"","direction":""}]}]}`;
    user = `${medium === 'manga' ? 'Chapter' : 'Episode'} ${e.data.number}: ${e.name}\nPremise: ${e.data.synopsis || ''}\n${instruction ? 'Direction: ' + instruction : ''}\n${src.map((c) => `SOURCE Chapter ${c.data.number} ${c.name}:\n` + (c.data.script?.scenes?.length ? scriptText(c.data.script, (x) => g[x]?.name || x) : c.data.synopsis || '')).join('\n')}\n${cur.length ? `CURRENT SCRIPT:\n${JSON.stringify({ scenes: cur.map(strip) })}` : ''}\n\n${sceneContext(g, { series, cast, loc: e.data.location, focus: 'story', point: pointOf(e) })}`;
  } else if (kind === 'pages') {
    const cast = (e.data.cast || []).map((x) => ({ id: x }));
    const fmt = formatOf('manga', e.data.format);
    const cur = e.data.pages || [];
    const scoped = Number.isInteger(scope) && cur[scope];
    const script = e.data.script?.scenes?.length ? scriptText(e.data.script, (x) => g[x]?.name || x) : '';
    system = `You are a manga storyboard artist (name/nēmu). ${bible}\n${scoped ? `Redo ONLY page ${scope + 1}; return {"pages":[that one page]}.` : cur.length && revise ? 'Revise the storyboard below; keep pages the direction does not touch.' : script ? 'Break the SCRIPT into pages and panels. Every beat must land on a panel; do not add story.' : 'Break the chapter into pages and panels.'} Pacing for ${fmt.label.toLowerCase()}: ${fmt.vertical ? 'one panel per row, generous vertical spacing, cliffhanger at the bottom of each scroll' : 'page-turn reveals on odd→even turns, splash pages for big moments, 3-6 panels per page'}. Use character and location NAMES exactly as given. ${CAST_RULE} ${JSON_RULE}\nShape: {"pages":[{"layout":"1|2h|3|4|5|6|splash","panels":[{"shot":"Wide|Medium|Close-up|...","angle":"Eye level|Low angle|...","action":"what is drawn","location":"name","cast":["name"],"dialogue":[{"speaker":"name","kind":"speech|thought|caption|sfx","text":""}]}]}]}`;
    user = `Chapter ${e.data.number}: ${e.name}\nSynopsis: ${e.data.synopsis || ''}\n${instruction ? 'Direction: ' + instruction : ''}\n${script ? `SCRIPT:\n${script}\n` : ''}${cur.length && (revise || scoped) ? `CURRENT STORYBOARD:\n${JSON.stringify({ pages: (scoped ? [cur[scope]] : cur).map(strip) })}\n` : ''}\n${sceneContext(g, { series, cast, loc: e.data.location, focus: 'story', point: pointOf(e) })}`;
  } else if (kind === 'scenes') {
    const src = (e.data.adapts || []).map((x) => g[x]).filter(Boolean);
    const cur = e.data.scenes || [];
    const scoped = Number.isInteger(scope) && cur[scope];
    const script = e.data.script?.scenes?.length ? scriptText(e.data.script, (x) => g[x]?.name || x) : '';
    const castIds = new Set([...src.flatMap((c) => (c.data.pages || []).flatMap((p) => p.panels.flatMap((f) => (f.cast || []).map((x) => x.id)))), ...(e.data.script?.scenes || []).flatMap((s) => (s.beats || []).map((b) => b.speaker)).filter((x) => g[x])]);
    const cast = [...castIds].map((id) => ({ id }));
    const fmt = formatOf('anime', e.data.format);
    system = `You are an anime series director. ${bible}\n${CAST_RULE} ${scoped ? `Redo ONLY scene ${scope + 1}; return {"scenes":[that one scene]}.` : cur.length && revise ? 'Revise the shot list below; keep what the direction does not touch.' : script ? 'Break the SCRIPT into scenes and shots. Every line of dialogue must sit on a shot long enough to speak it (about 2.6 words per second).' : `Write the episode as scenes and shots for a ~${e.data.targetMinutes || 22} min episode${src.length ? ', adapting the source manga pages faithfully while adding motion, transitions and anime-original beats where they help' : ''}.`} Delivery format: ${fmt.label} (${fmt.note}). ${fmt.picture === 'key' ? 'Mark shots that need real animation with "key": true; keep the rest as held stills with camera moves.' : ''} Use NAMES exactly. ${JSON_RULE}\nShape: {"scenes":[{"location":"name","time":"","mood":"","summary":"","shots":[{"shot":"","angle":"","move":"Static|Pan|Push in|Tracking|...","duration":3,"key":false,"action":"","cast":["name"],"dialogue":[{"speaker":"name","text":"","direction":"delivery note"}]}]}]}`;
    user = `Episode ${e.data.number}: ${e.name}\nSynopsis: ${e.data.synopsis || ''}\n${instruction ? 'Direction: ' + instruction : ''}\n${script ? `SCRIPT:\n${script}\n` : src.map((c) => `SOURCE Chapter ${c.data.number} ${c.name}:\n` + (c.data.pages || []).map((p, i) => `P${i + 1}: ` + p.panels.map((f) => `[${f.shot || ''}] ${f.action || ''} ${(f.dialogue || []).map((d) => `${g[d.speaker]?.name || ''}: "${d.text}"`).join(' ')}`).join(' / ')).join('\n')).join('\n')}\n${cur.length && (revise || scoped) ? `CURRENT SHOTS:\n${JSON.stringify({ scenes: (scoped ? [cur[scope]] : cur).map(strip) })}\n` : ''}\n${sceneContext(g, { series, cast, focus: 'story', point: pointOf(e) })}`;
  } else throw new Error('Unknown draft');
  // Records named in the direction (inserted with "/") ride along as context.
  const refs = mentionContext([instruction, kind === 'section' ? '' : e.data.synopsis], g, { skip: [e.id, ...(e.data.cast || [])], point: pointOf(e) });
  if (refs) user += `\n\n${refs}`;
  const ask = (imgs) => chat({ task, ...(rt || {}), system, messages: [{ role: 'user', content: user, ...(imgs ? { images: shown.map((x) => `data:${x.data.mime};base64,${x.data.b64}`) } : {}) }], json: true, signal, maxTokens: 12000 });
  let r;
  try { r = await ask(seen); }
  catch (err) {
    // Text-only model: retry blind, so the art rules keep pictured details untouched.
    if (!seen || err.code === 'no_provider' || signal?.aborted) throw err;
    seen = false;
    system = system.replace(artRules(e, sec, shown, { seen: true }), artRules(e, sec, shown, { seen: false }));
    r = await ask(false);
  }
  const out = safeJSON(r.text.replace(/^```(json)?|```\s*$/g, ''));
  let patch = resolveNames(sid, kind, out, e.type);
  if (sec) patch = guardDraft(e, sec, patch, { seen });
  return { patch, model: r.model, seen, scope: Number.isInteger(scope) ? scope : undefined };
}

// Names instead of ids, no media, for compact prompts.
const strip = (x) => JSON.parse(JSON.stringify(x, (k, v) => (['id', 'image', 'video', 'audio', 'takes', 'prompt'].includes(k) ? undefined : v)));

// Turn names in drafts back into ids.
function resolveNames(sid, kind, out, type) {
  const all = Entities.all(sid);
  const find = (type, n) => (typeof n === 'string' ? all.find((e) => e.type === type && e.name.toLowerCase() === n.toLowerCase().trim())?.id || all.find((e) => e.type === type && e.name.toLowerCase().includes(n.toLowerCase().trim()))?.id : n?.id);
  const frame = (f) => ({ id: uid(), ...f, location: find('location', f.location) || '', cast: (f.cast || []).map((n) => find('character', n)).filter(Boolean).map((id) => ({ id })), dialogue: (f.dialogue || []).map((d) => ({ id: uid(), ...d, speaker: find('character', d.speaker) || '' })) });
  if (kind === 'script') return { script: { scenes: (out.scenes || []).map((sc) => ({ id: uid(), heading: sc.heading || '', location: find('location', sc.location) || '', time: sc.time || '', summary: sc.summary || '', beats: (sc.beats || []).map((b) => ({ id: uid(), kind: b.kind || 'action', text: b.text || '', ...(b.speaker ? { speaker: find('character', b.speaker) || '' } : {}), ...(b.direction ? { direction: b.direction } : {}) })) })) } };
  if (kind === 'pages') return { pages: (out.pages || []).map((p) => { const panels = (p.panels || []).map(frame); return { id: uid(), layout: p.layout || layoutFor(panels.length), panels }; }) };
  if (kind === 'scenes') return { scenes: (out.scenes || []).map((s) => ({ id: uid(), ...s, location: find('location', s.location) || '', shots: (s.shots || []).map(frame) })) };
  // section
  const fix = {};
  for (const [k, v] of Object.entries(out && typeof out === 'object' && !Array.isArray(out) ? out : {})) {
    if (Array.isArray(v)) fix[k] = v.map((it) => (it && typeof it === 'object' && !it.hex ? { id: it.id || uid(), ...it, ...(it.target ? { target: find('character', it.target) || it.target } : {}) } : it));
    else fix[k] = v;
  }
  for (const k of ['origin', 'parent', 'base']) if (typeof fix[k] === 'string') fix[k] = find('location', fix[k]) || '';
  for (const k of ['leader', 'owner', 'ruler']) if (typeof fix[k] === 'string') fix[k] = find('character', fix[k]) || '';
  if (fix.world && typeof fix.world === 'string') fix.world = find('world', fix.world) || '';
  // Unknown affiliations stay as names; the editor creates them when the draft is applied.
  if (fix.affiliation != null) fix.affiliation = [].concat(fix.affiliation).map((n) => find('faction', n) || (typeof n === 'string' ? n.trim() : '')).filter(Boolean);
  if (fix.territory != null) fix.territory = [].concat(fix.territory).map((n) => find('location', n)).filter(Boolean);
  if (fix.factions != null) fix.factions = [].concat(fix.factions).map((n) => find('faction', n) || (typeof n === 'string' ? n.trim() : '')).filter(Boolean);
  const { name, ...rest } = fix;
  return { ...normalizeData(type, rest), ...(typeof name === 'string' && name.trim() ? { name: name.trim() } : {}) };
}

export async function quick(prompt, signal) {
  const r = await chat({ task: 'quick', messages: [{ role: 'user', content: prompt }], signal, maxTokens: 1500 });
  return r.text.trim();
}
