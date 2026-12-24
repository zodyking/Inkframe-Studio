// The atlas: reading an imported map, writing up the places on it, and drawing them.
import { Assets, Entities, History, Series, tx, uid, materializeRefs } from '../db.mjs';
import { fieldOf, isEmpty, lenOf, normalizeData } from '../../shared/schema.js';
import { EXPAND_RULE } from '../../shared/expand.js';
import { bible } from '../../shared/story.js';
import { artOf, blanksOf, inWorld, placesIn, touching, worldBook } from '../../shared/world.js';
import { mentionContext } from '../../shared/mentions.js';
import { chat, safeJSON } from './providers.mjs';
import { eyes } from './takes.mjs';
import { fitDrafts, generateFor } from './media.mjs';
import { normalizeRead } from '../../shared/worldplan.js';

const json = (r) => safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')) || {};
const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));
const VISION = /^image\/(png|jpe?g|webp|gif)$/;
const bad = (msg, code = 'bad_reply') => Object.assign(new Error(msg), { code, status: 502 });
const worldAt = (g, id) => { const w = g[id]; if (w?.type !== 'world') throw Object.assign(new Error('World not found'), { status: 404 }); return w; };

// An existing work is retold, not reinvented.
const canon = (w) => (w.data.source ? `This world is from ${w.data.source}. Stay true to it: use its real names and facts, and leave a field empty when you are not sure. Never make up a fact that contradicts it.` : '');

// ---------- Reading a map ----------
export function readPrompt(sid, { world, of, notes = '', box }) {
  const g = graphOf(sid), w = worldAt(g, world), s = Series.get(sid);
  const known = Object.values(g).filter((l) => l.type === 'location' && inWorld(l, world, g)).map((l) => `${l.name} (${l.data.kind || 'Place'})`);
  const inner = g[of];
  return `You are a cartographer reading a finished map into a database. The picture is ${inner ? `a map of ${inner.name}` : `a map of the world "${w.name}"`} from the series "${s?.name || ''}".${box ? ' It shows only part of the whole map.' : ''} ${canon(w)}
Read every label and symbol you can see. Reply with JSON only:
{"regions":[{"name":"","kind":"Continent|Nation|Region|Province|Realm|Wilderness|Ocean","x":0.5,"y":0.5,"more":[{"x":0,"y":0}],"parent":"","color":"#rrggbb","summary":""}],
"places":[{"name":"","kind":"City|Town|Village|Landmark|Building|District|Wilderness","x":0,"y":0,"parent":"region it lies in","summary":""}],
"water":[{"x":0,"y":0}]}
Rules:
- x and y are fractions of the picture's width and height, 0 to 1, measured from its top left corner. For a region, a point well inside its land, off the lettering if possible. For a place, its symbol, not its label.
- "more": one point on every separate island or detached part of the region.
- regions are areas of land with a border or their own color${inner ? ', such as districts' : ''}; seas get kind Ocean. places are single spots.
- parent: the region something lies inside, by name; empty for the top level. Never list the same thing twice.
- color: the color the region is filled with on the map; leave it out when it has none of its own.
- water: 3 to 8 points on open sea or lakes, so land and water can be told apart.
- Names exactly as printed, translated to English only when the map is not in Latin letters. An area without a readable name gets a short descriptive one, such as "Northern isles". Do not list anything that is not on the map.
- summary: one sentence, only from the notes, the map or what you know for certain about this work. Otherwise empty.${known.length ? `\nAlready in the database, reuse these exact names when they are the same place: ${known.slice(0, 120).join('; ')}` : ''}${notes.trim() ? `\nNOTES FROM THE AUTHOR:\n${notes.trim().slice(0, 12000)}` : ''}`;
}

const checked = (plan) => { if (!plan.regions.length && !plan.places.length) throw bad('No places were found on this map. Zoom in on a part of it and read what is in view, or add names in the notes.'); return plan; };
// An answer pasted from ChatGPT.
export const parseRead = ({ text, box }) => checked(normalizeRead(safeJSON((String(text || '').match(/\{[\s\S]*\}/) || ['{}'])[0]), box));

