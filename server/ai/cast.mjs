// Bulk character creator: one prompt ("six weak clan guards, nothing special") becomes several records.
// A roster is planned first so everyone differs, the records are created, then filled in: a few people
// per request for simple characters, or the whole profile writer for each full one.
import { rateCast } from './stats.mjs';
import { Entities, Series, tx, materializeRefs } from '../db.mjs';
import { fieldOf, isEmpty, lenOf, normalizeData } from '../../shared/schema.js';
import { entityBlock, sceneContext } from '../../shared/compile.js';
import { COLOR_SHAPE } from '../../shared/palette.js';
import { mentionContext } from '../../shared/mentions.js';
import { keepToList, ownTypes, relationChoices } from '../../shared/relations.js';
import { nameTaken, placeholder } from '../../shared/profile.js';
import { dressAs, dutyUniform, rankChoices, undecided, withRank } from '../../shared/uniforms.js';
import { traitRule, withTraits } from '../../shared/kin.js';
import { groupGifts } from '../../shared/gifts.js';
import { chat, safeJSON } from './providers.mjs';
import { fitDrafts, pool } from './media.mjs';
import { writeProfile } from './profile.mjs';
import { POWER_RULE } from '../../shared/showrunner.js';
import { autoSheet, canDraw } from './sheets.mjs';

export const MAX_CAST = 30;
const PER = 5;
const SIMPLE = ['species', 'status', 'occupation', 'summary', 'height', 'build', 'face', 'hair', 'eyes', 'skin', 'palette', 'traits', 'goals', 'fears', 'speech', 'backstory', 'voiceGender', 'voiceAge', 'voicePitch', 'voicePace', 'voiceAccent', 'voiceTone', 'voiceDesc'];
const PLAIN = 'Follow the brief literally, including how strong and how important these characters are. If it asks for filler, weak, ordinary or background characters, keep them that way: no hidden power, no secret past, no special destiny, no signature technique. Make them easy to tell apart by age, build, hair and manner instead. Never use characters from other works.';

const list = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const json = (r) => safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')) || {};
const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));
// "the Ash clan" and "Ash" are the same group.
const bare = (n) => str(n).toLowerCase().replace(/^the\s+/, '').replace(/\s+(clan|guild|order|army|crew|cult|company|school|family)$/, '').trim();
const pickOf = (k, v) => fieldOf('character', k).opts.find((o) => o.toLowerCase() === str(v).toLowerCase()) || '';

async function planRoster(sid, { prompt, count, full }, signal) {
  const g = graphOf(sid), all = Object.values(g), s = Series.get(sid);
  const of = (t) => all.filter((x) => x.type === t);
  const refs = mentionContext([prompt], g, {});
  const ranks = [...new Set(rankChoices(g).map((r) => r.name))].slice(0, 60);
  const want = count || 0, found = [];
  let affiliation = '', origin = '';
  for (let i = 0; i < 2 && (!i || found.length < want || !found.length); i++) {
    const more = want ? `exactly ${want - found.length}` : `as many as the brief asks for, or 5 if it gives no number (never more than ${MAX_CAST})`;
    const r = await chat({ task: 'records', json: true, signal, maxTokens: 8000,
      system: `You cast an anime/manga series. Series: ${s.name}. ${s.data?.logline || ''} Tone: ${s.data?.tone || ''}\nPlan new characters from the brief: ${more}. ${PLAIN} Where the brief leaves it open, cast like a producer: different ages, jobs and standing, each with a reason to be in this story and a tie to its world, and roles from Supporting down to Background. ${POWER_RULE}\nNames fit the setting and the group, and none is already used. If the brief names a clan, group or place, put it in "affiliation" or "origin", using the exact existing name when it exists. ${ranks.length ? 'Give a "rank" when the brief names one or their role clearly has one. ' : ''}Give relations only when the brief asks for them; "is" says what this character is to target, and is one of these words, copied exactly: ${[...new Set(relationChoices('none', '', ownTypes(s)).map((x) => x.word))].join('|')}. Sharing a group already makes people clanmates, teammates and so on, so leave that out.\nReply with JSON only.\nShape: {"affiliation":"group they all belong to, or empty","origin":"existing location, or empty","characters":[{"name":"","gender":"${fieldOf('character', 'gender').opts.join('|')}","age":"number","role":"${fieldOf('character', 'role').opts.join('|')}","concept":"1 sentence: who they are and what sets them apart",${ranks.length ? `"rank":"one of ${ranks.join('|')}, or empty",` : ''}"relations":[{"target":"name","is":""}]}]}`,
      messages: [{ role: 'user', content: `Brief: ${prompt}\n\nExisting groups: ${of('faction').map((x) => x.name).join('; ') || 'none'}\nExisting locations: ${of('location').map((x) => x.name).slice(0, 60).join('; ') || 'none'}\nNames already used: ${[...of('character'), ...found].map((x) => x.name).slice(0, 200).join('; ') || 'none'}${refs ? `\n\n${refs}` : ''}` }] });
    const out = json(r);
    affiliation ||= str(out.affiliation); origin ||= str(out.origin);
    for (const c of list(out.characters)) {
      const name = str(c?.name).slice(0, 60);
      if (!name || placeholder(name) || nameTaken(name, of('character')) || nameTaken(name, found.map((x) => ({ id: x.name, name: x.name })))) continue;
      found.push({ name, gender: pickOf('gender', c.gender), age: str(c.age), role: pickOf('role', c.role) || (full ? 'Supporting' : 'Background'), concept: str(c.concept), rank: str(c.rank), relations: list(c.relations) });
    }
  }
  if (!found.length) throw Object.assign(new Error('The AI returned no characters. Try again, or pick another model in Settings › Writing.'), { code: 'bad_reply' });
  return { affiliation, origin, cast: found.slice(0, want || MAX_CAST) };
}

