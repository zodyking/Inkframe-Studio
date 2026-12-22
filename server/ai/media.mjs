import { Entities, Series, Assets, uid } from '../db.mjs';
import { COLOR_SHAPE } from '../../shared/palette.js';
import { TYPES, fieldsOf, normalizeData, lenOf, isEmpty } from '../../shared/schema.js';
import { entityBlock, sceneContext, framePrompt, reletter, optimizePrompt } from '../../shared/compile.js';
import { chat, image, safeJSON, route, PROVIDERS, tuning } from './providers.mjs';
import { overlong, fitPatch } from '../../shared/fit.js';
import { artFor, artRules, guardDraft } from '../../shared/seen.js';
import { scriptText, mediumOf, layoutFor, frames, frameAspect } from '../../shared/director.js';
import { formatOf } from '../../shared/schema.js';
import { planOf } from '../../shared/budget.js';
import { relationChoices } from '../../shared/relations.js';
import { characterJob, designNotes } from '../../shared/charprompt.js';
import { itemJob, uniformJob } from '../../shared/itemprompt.js';
import { wardrobeText, WARDROBE_RULE, dutyUniform, givenTo, rankChoices, rankKeys } from '../../shared/uniforms.js';
import { traitRule } from '../../shared/kin.js';
import { mentionContext } from '../../shared/mentions.js';
import { labelledRefs, gridPrompt } from '../../shared/shots.js';
import { EXPAND_RULE, keepWritten, stampOf } from '../../shared/expand.js';
import { bible as bibleOf, storyContext, castFor, roster, planText, STORY_RULE } from '../../shared/story.js';
import { cutGrid } from './grid.mjs';
import { learn, imageKey } from './costs.mjs';

// Shots name only the story's own cast; anyone else is an anonymous extra.
const CAST_RULE = 'Only characters from this story may be named or listed in cast; never use characters from other works. Describe anyone else as unnamed background extras.';
const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));
// Accepts asset ids or { asset, note } pairs.
const refData = (list) => list.map((x) => ({ a: Assets.get(x?.asset || x), note: x?.note })).filter(({ a }) => a && a.mime.startsWith('image/')).map(({ a, note }) => ({ mime: a.mime, b64: Assets.b64(a.id), ...(note ? { note } : {}) }));
// Art the writer can look at: formats every vision model reads, under the 5 MB per-image limit.
const VISION = /^image\/(png|jpe?g|webp|gif)$/;
const visionData = (list) => list.map((x) => ({ ...x, data: refData([x.asset])[0] })).filter((x) => x.data && VISION.test(x.data.mime) && x.data.b64.length < 5e6);

// A frame by id when known (shots move while the AI works), else by address. A deleted frame gives nothing.
export function framePath(e, path, id) {
  if (id) return frames(e).find((x) => x.f.id === id)?.f;
  const [a, b] = String(path).split('.');
  const i = +a.slice(1), j = +b.slice(1);
  return e.type === 'chapter' ? e.data.pages?.[i]?.panels?.[j] : e.data.scenes?.[i]?.shots?.[j];
}
const pointOf = (e) => (e.type === 'chapter' ? { track: 'manga', at: e.data.number || 0 } : e.type === 'episode' ? { track: 'anime', at: e.data.number || 0 } : undefined);

// The scene's first finished drawing other than this shot, kept as its reference for light and color.
const sceneAnchor = (scene, f) => scene?.shots?.find((x) => x.image && x.id !== f.id && !x.bank)?.image;

// Build the image prompt + refs for any target. Used by preview (no spend) and generation.
export function buildImageJob(sid, { id, slot, frame, frameId, extra, part, brief, notes, outfit }) {
  const g = graphOf(sid), e = g[id], series = Series.get(sid);
  if (!e) throw new Error('Record not found');
  const s = series.data || {};
  let prompt, refs = [], aspect = '1:1', transparent = false;
  if (frame) {
    const f = framePath(e, frame, frameId); if (!f) throw new Error('Frame not found');
    const medium = e.type === 'chapter' ? 'manga' : 'anime';
    const scene = e.type === 'episode' ? e.data.scenes.find((x) => (x.shots || []).includes(f)) : null;
    const fmt = formatOf(medium, e.data.format);
    prompt = framePrompt(g, { series, frame: { ...f, location: f.location || scene?.location, time: f.time || scene?.time, mood: f.mood || scene?.mood }, medium, color: !!fmt.color, point: pointOf(e) });
    refs = labelledRefs(g, [{ ...f, location: f.location || scene?.location }], { before: medium === 'anime' ? sceneAnchor(scene, f) : null, point: pointOf(e) });
    aspect = frameAspect(e, f);
  } else if (e.type === 'character') {
    ({ prompt, refs, aspect, transparent } = characterJob(e, g, series, { slot, part, brief, notes, outfit }));
  } else if (e.type === 'uniform') {
    ({ prompt, refs, aspect, transparent } = uniformJob(e, g, series, { brief, notes }));
  } else if (e.type === 'item') {
    ({ prompt, refs, aspect, transparent } = itemJob(e, g, series, { brief, notes }));
  } else {
    const look = entityBlock(e, g, { focus: 'visual' }).split('\n').slice(1).join(', ');
    const kind = e.type === 'location' ? `establishing shot of ${e.name}, ${e.data.kind || 'place'}, environment concept art, no characters` : e.type === 'item' ? `prop design of ${e.name}, isolated object` : `concept art of ${e.name}`;
    prompt = [kind, s.artStyle || 'anime background art, painterly', look].join('\n');
    aspect = e.type === 'location' || e.type === 'world' ? '16:9' : '1:1';
  }
  if (extra) prompt += `\n${extra}`;
  if (notes && !['character', 'item', 'uniform'].includes(e.type)) prompt += `\n${designNotes(notes)}`;
  return { prompt: optimizePrompt(prompt).text, refs, aspect, transparent };
}