export async function readMap(sid, { world, asset, of, notes, box, signal }) {
  const a = Assets.get(asset); if (!a) throw Object.assign(new Error('The map image is missing'), { status: 404 });
  if (!VISION.test(a.mime)) throw new Error('This kind of image cannot be read. Save the map as PNG or JPG and import it again.');
  const rt = await eyes('image', 'mapread');
  if (!rt) throw Object.assign(new Error('Reading a map needs a model that can see images. Connect OpenRouter in Settings.'), { code: 'no_provider' });
  const r = await chat({ task: 'mapread', provider: rt.provider, model: rt.model, effort: rt.effort, json: true, signal, maxTokens: 16000,
    messages: [{ role: 'user', content: readPrompt(sid, { world, of, notes, box }), images: [`data:${a.mime};base64,${Assets.b64(a.id)}`] }] });
  return { ...checked(normalizeRead(json(r), box)), model: r.model };
}

// ---------- Writing places ----------
const PER = 4;
const FIELDS = ['summary', 'climate', 'population', 'government', 'culture', 'economy', 'history', 'tensions', 'architecture'];
const BIG = new Set(['Continent', 'Nation', 'Region', 'Province', 'Realm']);
const wants = (l, scenes) => [...FIELDS, 'landmarks', ...(BIG.has(l.data.kind) ? ['ties'] : []), ...(scenes ? ['scenes'] : [])].filter((k) => isEmpty(l.data[k]));

// Write up several places in the background, a few per request, filling blanks only. ids: leave out for the whole world.
export async function writePlaces(sid, { world, ids, instruction = '', scenes = true }, { signal, step }) {
  let g = graphOf(sid); const w = worldAt(g, world);
  const depth = (l) => { let n = 0, c = g[l.data.parent]; while (c && n < 12) { n++; c = g[c.data.parent]; } return n; };
  const todo = (ids ? ids.map((id) => g[id]).filter((l) => l?.type === 'location') : placesIn(world, g)).filter((l) => (ids ? wants(l, scenes).length : blanksOf(l).length || (scenes && isEmpty(l.data.scenes))))
    .sort((a, b) => depth(a) - depth(b) || a.name.localeCompare(b.name)); // nations first, so the towns inside follow from them
  if (!todo.length) return { ok: 0, failed: 0, changes: [] };
  const series = Series.get(sid), batches = [], changes = [];
  for (let i = 0; i < todo.length; i += PER) batches.push(todo.slice(i, i + PER).map((l) => l.id));
  step({ total: todo.length, done: 0 });
  let ok = 0, failed = 0, last;
  for (const batch of batches) {
    g = graphOf(sid);
    const rows = batch.map((id) => g[id]).filter(Boolean); // deleted meanwhile: nothing to write
    step({ current: batch[0], itemStarted: Date.now(), note: rows.map((l) => l.name).join(', ') });
    try {
      let left = rows;
      for (let turn = 0; turn < 2 && left.length; turn++) {
        const got = await ask(sid, g, w, series, left, { instruction, scenes, signal });
        if (signal?.aborted) return { ok, failed, changes };
        changes.push(...got.changes); ok += got.ids.size;
        left = left.filter((l) => !got.ids.has(l.id));
      }
      if (left.length) { failed += left.length; last = bad(`Nothing usable came back for ${left.map((l) => l.name).join(', ')}.`); }
    } catch (err) {
      if (signal?.aborted || err.code === 'no_provider') throw err;
      failed += rows.length; last = err;
    }
    step({ current: '', done: Math.min(todo.length, ok + failed), failed });
  }
  if (!ok && last) throw last;
  return { ok, failed, error: last?.message, changes };
}

