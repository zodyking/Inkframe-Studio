import { readFileSync } from 'node:fs';
import { Entities, Series, Assets, uid } from '../db.mjs';
import { TYPES, fieldsOf } from '../../shared/schema.js';
import { entityBlock, sceneContext, framePrompt, refImages, optimizePrompt } from '../../shared/compile.js';
import { chat, image, safeJSON } from './providers.mjs';

const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));
const refData = (ids) => ids.map((id) => Assets.get(id)).filter((a) => a && a.mime.startsWith('image/')).map((a) => ({ mime: a.mime, b64: readFileSync(a.path).toString('base64') }));

export function framePath(e, path) {
  const [a, b] = String(path).split('.');
  const i = +a.slice(1), j = +b.slice(1);
  return e.type === 'chapter' ? e.data.pages?.[i]?.panels?.[j] : e.data.scenes?.[i]?.shots?.[j];
}
const pointOf = (e) => (e.type === 'chapter' ? { track: 'manga', at: e.data.number || 0 } : e.type === 'episode' ? { track: 'anime', at: e.data.number || 0 } : undefined);

// Build the image prompt + refs for any target. Used by preview (no spend) and generation.
export function buildImageJob(sid, { id, slot, frame, extra }) {
  const g = graphOf(sid), e = g[id], series = Series.get(sid);
  if (!e) throw new Error('Record not found');
  const s = series.data || {};
  let prompt, refs = [], aspect = '1:1';
  if (frame) {
    const f = framePath(e, frame); if (!f) throw new Error('Frame not found');
    const medium = e.type === 'chapter' ? 'manga' : 'anime';
    const scene = e.type === 'episode' ? e.data.scenes[+frame.split('.')[0].slice(1)] : null;
    prompt = framePrompt(g, { series, frame: { ...f, location: f.location || scene?.location, time: f.time || scene?.time, mood: f.mood || scene?.mood }, medium, point: pointOf(e) });
    refs = refImages(g, { ...f, location: f.location || scene?.location });
    aspect = medium === 'anime' ? '16:9' : f.aspect || '2:3';
  } else if (e.type === 'character') {
    const which = slot || 'Front';
    const look = entityBlock(e, g, { focus: 'visual' }).split('\n').slice(1).join(', ');
    const framing = { Front: 'full body, front view, neutral A-pose', 'Three-quarter': 'full body, three-quarter view', Side: 'full body, side profile view', Back: 'full body, back view', Face: 'head and shoulders portrait, front, neutral expression', Expressions: 'expression sheet, 6 head shots: neutral, happy, angry, sad, surprised, determined' }[which] || which;
    prompt = [`Character reference sheet of ${e.name}, ${framing}, plain light grey background, consistent proportions`, s.artStyle || 'anime character design, clean lineart, flat colors', look].join('\n');
    const front = (e.data.views || []).find((v) => v.slot === 'Front');
    if (front && which !== 'Front') refs = [front.asset];
    aspect = which === 'Face' ? '1:1' : which === 'Expressions' ? '3:2' : '2:3';
  } else {
    const look = entityBlock(e, g, { focus: 'visual' }).split('\n').slice(1).join(', ');
    const kind = e.type === 'location' ? `establishing shot of ${e.name}, ${e.data.kind || 'place'}, environment concept art, no characters` : e.type === 'item' ? `prop design of ${e.name}, isolated object` : `concept art of ${e.name}`;
    prompt = [kind, s.artStyle || 'anime background art, painterly', look].join('\n');
    aspect = e.type === 'location' || e.type === 'world' ? '16:9' : '1:1';
  }
  if (extra) prompt += `\n${extra}`;
  return { prompt: optimizePrompt(prompt).text, refs, aspect };
}