const imageTask = (e, args) => args.frame ? (e?.type === 'chapter' ? 'imagePanel' : 'imageShot') : args.part || ['item', 'uniform'].includes(e?.type) ? 'imageItem' : e?.type === 'character' ? 'imageChar' : 'imageWorld';
export async function generateFor(sid, args, signal, task) {
  task ||= imageTask(Entities.get(args.id), args);
  const frameId = args.frame && (args.frameId || framePath(Entities.get(args.id), args.frame)?.id);
  const job = buildImageJob(sid, args);
  const e = Entities.get(args.id);
  const own = args.frame && e.type === 'chapter' ? reletter(graphOf(sid), framePath(e, args.frame, frameId), args.prompt) : args.prompt;
  const prompt = own || job.prompt;
  const r = await image({ task, prompt, refs: refData(job.refs), aspect: job.aspect, transparent: job.transparent, signal });
  learn(imageKey(r.model), 1, r.cost);
  const asset = Assets.add(sid, { kind: 'image', mime: r.images[0].mime, buf: r.images[0].buf, name: Entities.get(args.id).name, meta: { prompt, provider: r.provider, model: r.model, target: args } });
  attach({ ...args, frameId }, asset.id);
  return { ok: true, asset: asset.id, cost: r.cost };
}

// Draw up to four shots in one picture, cut it apart and file each piece with its shot.
export async function generateGrid(sid, { id, shots, aspect }, signal, task) {
  const g = graphOf(sid), e = g[id], series = Series.get(sid), medium = mediumOf(e);
  const sceneOf = (f) => (e.type === 'episode' ? e.data.scenes.find((s) => (s.shots || []).includes(f)) : null);
  const list = shots.map(({ path, frameId }) => { const f = framePath(e, path, frameId), sc = sceneOf(f); return { ...f, location: f.location || sc?.location, time: f.time || sc?.time, mood: f.mood || sc?.mood }; });
  const prompt = gridPrompt(g, { series, list, medium, color: !!formatOf(medium, e.data.format).color, point: pointOf(e) });
  const refs = labelledRefs(g, list, { before: medium === 'anime' ? sceneAnchor(sceneOf(framePath(e, shots[0].path, shots[0].frameId)), list[0]) : null, point: pointOf(e) });
  const r = await image({ task, prompt, refs: refData(refs), aspect, resolution: '2K', signal });
  learn(imageKey(r.model, '2K'), 1, r.cost);
  let cells;
  try { cells = cutGrid(r.images[0], aspect); } catch (err) { throw Object.assign(err, { code: 'grid', cost: r.cost }); }
  shots.forEach(({ path, frameId }, i) => {
    const asset = Assets.add(sid, { kind: 'image', mime: 'image/png', buf: cells[i], name: `${e.name} ${path}`, meta: { prompt, provider: r.provider, model: r.model, grid: i + 1, target: { id, frame: path } } });
    attach({ id, frame: path, frameId }, asset.id);
  });
  return { ok: true, cost: r.cost };
}

export function attach({ id, slot, frame, frameId, part }, assetId) {
  const e = Entities.get(id); if (!e) return; const d = structuredClone(e.data);
  if (part) return; // list item images are placed by the editor, which holds the unsaved list
  if (frame) { const f = framePath({ ...e, data: d }, frame, frameId); if (!f) return; f.image = assetId; f.takes = [...(f.takes || []), assetId].slice(-12); }
  else if (e.type === 'character') {
    const slotName = slot || 'Front';
    d.views = (d.views || []).filter((v) => v.slot !== slotName);
    d.views.push({ slot: slotName, asset: assetId });
  } else d.images = [...(d.images || []), { asset: assetId }];
  Entities.update(id, { data: d }, { source: 'ai' });
}

const relationWords = (gender) => [...new Set(relationChoices(gender).map((x) => x.word))];
const JSON_RULE = 'Reply with JSON only. No commentary.';