// outfits: the user's one answer for everybody ([] is their own clothes); without it, those with a choice wait for one.
export function createRoster(sid, { affiliation, origin, cast }, outfits) {
  return tx(() => {
    const all = Entities.all(sid);
    const group = affiliation && (all.find((x) => x.type === 'faction' && bare(x.name) === bare(affiliation))?.id || affiliation);
    const place = origin && all.find((x) => x.type === 'location' && x.name.toLowerCase() === origin.toLowerCase())?.id;
    const made = cast.map((c) => Entities.create(sid, 'character', c.name, materializeRefs(sid, 'character', normalizeData('character', {
      gender: c.gender, age: c.age, role: c.role, concept: c.concept, ...(group ? { affiliation: [group] } : {}), ...(place ? { origin: place } : {}),
    }), 'ai'), 'ai').id);
    const g = graphOf(sid);
    cast.forEach((c, i) => { const data = c.rank && withRank(g[made[i]], c.rank, g); if (data) Entities.update(made[i], { data }, { source: 'ai' }); });
    if (outfits) { const now = graphOf(sid), picks = outfits.filter((x) => now[x]?.type === 'uniform'); for (const id of made) Entities.update(id, { data: dressAs(now[id], picks, now) }, { source: 'ai' }); }
    // Relationships need everyone to exist first. The other side writes itself.
    const types = ownTypes(Series.get(sid));
    cast.forEach((c, i) => {
      for (const r of c.relations.slice(0, 6)) {
        const [fit] = keepToList([{ target: str(r?.target), is: str(r?.is) }], [], c.gender, types);
        const target = fit && Entities.findByName(sid, 'character', fit.target), cur = Entities.get(made[i]), have = cur.data.relations || [];
        if (!target || target === cur.id || have.some((x) => x.target === target)) continue;
        Entities.update(cur.id, { data: { ...cur.data, relations: [...have, { ...fit, id: `${cur.id.slice(0, 8)}${have.length}`, target }] } }, { source: 'ai' });
      }
    });
    return made;
  });
}

// What the group already looks like, so a clan's new members share its traits.
function groupContext(sid, ids) {
  const g = graphOf(sid), aff = g[ids[0]]?.data.affiliation?.[0];
  if (!g[aff]) return '';
  const kin = Object.values(g).filter((x) => x.type === 'character' && !ids.includes(x.id) && (x.data.affiliation || []).includes(aff)).slice(0, 4);
  const look = kin.map((x) => `${x.name}: ${['species', 'hair', 'eyes', 'skin'].map((k) => x.data[k]).filter(Boolean).join('; ')}; abilities ${(x.data.abilities || []).map((a) => a.name).join(', ') || 'none'}`);
  return [entityBlock(g[aff], g, { focus: 'all' }), traitRule(g[ids[0]], g, 'each of them'), groupGifts(g[aff], g).length && `${groupGifts(g[aff], g).map((p) => p.name).join(' and ')} runs in the group, but it has not awakened in any of them unless the brief says so. Then say it in the summary.`, look.length && `Members so far (share the group's common traits, not their personal ones):\n${look.join('\n')}`].filter(Boolean).join('\n');
}