async function ask(sid, g, w, series, rows, { instruction, scenes, signal }) {
  const len = (k) => lenOf('location', k, fieldOf('location', k)), opts = (k, s) => fieldOf('location', k).of.find((x) => x.k === s).opts.join('|');
  const need = new Set(rows.flatMap((l) => wants(l, scenes)));
  const shape = [...FIELDS.filter((k) => need.has(k)).map((k) => `"${k}":"${len(k)}"`),
    need.has('landmarks') && `"landmarks":[{"name":"${len2('landmarks', 'name')}","detail":"1 sentence, what it looks like"}] (2-3)`,
    need.has('ties') && `"ties":[{"target":"name of another place of the same size","is":"one of ${opts('ties', 'is')}","detail":"${len2('ties', 'detail')}"}] (1-3)`,
    need.has('scenes') && `"scenes":[{"name":"${len2('scenes', 'name')}","view":"one of ${opts('scenes', 'view')}","time":"one of ${opts('scenes', 'time')}","look":"${len2('scenes', 'look')}","hook":"${len2('scenes', 'hook')}"}] (3 different spots inside this place where story scenes can play)`,
  ].filter(Boolean).join(',\n');
  const all = Object.values(g).filter((x) => x.type === 'location');
  const line = (l) => { const near = l.data.area?.length ? all.filter((x) => x.id !== l.id && x.data.parent !== l.id && l.data.parent !== x.id && touching(l.data, x.data)).map((x) => x.name) : [];
    const has = FIELDS.filter((k) => !isEmpty(l.data[k])).map((k) => `${k}: ${l.data[k]}`);
    return `- ${l.name} (${l.data.kind || 'Place'}${g[l.data.parent] ? `, in ${g[l.data.parent].name}` : ''}${near.length ? `, borders ${near.join(', ')}` : ''})${has.length ? `\n  written: ${has.join('; ')}` : ''}\n  still needs: ${wants(l, scenes).join(', ')}`; };
  const system = `You are the worldbuilder of an anime and manga series. ${bible(series)}
Write up the places listed so that whole chapters can be set there. ${canon(w)} Every place differs from its neighbors in how it looks, lives and is ruled, and its climate and wealth fit where it lies. Tensions name who wants what from whom. ${EXPAND_RULE} Give each place only the fields it still needs. Never use people or places from other works${w.data.source ? ' than the one named' : ''}. Reply with JSON only.
Shape: {"places":[{"name":"exactly as given",
${shape}}]}`;
  const user = [instruction.trim() && `Direction: ${instruction.trim()}`,
    `WORLD: ${w.name}. ${[w.data.summary, w.data.era && `Era: ${w.data.era}.`, w.data.tone && `Tone: ${w.data.tone}.`, w.data.powerSystem && `Power system: ${String(w.data.powerSystem).slice(0, 500)}`].filter(Boolean).join(' ')}`,
    series.data?.story && `STORY:\n${String(series.data.story).slice(0, 3000)}`, worldBook(g, { max: 6000 }), mentionContext(instruction, g, { skip: rows.map((l) => l.id) }),
    `WRITE THESE:\n${rows.map(line).join('\n')}`].filter(Boolean).join('\n\n');
  const r = await chat({ task: 'records', json: true, signal, maxTokens: 10000, system, messages: [{ role: 'user', content: user }] });
  const out = json(r).places, list = Array.isArray(out) ? out : [];
  const find = (n) => all.find((x) => x.name.toLowerCase() === String(n || '').trim().toLowerCase())?.id;
  const made = rows.map((l) => {
    const hit = list.find((x) => String(x?.name || '').trim().toLowerCase() === l.name.toLowerCase()) || (rows.length === 1 && list.length === 1 ? list[0] : null);
    if (!hit) return null;
    const keys = wants(l, scenes), raw = Object.fromEntries(Object.entries(hit).filter(([k, v]) => keys.includes(k) && !isEmpty(v)));
    if (raw.ties) raw.ties = [].concat(raw.ties).map((t) => ({ ...t, target: find(t?.target) })).filter((t) => t.target && t.target !== l.id && pick('ties', 'is', t.is)).map((t) => ({ ...t, is: pick('ties', 'is', t.is) }));
    if (raw.scenes) raw.scenes = [].concat(raw.scenes).filter((s) => s?.name).slice(0, 5).map((s) => ({ name: s.name, look: s.look, hook: s.hook, view: pick('scenes', 'view', s.view) || 'Establishing', time: pick('scenes', 'time', s.time) || 'Day' }));
    const patch = normalizeData('location', raw);
    return { e: l, patch: Object.fromEntries(Object.entries(patch).filter(([k, v]) => k in raw && !isEmpty(v))) };
  }).filter((x) => x && Object.keys(x.patch).length);
  if (!made.length) return { ids: new Set(), changes: [] };
  const fit = await fitDrafts(made, { signal });
  if (signal?.aborted) return { ids: new Set(), changes: [] };
  return tx(() => {
    const ids = new Set(), changes = [];
    made.forEach(({ e }, i) => {
      const cur = Entities.get(e.id); if (!cur) return;
      const add = Object.fromEntries(Object.entries(fit[i]).filter(([k, v]) => !isEmpty(v) && isEmpty(cur.data[k])));
      for (const k of ['landmarks', 'ties', 'scenes']) if (add[k]) add[k] = add[k].map((x) => ({ ...x, id: uid() }));
      ids.add(e.id);
      if (!Object.keys(add).length) return;
      Entities.update(e.id, { data: materializeRefs(sid, 'location', { ...cur.data, ...add }, 'ai') }, { source: 'ai' });
      changes.push({ id: e.id, hist: History.last(e.id) });
    });
    return { ids, changes };
  });
}
const len2 = (k, s) => lenOf('location', `${k}.${s}`, fieldOf('location', k).of.find((x) => x.k === s));
const pick = (k, s, v) => fieldOf('location', k).of.find((x) => x.k === s).opts.find((o) => o.toLowerCase() === String(v || '').trim().toLowerCase()) || '';