// Drafts: AI writes structured content for review. Returns a patch; nothing is saved here.
// only: just these fields of the section. tidy: also shorten existing short fields that run over.
export async function draft(sid, { id, kind, section, only, tidy = true, instruction = '', revise, scope, part, art, signal, onStep }) {
  const g = graphOf(sid), series = Series.get(sid);
  let e = g[id];
  if (!e) throw new Error('Record not found');
  const bible = bibleOf(series);
  const units = Object.values(g).filter((x) => x.type === e.type), who = ['chapter', 'episode'].includes(e.type) ? castFor(e, g, instruction) : [];
  let system, user, task = 'write', sec, shown = [], seen = false, rt;
  const asked = !!instruction.trim(), one = only?.length === 1 && !isEmpty(e.data[only[0]]);
  // What is on the record now, so the app can tell later whether the user changed it meanwhile.
  const list = { script: e.data.script?.scenes, pages: e.data.pages, scenes: e.data.scenes }[kind] || [];
  // part: the scene or page by id, which holds even if it moved while this waited in line.
  if (part) { scope = list.findIndex((x) => x.id === part); if (scope < 0) throw new Error('That part was deleted'); }
  const scopeId = Number.isInteger(scope) ? list[scope]?.id : undefined;
  let base = kind === 'section' ? undefined : stampOf(Number.isInteger(scope) ? list[scope] : list);
  const grow = asked ? '' : ` No direction was given. ${EXPAND_RULE}`;
  if (kind === 'section') {
    // Several sections in one request: "core+mind".
    const parts = String(section).split('+').map((id) => TYPES[e.type].sections.find((s) => s.id === id));
    if (parts.some((s) => !s)) throw new Error('Unknown section');
    sec = parts.length === 1 ? parts[0] : { id: parts[0].id, label: parts.map((s) => s.label).join(', '), fields: parts.flatMap((s) => s.fields) };
    if (only) sec = { ...sec, fields: sec.fields.filter((f) => only.includes(f.k)) };
    // The writer looks at the record's art (and likeness photo) and describes it instead of inventing.
    // art: views just made in the editor and not saved yet ([{ slot, asset }]).
    if (Array.isArray(art) && art.length) e = { ...e, data: { ...e.data, [e.type === 'character' ? 'views' : 'images']: art.filter((x) => x?.asset) } };
    task = 'records';
    rt = await route(task);
    shown = visionData(artFor(e, sec));
    seen = !!rt && PROVIDERS[rt.provider]?.kind !== 'chatgpt' && shown.length > 0;
    const L = (k, f) => { const n = lenOf(e.type, k, f); return n ? ` (${n})` : ''; };
    const sub = (f, x) => `"${x.k}": ${x.opts ? `one of ${(x.k === 'is' ? relationWords(e.data.gender) : x.opts).join('|')}` : x.t === 'colors' ? '[{"hex":"#rrggbb","name":""}]' : x.t === 'ref' ? `name of existing ${x.ref}` : `string${L(`${f.k}.${x.k}`, x)}`}`;
    const spec = sec.fields.filter((f) => f.t !== 'images' && !f.manual).map((f) => f.t === 'list' ? `"${f.k}": [{${f.of.filter((x) => x.t !== 'images' && x.t !== 'unlock' && !x.manual).map((x) => sub(f, x)).join(', ')}}]${e.data[f.k]?.length ? '' : L(f.k, f)}` : `"${f.k}": ${f.t === 'tags' ? `[strings]${L(f.k, f)}` : f.parts ? COLOR_SHAPE : f.t === 'colors' ? `[{"hex":"#rrggbb","name":""}]${L(f.k, f)}` : f.t === 'ref' || f.t === 'refs' ? `name of existing ${f.ref}, or empty` : f.opts ? `one of ${f.opts.join('|')}` : `string${L(f.k, f)}`}`).join(',\n');
    // Uniforms are designed once in the Codex: the writer adds a character's other clothes, never another version of one.
    const uniform = e.type === 'character' && sec.fields.some((f) => f.k === 'outfits' || f.k === 'concept') && dutyUniform(e, g);
    const wears = uniform ? `\n${e.name} already has the "${uniform.name}" uniform, listed under Uniform. Never redesign it${sec.fields.some((f) => f.k === 'outfits') ? ' or list it as an outfit; outfits are their other clothes' : ''}.` : '';
    const kin = e.type === 'character' && sec.fields.some((f) => ['hair', 'eyes', 'skin', 'face', 'marks', 'build', 'concept', 'palette'].includes(f.k)) ? traitRule(e, g) : '';
    const rankNames = sec.fields.some((f) => f.ranks) ? `\nExisting ranks: ${rankChoices(g, e.data.factions).map((r) => `${r.name} (${r.from})`).slice(0, 60).join('; ') || 'none'}. In "ranks", use only these names, without the part in brackets.` : '';
    const related = (e.data.relations || []).map((r) => r.target).filter((x) => g[x]).slice(0, 4);
    system = `You are a senior story developer on an anime/manga series. ${bible}\nFill the "${sec.label}" section for this ${TYPES[e.type].label.toLowerCase()}. Keep everything consistent with known facts. ${EXPAND_RULE} Change more than that only where the direction asks. Fill blanks with specific, production-usable detail. Respect the length given for each field: short fields get a word or two, never a sentence; only prose fields get sentences. For list sections, return the complete list (existing items kept with their "id" and built on, new ones added). ${JSON_RULE}${sec.fields.some((f) => f.k === 'relations') ? ` In relations, "is" says what ${e.name} is to target, never the reverse: if ${e.name} is the child of Mark, target is Mark and "is" is the word for child. Use only the listed characters, at most one entry each unless two truly apply.` : ''}\n${artRules(e, sec, shown, { seen, asked: one })}${wears}${kin ? `\n${kin}${asked ? ' Break this only if the direction says so outright.' : ''}` : ''}${rankNames}\nShape:\n{${spec}}`;
    // Links only work with records that exist, so the writer sees which ones do.
    const wants = new Set(sec.fields.flatMap((f) => (f.manual ? [] : [f.ref, ...(f.of || []).map((x) => x.ref)])).filter(Boolean));
    const roster = [...wants].map((t) => {
      const names = Object.values(g).filter((x) => x.type === t && x.id !== e.id).slice(0, 60).map((x) => (t === 'character' ? `${x.name}${[x.data.gender, x.data.age, x.data.role, x.data.occupation].filter(Boolean).length ? ` (${[x.data.gender, x.data.age, x.data.role, x.data.occupation].filter(Boolean).join(', ')})` : ''}` : x.name));
      return `Existing ${TYPES[t].plural.toLowerCase()}: ${names.join('; ') || 'none'}`;
    }).join('\n');
    user = `${entityBlock(e, g, { focus: 'all' })}${roster ? `\n\n${roster}` : ''}\n\n${sceneContext(g, { cast: related.map((x) => ({ id: x })), focus: 'story' })}\n\nCurrent ${sec.label} JSON: ${JSON.stringify(Object.fromEntries(sec.fields.map((f) => [f.k, e.data[f.k]])))}\n${instruction ? 'Direction: ' + instruction : ''}`;
  } else if (kind === 'script') {
    const medium = mediumOf(e);
    const src = (e.data.adapts || []).map((x) => g[x]).filter(Boolean);
    const cast = who.map((x) => ({ id: x }));
    const cur = e.data.script?.scenes || [];
    const scoped = Number.isInteger(scope) && cur[scope];
    const target = medium === 'manga' ? `about ${e.data.targetPages || 18} manga pages` : `a ${e.data.targetMinutes || 22} minute episode`;
    task = scoped || (cur.length && revise) ? 'scriptRevise' : 'scriptScenes';
    system = `You are the head writer of an ${medium} series. ${bible}\n${scoped ? `Rewrite ONLY scene ${scope + 1} of the script below, keeping it consistent with the scenes around it.` : cur.length && revise ? `Revise the script below. Keep everything the direction does not ask to change.${grow}` : `Write the full script for ${target}.${cur.some((s) => s.summary || s.beats?.some((b) => b.text)) ? " CURRENT SCRIPT is the author's own draft: keep its events and best lines, and develop them." : ''}`} Scenes have a heading, a location, time of day, a one-line summary and ordered beats. Beat kinds: action (what we see), line (spoken), thought, caption (narration), sfx, music (score cue), transition. Lines need a speaker and may have a delivery direction. Use character and location NAMES exactly as given. ${CAST_RULE} ${STORY_RULE} Respect world rules and what each character knows at this point. ${JSON_RULE}\nShape: {"scenes":[{"heading":"","location":"name","time":"","summary":"","beats":[{"kind":"action|line|thought|caption|sfx|music|transition","speaker":"name","text":"","direction":""}]}]}`;
    const place = (full) => storyContext(series, units, e, { full });
    const write = (story) => `${medium === 'manga' ? 'Chapter' : 'Episode'} ${e.data.number}: ${e.name}\n${planText(e)}\n\n${story}\n${instruction ? 'Direction: ' + instruction : ''}\n${src.map((c) => `SOURCE Chapter ${c.data.number} ${c.name}:\n` + (c.data.script?.scenes?.length ? scriptText(c.data.script, (x) => g[x]?.name || x) : c.data.synopsis || '')).join('\n')}\n${cur.length ? `CURRENT SCRIPT:\n${JSON.stringify({ scenes: cur.map(strip) })}` : ''}\n\n${sceneContext(g, { series, cast, loc: e.data.location, focus: 'story', point: pointOf(e) })}\n\n${roster(g, who)}`;
    user = write(place(!scoped));
    // A whole chapter in one reply is long enough to be cut off: outline first, then write scenes in parts.
    if (task === 'scriptScenes' && (tuning('scriptScenes').parts ?? 1) > 0) {
      const refs = mentionContext([instruction, planText(e)], g, { skip: [e.id, ...who], point: pointOf(e) });
      const add = (x) => (refs ? `${x}\n\n${refs}` : x);
      // The outline sees the whole story; scenes follow the outline, so they only need their neighbours.
      return { ...(await writeScript(sid, e, { medium, system, context: add(user), brief: add(write(place(false))), signal, onStep })), base };
    }
  } else if (kind === 'pages') {
    task = 'storyboard';
    const cast = who.map((x) => ({ id: x }));
    const fmt = formatOf('manga', e.data.format);
    const cur = e.data.pages || [];
    const scoped = Number.isInteger(scope) && cur[scope];
    const script = e.data.script?.scenes?.length ? scriptText(e.data.script, (x) => g[x]?.name || x) : '';
    const wardrobe = wardrobeText(g, who, pointOf(e));
    system = `You are a manga storyboard artist (name/nēmu). ${bible}\n${scoped ? `Redo ONLY page ${scope + 1}; return {"pages":[that one page]}.` : cur.length && revise ? 'Revise the storyboard below; keep pages the direction does not touch.' + grow : script ? 'Break the SCRIPT into pages and panels. Every beat must land on a panel; do not add story.' : 'Break the chapter into pages and panels.'} Pacing for ${fmt.label.toLowerCase()}: ${fmt.vertical ? 'one panel per row, generous vertical spacing, cliffhanger at the bottom of each scroll' : 'page-turn reveals on odd→even turns, splash pages for big moments, 3-6 panels per page'}. Use character and location NAMES exactly as given. ${CAST_RULE} ${wardrobe ? WARDROBE_RULE + ' ' : ''}${JSON_RULE}\nShape: {"pages":[{"layout":"1|2h|3|4|5|6|splash","panels":[{"shot":"Wide|Medium|Close-up|...","angle":"Eye level|Low angle|...","action":"what is drawn","location":"name","cast":${wardrobe ? CAST_DRESSED : '["name"]'},"dialogue":[{"speaker":"name","kind":"speech|thought|caption|sfx","text":""}]}]}]}`;
    user = `Chapter ${e.data.number}: ${e.name}\n${planText(e)}\n${instruction ? 'Direction: ' + instruction : ''}\n${script ? `SCRIPT:\n${script}\n` : `${storyContext(series, units, e)}\n\n${roster(g, who)}\n`}${cur.length && (revise || scoped) ? `CURRENT STORYBOARD:\n${JSON.stringify({ pages: (scoped ? [cur[scope]] : cur).map((x) => named(g, x)) })}\n` : ''}\n${wardrobe ? `${wardrobe}\n\n` : ''}${sceneContext(g, { series, cast, loc: e.data.location, focus: 'story', point: pointOf(e) })}`;
  } else if (kind === 'scenes') {
    task = 'shotlist';
    const src = (e.data.adapts || []).map((x) => g[x]).filter(Boolean);
    const cur = e.data.scenes || [];
    const scoped = Number.isInteger(scope) && cur[scope];
    const script = e.data.script?.scenes?.length ? scriptText(e.data.script, (x) => g[x]?.name || x) : '';
    const castIds = new Set([...who, ...src.flatMap((c) => (c.data.pages || []).flatMap((p) => p.panels.flatMap((f) => (f.cast || []).map((x) => x.id)))), ...(e.data.script?.scenes || []).flatMap((s) => (s.beats || []).map((b) => b.speaker)).filter((x) => g[x])]);
    const cast = [...castIds].map((id) => ({ id }));
    const fmt = formatOf('anime', e.data.format);
    const wardrobe = wardrobeText(g, [...castIds], pointOf(e));
    system = `You are an anime series director. ${bible}\n${CAST_RULE} ${scoped ? `Redo ONLY scene ${scope + 1}; return {"scenes":[that one scene]}.` : cur.length && revise ? 'Revise the shot list below; keep what the direction does not touch.' + grow : script ? 'Break the SCRIPT into scenes and shots. Every line of dialogue must sit on a shot long enough to speak it (about 2.6 words per second).' : `Write the episode as scenes and shots for a ~${e.data.targetMinutes || 22} min episode${src.length ? ', adapting the source manga pages faithfully while adding motion, transitions and anime-original beats where they help' : ''}.`} Delivery format: ${fmt.label} (${fmt.note}). ${fmt.picture === 'key' ? 'Mark only the shots that need real animation (action, transformation, emotional peaks) with "key": true, at most a quarter of them; the rest are held drawings, so give those a camera move.' : ''}${fmt.picture !== 'image' && planOf(e).speech ? ' Characters speak inside animated clips, and every shot with character dialogue is animated without being marked key. Clips cost money by the second, so gather dialogue into fewer shots of 4-8 seconds that hold one or two lines each, spoken by characters in that shot, and carry the rest of the scene with silent held shots. Narration has no speaker.' : ''} Cut like TV anime: mostly 2-4 second shots, about 9 shots a minute in quiet talk and up to 19 in action. When the camera returns to a set-up already used in the scene (same framing, same characters, same poses), as in back-and-forth talk, set "bank" to that earlier shot's number in the scene, counting from 1, so its drawing is reused; aim for about a quarter of shots, never the first or an action shot. Action describes one clear pose or movement. Use NAMES exactly. ${wardrobe ? WARDROBE_RULE + ' ' : ''}${JSON_RULE}\nShape: {"scenes":[{"location":"name","time":"","mood":"","summary":"","shots":[{"shot":"","angle":"","move":"Static|Pan|Push in|Tracking|...","duration":3,"key":false,"bank":null,"action":"","cast":${wardrobe ? CAST_DRESSED : '["name"]'},"dialogue":[{"speaker":"name","text":"","direction":"delivery note"}]}]}]}`;
    user = `Episode ${e.data.number}: ${e.name}\n${planText(e)}\n${instruction ? 'Direction: ' + instruction : ''}\n${script ? `SCRIPT:\n${script}\n` : `${storyContext(series, units, e)}\n\n${roster(g, [...castIds])}\n` + src.map((c) => `SOURCE Chapter ${c.data.number} ${c.name}:\n` + (c.data.pages || []).map((p, i) => `P${i + 1}: ` + p.panels.map((f) => `[${f.shot || ''}] ${f.action || ''} ${(f.dialogue || []).map((d) => `${g[d.speaker]?.name || ''}: "${d.text}"`).join(' ')}`).join(' / ')).join('\n')).join('\n')}\n${cur.length && (revise || scoped) ? `CURRENT SHOTS:\n${JSON.stringify({ scenes: (scoped ? [cur[scope]] : cur).map((x) => ({ ...named(g, x), shots: (x.shots || []).map((f) => ({ ...named(g, f), bank: x.shots.findIndex((y) => y.id === f.bank) + 1 || null })) })) })}\n` : ''}\n${wardrobe ? `${wardrobe}\n\n` : ''}${sceneContext(g, { series, cast, focus: 'story', point: pointOf(e) })}`;
  } else throw new Error('Unknown draft');
  // Records named in the direction (inserted with "/") ride along as context.
  if (sec) base = Object.fromEntries(sec.fields.map((f) => [f.k, e.data[f.k] ?? null]));
  const refs = mentionContext([instruction, kind === 'section' ? '' : planText(e)], g, { skip: [e.id, ...who], point: pointOf(e) });
  if (refs) user += `\n\n${refs}`;
  // Long storyboards and shot lists: one request per script scene, so no single reply gets too long.
  const sc = e.data.script?.scenes || [];
  if ((kind === 'pages' || kind === 'scenes') && sc.length > 1 && !Number.isInteger(scope) && !revise) {
    const full = scriptText(e.data.script, (x) => g[x]?.name || x);
    return { ...(await breakDown(sid, e, { kind, task, system, user: user.replace(`SCRIPT:\n${full}\n`, ''), signal, onStep })), base };
  }
  const ask = (imgs) => chat({ task, ...(rt || {}), system, messages: [{ role: 'user', content: user, ...(imgs ? { images: shown.map((x) => `data:${x.data.mime};base64,${x.data.b64}`) } : {}) }], json: true, signal, maxTokens: 12000 });
  let r;
  try { r = await ask(seen); }
  catch (err) {
    // Text-only model: retry blind, so the art rules keep pictured details untouched.
    if (!seen || err.code === 'no_provider' || signal?.aborted) throw err;
    seen = false;
    system = system.replace(artRules(e, sec, shown, { seen: true, asked: one }), artRules(e, sec, shown, { seen: false, asked: one }));
    r = await ask(false);
  }
  const out = safeJSON(r.text.replace(/^```(json)?|```\s*$/g, ''));
  const key = { script: 'scenes', pages: 'pages', scenes: 'scenes' }[kind];
  if (key && !out?.[key]?.length) throw unusable(r, kind);
  let patch = resolveNames(sid, kind, out, e.type, e.data);
  // Models sometimes answer for other sections as well; those were not asked for.
  if (sec) patch = Object.fromEntries(Object.entries(patch).filter(([k]) => k === 'name' || sec.fields.some((f) => f.k === k)));
  if (sec) {
    // Short picks already on the record that run over are offered back shortened, except looks fixed by art.
    if (tidy) for (const x of overlong(e.type, Object.fromEntries(sec.fields.filter((f) => f.story && ['text', 'tags', 'long'].includes(f.t)).map((f) => [f.k, e.data[f.k]])), {})) if (x.limit.words && patch[x.path[0]] === undefined) patch[x.path[0]] = e.data[x.path[0]];
  }
  if (sec) patch = await fitDraft(e, guardDraft(e, sec, keepWritten(e, sec, patch, { asked }), { seen, asked: one }), { tidy, signal });
  return { patch, model: r.model, seen, base, scope: Number.isInteger(scope) ? scope : undefined, scopeId };
}