export async function fillSimple(sid, ids, { prompt, group }, signal) {
  const g = graphOf(sid), s = Series.get(sid), people = ids.map((id) => g[id]).filter(Boolean);
  if (!people.length) return 0;
  const world = Object.values(g).find((x) => x.type === 'world');
  const uniform = Object.fromEntries(people.map((e) => [e.id, dutyUniform(e, g)])), waits = Object.fromEntries(people.map((e) => [e.id, undecided(e, g)]));
  const spec = SIMPLE.map((k) => { const f = fieldOf('character', k), n = lenOf('character', k, f); return `"${k}": ${f.opts ? `one of ${f.opts.join('|')}` : f.parts ? COLOR_SHAPE : k === 'backstory' ? 'string (1-2 sentences)' : `${f.t === 'tags' ? '[strings]' : 'string'} (${n})`}`; }).join(', ');
  const ab = (k) => lenOf('character', k);
  const r = await chat({ task: 'records', json: true, signal, maxTokens: 9000,
    system: `You write characters for an anime/manga series. Series: ${s.name}. ${s.data?.logline || ''}\nFill in every character listed. ${PLAIN} Respect each field's length: short fields are a word or two, never a sentence. Reply with JSON only, one entry per character, same names.\nShape: {"characters":[{"name":"", ${spec}, "outfits":[{"name":"${ab('outfits.name')}","description":"${ab('outfits.description')}"}] (exactly 1 item)}]}`,
    messages: [{ role: 'user', content: `Brief for the group: ${prompt}\n\nCharacters:\n${people.map((e) => `- ${e.name}: ${[e.data.gender, e.data.age, e.data.role, e.data.concept, uniform[e.id] && `wears the "${uniform[e.id].name}" uniform, so leave outfits empty`, waits[e.id] && 'leave outfits empty'].filter(Boolean).join(', ')}`).join('\n')}${group ? `\n\n${group}` : ''}${world ? `\n\n${sceneContext(g, { extra: [world.id], focus: 'story' })}` : ''}` }] });
  if (signal?.aborted) return 0;
  const got = list(json(r).characters), keys = new Set([...SIMPLE, 'outfits']);
  const rows = people.map((e, i) => {
    const x = got.find((c) => str(c?.name).toLowerCase() === e.name.toLowerCase()) || (got.length === people.length && got[i]);
    return x && { e, patch: normalizeData('character', Object.fromEntries(Object.entries(x).filter(([k, v]) => keys.has(k) && !isEmpty(v)))) };
  }).filter(Boolean);
  const fitted = await fitDrafts(rows, { signal });
  if (signal?.aborted) return 0;
  return tx(() => rows.reduce((n, { e }, i) => {
    const cur = Entities.get(e.id); if (!cur) return n;
    const add = Object.fromEntries(Object.entries(fitted[i]).filter(([k, v]) => !isEmpty(v) && isEmpty(cur.data[k])));
    if (uniform[e.id] || waits[e.id]) delete add.outfits;
    if (add.outfits) add.outfits = add.outfits.slice(0, 1);
    if (!Object.keys(add).length) return n;
    Entities.update(e.id, { data: withTraits({ ...cur, data: { ...cur.data, ...add } }, graphOf(sid)) }, { source: 'ai' });
    return n + 1;
  }, 0));
}

// Light records for people a chapter plan brought in: a name and a reason become somebody who can be written and drawn.
export async function fillFaces(sid, { ids = [] }, { signal, step = () => {} } = {}) {
  const left = () => ids.filter((id) => { const e = Entities.get(id); return e?.seriesId === sid && e.type === 'character' && isEmpty(e.data.summary); });
  const total = left().length; step({ total, done: 0 });
  for (let pass = 0; pass < 2 && left().length; pass++) for (const all = left(); all.length;) {
    await fillSimple(sid, all.splice(0, PER), { prompt: 'People who come into the story here. Ordinary, each with a job and a small story of their own.' }, signal);
    if (signal?.aborted) return { ok: 0, failed: 0 };
    step({ done: total - left().length });
  }
  const failed = left().length;
  if (total && failed === total) throw new Error('The AI left them out. Try again.');
  return { ok: total - failed, failed };
}