// ---------- Drawing places ----------
// What a batch would draw: the main picture of every place without one, or every scene not drawn yet.
export function toDraw(g, { world, ids, scenes }) {
  const locs = ids ? ids.map((id) => g[id]).filter((l) => l?.type === 'location') : placesIn(world, g);
  return locs.flatMap((l) => [...(!scenes && !artOf(l) ? [{ id: l.id, view: 'Establishing', time: 'Day' }] : []),
    ...(scenes ? (l.data.scenes || []).filter((s) => s.id && !s.image?.length).map((s) => ({ id: l.id, place: s.id })) : [])]);
}

export async function drawPlaces(sid, args, { signal, step }) {
  const jobs = toDraw(graphOf(sid), args); if (!jobs.length) return { ok: 0, failed: 0 };
  step({ total: jobs.length, done: 0 });
  // One place after another in order, but different places side by side: each picture of a place follows the first.
  const lines = [...Map.groupBy(jobs, (j) => j.id).values()];
  let ok = 0, failed = 0, last, stop = false;
  const work = async () => {
    while (lines.length && !stop && !signal?.aborted) {
      for (const j of lines.shift()) {
        if (stop || signal?.aborted) return;
        const l = Entities.get(j.id); if (!l) { failed++; continue; }
        step({ current: j.id, itemStarted: Date.now(), note: l.name });
        try { await generateFor(sid, j, signal); ok++; } catch (err) { if (signal?.aborted) return; failed++; last = err; if (err.code === 'no_provider' || err.status === 402 || err.status === 401) stop = true; }
        step({ current: '', done: ok + failed, failed });
      }
    }
  };
  await Promise.all([work(), work()]);
  if (signal?.aborted) return { ok, failed };
  if (!ok && last) throw last;
  return { ok, failed, error: last?.message };
}