// Models often ignore the length asked for: ask once for shorter wording, then cut whatever is still over.
export async function fitDrafts(rows, { tidy, signal } = {}) {
  const lists = rows.map(({ e, patch }) => overlong(e.type, patch, e.data || {}, { tidy })), all = lists.flat();
  let shorter = {};
  if (all.length) try {
    const r = await chat({ task: 'records', json: true, signal, maxTokens: 6000,
      system: `Shorten each text to its length limit. Keep the meaning and the most specific words; write a complete short answer, never a cut-off sentence. Reply with JSON only: {"0":"shorter text","1":"..."} using the same numbers.`,
      messages: [{ role: 'user', content: all.map((x, i) => `${i}. [at most ${x.limit.words ? `${x.limit.words} word${x.limit.words > 1 ? 's' : ''}` : `${x.limit.sentences} sentence${x.limit.sentences > 1 ? 's' : ''}`}; ${x.path.filter((p) => typeof p === 'string').join(' ')}] ${x.value.replace(/\s+/g, ' ')}`).join('\n') }] });
    shorter = safeJSON(r.text.replace(/^```(json)?|```\s*$/g, '')) || {};
  } catch (err) { if (signal?.aborted) throw err; } // cut by rule instead
  let at = 0;
  return rows.map(({ e, patch }, i) => {
    const list = lists[i], mine = Object.fromEntries(list.map((_, n) => [n, shorter[at + n]])); at += list.length;
    return fitPatch(e.type, patch, e.data || {}, { tidy, list, shorter: mine });
  });
}
export const fitDraft = async (e, patch, opts) => (await fitDrafts([{ e, patch }], opts))[0];