export async function writeCast(sid, { prompt = '', count, full, sheets, outfits }, { signal, step }) {
  prompt = str(prompt);
  if (!prompt) throw Object.assign(new Error('Describe the characters to create'), { status: 400 });
  count = Math.min(MAX_CAST, Math.max(0, Math.round(+count) || 0));
  const began = Date.now();
  step({ total: 0, done: 0, note: 'Choosing who they are' });
  const roster = await planRoster(sid, { prompt, count, full }, signal);
  if (signal?.aborted) return { ok: 0, failed: 0, changes: [] };
  const factions = new Set(Entities.byType(sid, 'faction').map((x) => x.id));
  const ids = createRoster(sid, roster, Array.isArray(outfits) ? outfits : null), group = groupContext(sid, ids);
  const size = full ? 1 : PER, groups = [];
  for (let i = 0; i < ids.length; i += size) groups.push(ids.slice(i, i + size));
  let done = 0, failed = 0, last;
  const draw = !!sheets && await canDraw();
  step({ total: 1 + ids.length * (draw ? 2 : 1), done: 1, note: `0 of ${ids.length} written` });
  await pool(groups, 3, async (part) => {
    if (signal?.aborted) return;
    let ok = 0;
    try {
      if (full) {
        const e = Entities.get(part[0]);
        const r = e && await writeProfile(sid, { id: e.id, concept: `${e.data.concept || e.name}. Group brief: ${prompt}. ${PLAIN}`, batch: ids[0], stats: false }, { signal, step() {} });
        if (r && !r.failed) ok = 1; else if (r?.error) last = new Error(r.error);
      } else {
        ok = await fillSimple(sid, part, { prompt, group }, signal);
        // Someone left out of a long reply gets a second try.
        const left = part.filter((id) => { const e = Entities.get(id); return e && isEmpty(e.data.summary) && isEmpty(e.data.traits); });
        if (left.length && !signal?.aborted) ok += await fillSimple(sid, left, { prompt, group }, signal);
      }
    } catch (err) { if (signal?.aborted) return; last = err; }
    done += part.length; failed += Math.max(0, part.length - ok);
    step({ done: 1 + done, failed, note: `${done} of ${ids.length} written` });
  });
  // Rated together, so they come out right against each other.
  if (!signal?.aborted) await rateCast(sid, { ids }, { signal }).catch((err) => { if (!signal?.aborted) last ||= err; });
  // One question for the whole group, asked on the Characters page; nobody is drawn before it is answered.
  const waiting = signal?.aborted ? [] : tx(() => { const g = graphOf(sid); return ids.filter((id) => g[id] && undecided(g[id], g)).map((id) => { Entities.update(id, { data: { ...g[id].data, outfitAsk: { batch: ids[0], sheet: !!sheets } } }, { source: 'ai' }); return id; }); });
  const ready = ids.filter((id) => !waiting.includes(id));
  if (draw && waiting.length) step({ total: 1 + ids.length + ready.length });
  const art = { ok: 0, failed: 0, error: '', uncut: [], problems: {} };
  if (draw && ready.length && !signal?.aborted) {
    let streak = 0;
    step({ current: 'sheets', itemStarted: Date.now(), note: `0 of ${ready.length} sheets drawn` });
    await pool(ready, 3, async (id) => {
      // Three failures in a row means the service is down or out of credit.
      if (signal?.aborted) return;
      try { const r = streak < 3 && await autoSheet(sid, id, signal); if (r) { art.ok++; art.uncut.push(...r.uncut); if (r.why) art.problems[id] = r.why; streak = 0; } else if (streak >= 3) { art.failed++; art.problems[id] = art.error; } }
      catch (err) { if (signal?.aborted) return; art.failed++; if (err.status || !/^Not drawn/.test(err.message)) streak++; art.error = art.problems[id] = err.message; }
      step({ done: 1 + ids.length + art.ok + art.failed, itemStarted: Date.now(), failed: failed + art.failed, note: `${art.ok} of ${ready.length} sheets drawn` });
    });
    step({ current: '' });
  }
  const mine = new Set(ids);
  // Everything this made, so one undo takes it all back.
  const changes = Entities.all(sid).filter((x) => mine.has(x.id) || (x.created >= began && ((x.type === 'item' && mine.has(x.data.owner)) || (x.type === 'faction' && !factions.has(x.id) && ids.some((id) => Entities.get(id)?.data.affiliation?.includes(x.id)))))).map((x) => ({ id: x.id, created: true }));
  return { ok: ids.length - failed, failed, made: ids.length, names: ids.map((id) => Entities.get(id)?.name).filter(Boolean), error: failed ? last?.message || 'The AI left some of them out.' : '', changes, waiting, ...(draw && ready.length ? { sheets: art } : {}), copy: !!sheets && !draw && ready.length > 0 };
}