export async function generateFor(sid, args, signal) {
  const job = buildImageJob(sid, args);
  const prompt = args.prompt || job.prompt;
  const r = await image({ prompt, refs: refData(job.refs), aspect: job.aspect, signal });
  const asset = Assets.add(sid, { kind: 'image', mime: r.images[0].mime, buf: r.images[0].buf, name: Entities.get(args.id).name, meta: { prompt, provider: r.provider, model: r.model, target: args } });
  attach(args, asset.id);
  return { ok: true, asset: asset.id };
}

export function attach({ id, slot, frame }, assetId) {
  const e = Entities.get(id); const d = structuredClone(e.data);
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
export async function draft(sid, { id, kind, section, instruction = '', signal }) {
  const g = graphOf(sid), e = g[id], series = Series.get(sid);
  if (!e) throw new Error('Record not found');
  const bible = `Series: ${series.name}. ${series.data?.logline || ''} Tone: ${series.data?.tone || ''}`;
  let system, user, task = 'write';
  if (kind === 'section') {
    const sec = TYPES[e.type].sections.find((s) => s.id === section);
    const spec = sec.fields.filter((f) => f.t !== 'images').map((f) => f.t === 'list' ? `"${f.k}": [{${f.of.filter((s) => s.t !== 'images' && s.t !== 'unlock').map((s) => `"${s.k}"${s.opts ? `: one of ${s.opts.join('|')}` : ''}`).join(', ')}}]` : `"${f.k}": ${f.t === 'tags' ? '[strings]' : f.t === 'colors' ? '[{"hex":"#rrggbb","name":""}]' : f.t === 'ref' || f.t === 'refs' ? `name of existing ${f.ref}` : f.opts ? `one of ${f.opts.join('|')}` : 'string'}`).join(',\n');
    const related = (e.data.relations || []).map((r) => r.target).filter((x) => g[x]).slice(0, 4);
    system = `You are a senior story developer on an anime/manga series. ${bible}\nFill the "${sec.label}" section for this ${TYPES[e.type].label.toLowerCase()}. Keep everything consistent with known facts. Keep existing values unless asked; fill blanks with specific, vivid, production-usable detail. For list sections, return the complete list (existing items kept, new ones added). ${JSON_RULE}\nShape:\n{${spec}}`;
    user = `${entityBlock(e, g, { focus: 'all' })}\n\n${sceneContext(g, { cast: related.map((x) => ({ id: x })), focus: 'story' })}\n\nCurrent ${sec.label} JSON: ${JSON.stringify(Object.fromEntries(sec.fields.map((f) => [f.k, e.data[f.k]])))}\n${instruction ? 'Direction: ' + instruction : ''}`;
  } else if (kind === 'pages') {
    const cast = (e.data.cast || []).map((x) => ({ id: x }));
    system = `You are a manga storyboard artist (name/nēmu). ${bible}\nBreak the chapter into pages and panels with pacing suited to weekly manga: page-turn reveals, splash pages for big moments, 3-6 panels per page. Use character and location NAMES exactly as given. ${JSON_RULE}\nShape: {"pages":[{"layout":"1|2h|3|4|5|6|splash","panels":[{"shot":"Wide|Medium|Close-up|...","angle":"Eye level|Low angle|...","action":"what is drawn","location":"name","cast":["name"],"dialogue":[{"speaker":"name","kind":"speech|thought|caption|sfx","text":""}]}]}]}`;
    user = `Chapter ${e.data.number}: ${e.name}\nSynopsis: ${e.data.synopsis || ''}\n${instruction}\n\n${sceneContext(g, { series, cast, loc: e.data.location, focus: 'story', point: pointOf(e) })}`;
  } else if (kind === 'scenes') {
    const src = (e.data.adapts || []).map((x) => g[x]).filter(Boolean);
    const cast = [...new Set(src.flatMap((c) => (c.data.pages || []).flatMap((p) => p.panels.flatMap((f) => (f.cast || []).map((x) => x.id)))))].map((id) => ({ id }));
    system = `You are an anime series director. ${bible}\nWrite the episode as scenes and shots for a ~22 min episode${src.length ? ', adapting the source manga pages faithfully while adding motion, transitions and anime-original beats where they help' : ''}. Use NAMES exactly. ${JSON_RULE}\nShape: {"scenes":[{"location":"name","time":"","mood":"","summary":"","shots":[{"shot":"","angle":"","move":"Static|Pan|Push in|Tracking|...","duration":3,"action":"","cast":["name"],"dialogue":[{"speaker":"name","text":"","direction":"delivery note"}]}]}]}`;
    user = `Episode ${e.data.number}: ${e.name}\nSynopsis: ${e.data.synopsis || ''}\n${instruction}\n${src.map((c) => `SOURCE Chapter ${c.data.number} ${c.name}:\n` + (c.data.pages || []).map((p, i) => `P${i + 1}: ` + p.panels.map((f) => `[${f.shot || ''}] ${f.action || ''} ${(f.dialogue || []).map((d) => `${g[d.speaker]?.name || ''}: "${d.text}"`).join(' ')}`).join(' / ')).join('\n')).join('\n')}\n\n${sceneContext(g, { series, cast, focus: 'story', point: pointOf(e) })}`;
  } else throw new Error('Unknown draft');
  const r = await chat({ task, system, messages: [{ role: 'user', content: user }], json: true, signal, maxTokens: 12000 });
  const out = safeJSON(r.text.replace(/^```(json)?|```\s*$/g, ''));
  return { patch: resolveNames(sid, kind, out), model: r.model };
}

// Turn names in drafts back into ids.
function resolveNames(sid, kind, out) {
  const all = Entities.all(sid);
  const find = (type, n) => (typeof n === 'string' ? all.find((e) => e.type === type && e.name.toLowerCase() === n.toLowerCase().trim())?.id || all.find((e) => e.type === type && e.name.toLowerCase().includes(n.toLowerCase().trim()))?.id : n?.id);
  const frame = (f) => ({ id: uid(), ...f, location: find('location', f.location) || '', cast: (f.cast || []).map((n) => find('character', n)).filter(Boolean).map((id) => ({ id })), dialogue: (f.dialogue || []).map((d) => ({ id: uid(), ...d, speaker: find('character', d.speaker) || '' })) });
  if (kind === 'pages') return { pages: (out.pages || []).map((p) => ({ id: uid(), layout: p.layout || '4', panels: (p.panels || []).map(frame) })) };
  if (kind === 'scenes') return { scenes: (out.scenes || []).map((s) => ({ id: uid(), ...s, location: find('location', s.location) || '', shots: (s.shots || []).map(frame) })) };
  // section
  const fix = {};
  for (const [k, v] of Object.entries(out)) {
    if (Array.isArray(v)) fix[k] = v.map((it) => (it && typeof it === 'object' && !it.hex ? { id: it.id || uid(), ...it, ...(it.target ? { target: find('character', it.target) || it.target } : {}) } : it));
    else fix[k] = v;
  }
  for (const k of ['origin', 'parent', 'base']) if (typeof fix[k] === 'string') fix[k] = find('location', fix[k]) || '';
  for (const k of ['leader', 'owner', 'ruler']) if (typeof fix[k] === 'string') fix[k] = find('character', fix[k]) || '';
  if (fix.world && typeof fix.world === 'string') fix.world = find('world', fix.world) || '';
  if (Array.isArray(fix.affiliation)) fix.affiliation = fix.affiliation.map((n) => find('faction', n)).filter(Boolean);
  if (Array.isArray(fix.territory)) fix.territory = fix.territory.map((n) => find('location', n)).filter(Boolean);
  if (Array.isArray(fix.factions)) fix.factions = fix.factions.map((n) => find('faction', n)).filter(Boolean);
  return fix;
}

export async function quick(prompt, signal) {
  const r = await chat({ task: 'quick', messages: [{ role: 'user', content: prompt }], signal, maxTokens: 1500 });
  return r.text.trim();
}