const WHAT = { text: 'text', script: 'script', pages: 'storyboard', scenes: 'shot list', outline: 'scene outline', story: 'story script', plan: 'plan', summary: 'summary' };
export function unusable(r, kind) {
  const why = r.cut ? 'The reply was too long and got cut off.' : !String(r.text || '').trim() ? 'The reply was empty.' : 'The reply was not in the expected format.';
  return Object.assign(new Error(`${r.model || 'The model'} didn't return a usable ${WHAT[kind] || 'draft'}. ${why} Try again, or pick another model in Settings › Writing.`), { code: 'bad_reply' });
}
// One JSON request with a single retry; throws a clear error when the reply can't be used.
async function askList({ task, system, user, key, kind, signal, maxTokens = 8000 }) {
  let last;
  for (let i = 0; i < 2; i++) {
    const r = await chat({ task, system, messages: [{ role: 'user', content: user }], json: true, signal, maxTokens });
    const out = safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, ''));
    if (out?.[key]?.length) return { list: out[key], model: r.model };
    last = r;
    if (signal?.aborted) break;
  }
  throw unusable(last || {}, kind);
}
// Run fn over items, a few at a time, keeping order.
export async function pool(items, n, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}

// Full script in parts: a scene outline, then scenes written a few at a time against it.
async function writeScript(sid, e, { medium, system, context, brief = context, signal, onStep }) {
  const pages = e.data.targetPages || 18, minutes = e.data.targetMinutes || 22;
  const size = medium === 'manga' ? `${pages} pages` : `${minutes} minutes`;
  const base = system.split('\nShape:')[0];
  onStep?.({ done: 0, total: 1, note: 'Outlining scenes' });
  const plan = await askList({ task: 'scriptOutline', kind: 'outline', key: 'scenes', signal, maxTokens: 4000,
    system: `${base}\nFirst, plan the scenes only (no beats). The scene lengths must add up to ${size}${medium === 'manga' ? '; most scenes run 1-4 pages' : '; most scenes run 1-4 minutes'}.\nShape: {"scenes":[{"heading":"","location":"name","time":"","summary":"two or three sentences: what happens and how it ends","${medium === 'manga' ? 'pages' : 'minutes'}":2}]}`,
    user: context });
  const per = Math.max(1, Math.min(4, tuning('scriptScenes').parts || 1));
  const groups = []; for (let i = 0; i < plan.list.length; i += per) groups.push(plan.list.slice(i, i + per).map((x, j) => ({ ...x, n: i + j })));
  const outline = plan.list.map((x, i) => `${i + 1}. ${x.heading || x.location || 'Scene'} (${x.location || ''}, ${x.time || ''}; ${x.pages || x.minutes || '?'} ${medium === 'manga' ? 'pages' : 'min'}): ${x.summary || ''}`).join('\n');
  let done = 0; const total = groups.length + 1;
  onStep?.({ done: 1, total, note: '' });
  const written = await pool(groups, 3, async (grp) => {
    const nums = grp.map((x) => x.n + 1);
    const beats = grp.map((x) => `scene ${x.n + 1}: about ${Math.max(6, Math.round((+x.pages || +x.minutes || 2) * (medium === 'manga' ? 9 : 14)))} beats`).join('; ');
    const r = await askList({ task: 'scriptScenes', kind: 'script', key: 'scenes', signal,
      system: `${system}\nWrite ONLY scene${nums.length > 1 ? 's' : ''} ${nums.join(', ')} of the outline, in full, and return exactly ${nums.length} scene${nums.length > 1 ? 's' : ''} in order. Keep each scene's heading, location and time from the outline. Pick up where the previous scene ends and lead into the next. Length: ${beats}.`,
      user: `OUTLINE:\n${outline}\n\n${brief}` });
    onStep?.({ done: 1 + ++done, total });
    return grp.map((x, i) => ({ ...x, ...(r.list[i] || {}), heading: r.list[i]?.heading || x.heading, location: r.list[i]?.location || x.location, time: r.list[i]?.time || x.time, summary: r.list[i]?.summary || x.summary }));
  });
  const patch = resolveNames(sid, 'script', { scenes: written.flat() }, e.type);
  return { patch, model: plan.model };
}

// Storyboard or shot list built one script scene at a time.
async function breakDown(sid, e, { kind, task, system, user, signal, onStep }) {
  const g = graphOf(sid), name = (x) => g[x]?.name || x;
  const sc = e.data.script.scenes;
  const beatsOf = (s) => (s.beats || []).length || 1, all = sc.reduce((a, s) => a + beatsOf(s), 0);
  const pages = e.data.targetPages || 18, minutes = e.data.targetMinutes || 22;
  let done = 0;
  onStep?.({ done: 0, total: sc.length });
  const parts = await pool(sc, 3, async (s, i) => {
    const one = scriptText({ scenes: [s] }, name).replace(/^1\./, `${i + 1}.`);
    const size = kind === 'pages' ? `This is scene ${i + 1} of ${sc.length}; give it about ${Math.max(1, Math.round((pages * beatsOf(s)) / all))} page(s).` : `This is scene ${i + 1} of ${sc.length}; return {"scenes":[this one scene]}. Its shots should run about ${Math.max(10, Math.round((minutes * 60 * beatsOf(s)) / all))} seconds in total, longer only if the dialogue needs it.`;
    const r = await askList({ task, kind, key: kind, signal, system: `${system}\n${size}`, user: `SCRIPT SCENE:\n${one}\n\n${user}` });
    onStep?.({ done: ++done, total: sc.length });
    return kind === 'scenes' ? r.list.slice(0, 1) : r.list;
  });
  return { patch: resolveNames(sid, kind, { [kind]: parts.flat() }, e.type) };
}

// Names instead of ids, no media, for compact prompts.
const strip = (x) => JSON.parse(JSON.stringify(x, (k, v) => (['id', 'image', 'video', 'audio', 'takes', 'prompt', 'bank'].includes(k) ? undefined : v)));

// The same for storyboards and shot lists, with people, places and clothes by the names writers answer with.
const named = (g, x) => {
  const name = (id) => g[id]?.name || '';
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const out = Object.fromEntries(Object.entries(v).map(([k, y]) => [k, walk(y)]));
    if ('location' in v) out.location = name(v.location);
    if ('speaker' in v) out.speaker = name(v.speaker);
    if (Array.isArray(v.cast)) out.cast = v.cast.filter((c) => g[c.id]).map((c) => ({ name: name(c.id), ...(c.outfit ? { outfit: g[c.outfit]?.name || c.outfit } : {}), ...(c.form ? { form: c.form } : {}) }));
    return out;
  };
  return strip(walk(x));
};
const CAST_DRESSED = '[{"name":"","outfit":"from WARDROBE, or empty"}]';

// Writers name a reused drawing by shot number; keep it as the id of a shot that has its own drawing.
function linkBank(shots) {
  const src = [];
  return shots.map((f, i) => {
    const n = Number.isInteger(f.bank) ? f.bank - 1 : typeof f.bank === 'string' ? shots.findIndex((x) => x.id === f.bank) : -1;
    const at = n >= 0 && n < i ? src[n] ?? n : -1;
    src[i] = at >= 0 ? at : i;
    const { bank, ...rest } = f;
    return at >= 0 ? { ...rest, bank: shots[at].id } : rest;
  });
}

// Turn names in drafts back into ids.
function resolveNames(sid, kind, out, type, cur = {}) {
  const all = Entities.all(sid);
  const find = (type, n) => (typeof n === 'string' && !n.trim() ? undefined : typeof n === 'string' ? all.find((e) => e.type === type && e.name.toLowerCase() === n.toLowerCase().trim())?.id || all.find((e) => e.type === type && e.name.toLowerCase().includes(n.toLowerCase().trim()))?.id : n?.id);
  const g = Object.fromEntries(all.map((x) => [x.id, x]));
  // "Aki", or { name, outfit } where the outfit is one of their own or a uniform. Clothes that don't exist are dropped.
  const castOf = (n) => {
    const id = n && typeof n === 'object' ? find('character', n.name) || (g[n.id]?.type === 'character' ? n.id : undefined) : find('character', n);
    if (!id) return null;
    const want = typeof n?.outfit === 'string' && n.outfit.trim(), own = want && (g[id].data.outfits || []).find((o) => o.name?.toLowerCase() === want.toLowerCase());
    // Only what the user has given them: a writer never puts somebody in a uniform on its own.
    const hit = own?.name || (want && givenTo(g[id], g).find((u) => u.name.toLowerCase() === want.toLowerCase())?.id);
    const form = (g[id].data.forms || []).find((x) => x.name && x.name === n?.form)?.name;
    return { id, ...(hit ? { outfit: hit } : {}), ...(form ? { form } : {}) };
  };
  const frame = (f) => ({ id: uid(), ...f, location: find('location', f.location) || '', cast: [].concat(f.cast || []).map(castOf).filter(Boolean), dialogue: (f.dialogue || []).map((d) => ({ id: uid(), ...d, speaker: find('character', d.speaker) || '' })) });
  if (kind === 'script') return { script: { scenes: (out.scenes || []).map((sc) => ({ id: uid(), heading: sc.heading || '', location: find('location', sc.location) || '', time: sc.time || '', summary: sc.summary || '', beats: (sc.beats || []).map((b) => ({ id: uid(), kind: b.kind || 'action', text: b.text || '', ...(b.speaker ? { speaker: find('character', b.speaker) || '' } : {}), ...(b.direction ? { direction: b.direction } : {}) })) })) } };
  if (kind === 'pages') return { pages: (out.pages || []).map((p) => { const panels = (p.panels || []).map(frame); return { id: uid(), layout: p.layout || layoutFor(panels.length), panels }; }) };
  if (kind === 'scenes') return { scenes: (out.scenes || []).map((s) => ({ id: uid(), ...s, location: find('location', s.location) || '', shots: linkBank((s.shots || []).map(frame)) })) };
  // section
  const fix = {};
  for (const [k, v] of Object.entries(out && typeof out === 'object' && !Array.isArray(out) ? out : {})) {
    if (Array.isArray(v)) fix[k] = v.map((it) => (it && typeof it === 'object' && !it.hex ? { id: it.id || uid(), ...it, ...(it.target ? { target: find('character', it.target) || it.target } : {}) } : it));
    else fix[k] = v;
  }
  if (fix.relations) fix.relations = [].concat(fix.relations).filter((r) => all.some((x) => x.id === r?.target && x.type === 'character'));
  if (type === 'faction' && typeof fix.parent === 'string') fix.parent = find('faction', fix.parent) || '';
  for (const k of ['origin', 'base', ...(type === 'faction' ? [] : ['parent'])]) if (typeof fix[k] === 'string') fix[k] = find('location', fix[k]) || '';
  for (const k of ['leader', 'owner', 'ruler']) if (typeof fix[k] === 'string') fix[k] = find('character', fix[k]) || '';
  if (fix.world && typeof fix.world === 'string') fix.world = find('world', fix.world) || '';
  // Unknown affiliations stay as names; the editor creates them when the draft is applied.
  if (fix.affiliation != null) fix.affiliation = [].concat(fix.affiliation).map((n) => find('faction', n) || (typeof n === 'string' ? n.trim() : '')).filter(Boolean);
  if (fix.places != null) fix.places = [].concat(fix.places).map((n) => find('location', n)).filter(Boolean);
  if (fix.territory != null) fix.territory = [].concat(fix.territory).map((n) => find('location', n)).filter(Boolean);
  if (fix.factions != null) fix.factions = [].concat(fix.factions).map((n) => find('faction', n) || (typeof n === 'string' ? n.trim() : '')).filter(Boolean);
  if (type === 'uniform' && fix.ranks != null) {
    const known = new Set(rankChoices(g).flatMap((r) => [r.key, r.name.toLowerCase()]));
    fix.ranks = rankKeys([].concat(fix.ranks).filter((r) => typeof r === 'string' && (known.has(r) || known.has(r.trim().toLowerCase()))), fix.factions || cur.factions, g);
  }
  const { name, ...rest } = fix;
  return { ...normalizeData(type, rest), ...(typeof name === 'string' && name.trim() ? { name: name.trim() } : {}) };
}

export async function quick(prompt, signal) {
  const r = await chat({ task: 'quick', messages: [{ role: 'user', content: prompt }], signal, maxTokens: 1500 });
  return r.text.trim();
}
