// Writes a whole character in the background, a few sections per request. Fills blanks only:
// whatever the user typed, before or while this runs, stays.
import { Entities, Series, tx, materializeRefs } from '../db.mjs';
import { TYPES, isEmpty, normalizeData, lenOf, fieldOf } from '../../shared/schema.js';
import { paramsFor, paramValue, hasValue } from '../../shared/params.js';
import { fillColors, lockedOf, missingParts } from '../../shared/palette.js';
import { ESSENTIALS, placeholder } from '../../shared/profile.js';
import { dutyUniform, isRankParam, laddersOf, undecided } from '../../shared/uniforms.js';
import { withTraits } from '../../shared/kin.js';
import { giftsOf, stageNamed, stagesOf, withGift } from '../../shared/gifts.js';
import { entityBlock } from '../../shared/compile.js';
import { chat, safeJSON } from './providers.mjs';
import { draft, fitDraft } from './media.mjs';
import { POWER_RULE } from '../../shared/showrunner.js';
import { isFiller } from '../../shared/casting.js';
import { bible } from '../../shared/story.js';
import { autoSheet, canDraw } from './sheets.mjs';
import { rateCast } from './stats.mjs';
import { unrated } from '../../shared/stats.js';

// Abilities are left to the user: the Abilities tab writes them on request, and the guided creator asks about them. A transformation is only written once
// the story turns out to need one (see writeExtras).
const BATCHES = [['core', 'mind'], ['look', 'outfits'], ['story', 'voice'], ['bonds']];
// Rightly empty for some characters, so not worth asking for twice.
const OPTIONAL = new Set(['aliases', 'marks', 'origin', 'affiliation', 'relations', 'voiceAccent']);
const secs = Object.fromEntries(TYPES.character.sections.map((s) => [s.id, s]));
const writable = (id) => secs[id].fields.filter((f) => f.t !== 'images' && !f.manual).map((f) => f.k);
// Someone dressed in a uniform wears that, and someone who could be waits for the user's answer: no outfit is made up for them.
const blanksIn = (e, ids, g) => ids.flatMap(writable).filter((k) => (isEmpty(e.data[k]) && !(k === 'outfits' && (dutyUniform(e, g) || undecided(e, g)))) || (k === 'palette' && missingParts(e.data).length > 0));
const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((x) => [x.id, x]));
// Answered, but with nothing usable for that part.
const blank = (text) => Object.assign(new Error(text), { blank: true });
const gone = () => new Error('This character was deleted');

const armed = (e, g) => (e.data.gear || []).length > 0 || Object.values(g).some((x) => x.type === 'item' && x.data.owner === e.id);
const asksChange = (e, change) => change === undefined && !isFiller(e) && isEmpty(e.data.forms);
// Abilities of their clan nobody has said anything about yet. Small parts never have one awakened by the AI.
const openGifts = (e, g) => (isFiller(e) ? [] : giftsOf(e, g).filter((x) => x.from && !x.off && !x.steps.length));
const openLadders = (e, g) => laddersOf(e, g).filter((f) => !e.data.standing?.[f.id]);
const openParams = (e, g) => paramsFor(e, g).filter((p) => !hasValue(paramValue(p, e.data.params?.[p.id])));

// Whether anybody else has a second form, and what this world knows of powers: what a director would look at first.
function powersHere(e, g) {
  const all = Object.values(g), cast = all.filter((x) => x.type === 'character' && x.id !== e.id && !isFiller(x)), changed = cast.filter((x) => x.data.forms?.length);
  return [all.filter((x) => x.type === 'world' && x.data.powerSystem).map((x) => `Power system of ${x.name}: ${x.data.powerSystem}`).join('\n') || 'No power system is written for this world.',
    `Powers in the Codex: ${all.filter((x) => x.type === 'power').map((x) => x.name).slice(0, 20).join(', ') || 'none'}`,
    `Others with a transformation: ${changed.map((x) => x.name).join(', ') || 'none'}, of ${cast.length} characters`].join('\n');
}

// Weapons and tools are records of their own, and Smart Parameters are the story's own fields. Here it is also decided
// whether the story needs this character to have a transformation. Returns { change }: why it does, or ''.
async function writeExtras(sid, id, about, { change, gear: arm, signal }) {
  const g = graphOf(sid), e = g[id];
  const wantGear = arm && !armed(e, g) && !isFiller(e), wantChange = asksChange(e, change), params = openParams(e, g), ladders = openLadders(e, g), gifts = arm ? openGifts(e, g) : [];
  const items = Object.values(g).filter((x) => x.type === 'item');
  const len = (k) => lenOf('item', k, fieldOf('item', k));
  const kinds = fieldOf('item', 'kind').opts;
  const shape = [
    wantGear && `"gear": [{"name":"1-4 words","kind":"one of ${kinds.join('|')}","summary":"1 sentence","appearance":"1-2 sentences","materials":"${len('materials')}","size":"${len('size')}"}] (0-2 weapons or tools a scene will need in their hands; [] for most people. Never food, clothes, letters, photos, keepsakes, or things anybody in their job owns)`,
    wantChange && `"change": "empty for nearly everyone. Only if the story fails without this character taking a second form: 1 sentence on what it is and which turn of the story needs it"`,
    gifts.length && `"awakened": [{"ability":"${gifts.map((x) => x.p.name).join('|')}","stage":"${[...new Set(gifts.flatMap((x) => stagesOf(x.p).map((s) => s.name)))].join('|')}","how":"3-10 words: what set it off"}] (special abilities that run in their group and had already awakened in them before the story starts. [] unless what is written about them says so or cannot be true without it: most members never awaken one, and an awakening during the story is worth more)`,
    params.length && `"params": {${params.map((p) => `"${p.name}": ${p.data.kind === 'many' ? '[strings]' : p.data.kind === 'number' ? 'number' : 'string, 1-3 words'}${p.data.options.length ? ` from ${p.data.options.join('|')}` : ''}`).join(', ')}}`,
    ladders.length && `"standing": {${ladders.map((f) => `"${f.name}": "one of ${f.data.ranks.map((r) => r.name).join('|')}"`).join(', ')}} (rank held in each group, fitting their age and role)`,
  ].filter(Boolean).join(',\n');
  const s = Series.get(sid);
  const r = await chat({ task: 'records', json: true, signal, maxTokens: 5000,
    system: `You are the executive producer of an anime and manga series. ${bible(s)}\n${POWER_RULE}\nComplete this character with only what their part in the story calls for. Stay consistent with everything written. Reply with JSON only.\nShape:\n{${shape}}`,
    messages: [{ role: 'user', content: `${entityBlock(e, g, { focus: 'all' })}\n\nItems that already exist: ${items.map((x) => x.name).slice(0, 60).join('; ') || 'none'}\n${wantChange ? `${powersHere(e, g)}\n` : ''}${about}` }] });
  const out = safeJSON(r.text.replace(/^```(json)?|```\s*$/g, ''));
  if (!out || typeof out !== 'object') throw blank('The reply had no weapons or tools.');
  const why = wantChange && typeof out.change === 'string' && !/^\W*(none|no|empty|n\/a)?\W*$/i.test(out.change) ? out.change.trim() : '';
  const gear = [];
  for (const it of wantGear && Array.isArray(out.gear) ? out.gear.slice(0, 3) : []) {
    const name = typeof it?.name === 'string' ? it.name.trim() : '';
    if (!name) continue;
    const { name: _, id: _id, owner, images, abilities, gear: _g, ...rest } = it;
    const data = normalizeData('item', rest);
    if (!kinds.includes(data.kind)) data.kind = 'Other';
    gear.push({ name: name.split(/\s+/).slice(0, 6).join(' '), data: await fitDraft({ type: 'item', data: {} }, data, { signal }) });
  }
  if (signal?.aborted) return { change: '' };
  tx(() => {
    const now = graphOf(sid), cur = now[id]; if (!cur) throw gone();
    const vals = { ...(cur.data.params || {}) };
    for (const p of openParams(cur, now)) {
      let v = paramValue(p, out.params?.[p.name]);
      const pick = (x) => p.data.options.find((o) => o.toLowerCase() === String(x).toLowerCase());
      if (p.data.options.length && p.data.kind === 'one') v = pick(v) || '';
      if (p.data.options.length && p.data.kind === 'many') v = v.map(pick).filter(Boolean);
      if (hasValue(v)) vals[p.id] = v;
    }
    const standing = { ...(cur.data.standing || {}) };
    for (const f of openLadders(cur, now)) { const r = f.data.ranks.find((x) => String(x.name || '').toLowerCase() === String(out.standing?.[f.name] ?? '').trim().toLowerCase()); if (r?.name) standing[f.id] = r.id; }
    const placed = Object.keys(standing).length > Object.keys(cur.data.standing || {}).length;
    const ids = armed(cur, now) ? cur.data.gear || [] : gear.map((it) => {
      const known = Entities.findByName(sid, 'item', it.name);
      return known || Entities.create(sid, 'item', it.name, { ...it.data, owner: id }, 'ai').id;
    });
    const open = gifts.length ? openGifts(cur, now) : [], woke = [];
    for (const x of Array.isArray(out.awakened) ? out.awakened : []) { const hit = open.find((y) => y.p.name.toLowerCase() === String(x?.ability ?? '').trim().toLowerCase()); if (hit && !woke.some((y) => y.p === hit.p)) woke.push({ p: hit.p, stage: stageNamed(hit.p, x.stage), detail: typeof x.how === 'string' ? x.how.trim().slice(0, 160) : '' }); }
    const own = woke.reduce((data, x) => withGift({ data }, x.p, 'awake', { stage: x.stage, detail: x.detail }), cur.data);
    const found = woke.length > 0 || ids.length > (cur.data.gear || []).length || Object.keys(vals).length > Object.keys(cur.data.params || {}).length || placed;
    if (found) Entities.update(id, { data: { ...own, ...(ids.length ? { gear: ids } : {}), ...(Object.keys(vals).length ? { params: vals } : {}), ...(placed ? { standing } : {}) } }, { source: 'ai' });
  });
  return { change: why };
}

// sheet: also draw the character sheet and split it into views, once the look and outfit are written.
// Someone the AI places in a group with uniforms is left undressed and undrawn until the user picks (data.outfitAsk).
// gear: false when what they carry is settled already, even if that is nothing.
// change: the transformation already planned for them, '' for none. Left out, it is decided here.
export async function writeProfile(sid, { id, concept = '', change, sheet, batch, stats: rates = true, gear = true }, { signal, step }) {
  const start = Entities.get(id);
  if (!start || start.seriesId !== sid || start.type !== 'character') throw new Error('Character not found');
  const alone = Entities.byType(sid, 'character').length < 2, g0 = graphOf(sid);
  const todo = BATCHES.map((ids) => ids.filter((x) => (x !== 'bonds' || !alone) && blanksIn(start, [x], g0).some((k) => !OPTIONAL.has(k) || ESSENTIALS[x]?.includes(k)))).filter((b) => b.length);
  const wantsGear = gear && !armed(start, g0) && !isFiller(start);
  if (wantsGear || asksChange(start, change) || openParams(start, g0).length || openLadders(start, g0).length || (gear && openGifts(start, g0).length)) {
    // Rank decides the uniform, so where there are uniforms it is settled right after the profile, before the look and the sheet.
    const all = Object.values(g0), early = all.some((x) => x.type === 'uniform') && (openParams(start, g0).some(isRankParam) || all.some((x) => x.type === 'faction' && x.data.ranks?.length));
    todo.splice(early ? +!!todo[0]?.includes('core') : todo.length, 0, 'extras');
  }
  const formsFor = (why) => { if (why && isEmpty(Entities.get(id)?.data.forms)) { planned = why; return true; } return false; };
  let planned = '';
  if (formsFor(change)) todo.push(['forms']);
  // Last, when there is a past, a rank and a role to judge from. stats: false when the caller rates a whole cast at once.
  if (rates && unrated(start, g0).length) todo.push('stats');
  const about = [
    concept.trim() && `Concept: ${concept.trim()}`,
    start.data.likeness?.length && 'Based on the attached likeness photo',
  ].filter(Boolean).join('. ');

  // Ask for some fields and save the ones still blank. Returns how many were filled.
  const write = async (ids, only) => {
    const e = Entities.get(id); if (!e) throw gone();
    const instruction = [about, ids.includes('forms') && `One transformation, the one the story needs: ${planned}`, 'Write the complete character: give every field listed a value. Leave one empty only if it cannot apply or would contradict what is written',
      placeholder(e.name) && 'Also invent a fitting name; put it in "name"'].filter(Boolean).join('. ') + '.';
    const { patch } = await draft(sid, { id, kind: 'section', section: ids.join('+'), only, tidy: false, instruction, signal });
    if (signal?.aborted) return 0;
    const { name, ...rest } = patch;
    return tx(() => {
      const cur = Entities.get(id); if (!cur) throw gone();
      const add = Object.fromEntries(Object.entries(rest).filter(([k, v]) => only.includes(k) && !isEmpty(v) && isEmpty(cur.data[k])));
      if (only.includes('palette') && !isEmpty(rest.palette) && missingParts(cur.data).length) add.palette = fillColors(cur.data.palette, rest.palette);
      if (add.outfits) add.outfits = add.outfits.slice(0, 1);
      // The clan's locked colors, except where the user already chose.
      if (['palette', 'hair', 'eyes', 'skin'].some((k) => k in add)) {
        const keep = new Set([...lockedOf(cur.data).map((c) => c.part), ...['hair', 'eyes', 'skin'].filter((k) => !isEmpty(cur.data[k]))]);
        const now = { ...cur, data: { ...cur.data, ...add } }, fit = withTraits(now, graphOf(sid), { keep });
        for (const k of ['palette', 'hair', 'eyes', 'skin']) if (fit[k] !== now.data[k]) add[k] = fit[k];
      }
      Entities.update(id, { name: name && placeholder(cur.name) ? name : cur.name, data: materializeRefs(sid, 'character', { ...cur.data, ...add }, 'ai') }, { source: 'ai' });
      return Object.keys(add).length;
    });
  };

  let done = 0, failed = 0, skipped = 0, last;
  // Drawn while the other sections are written, since a picture takes as long as several of them.
  const draw = !!sheet && await canDraw();
  let art, drawn, sheetError = '', artFrom, finished = false;
  const waits = () => { const g = graphOf(sid); return !!g[id] && undecided(g[id], g); };
  const startArt = () => {
    if (!draw || art || waits()) return;
    artFrom = Date.now();
    art = autoSheet(sid, id, signal).then((r) => { drawn = r; sheetError = r?.why || ''; }, (err) => { if (!signal?.aborted) { failed++; sheetError = err.message; last = new Error(`Character sheet: ${err.message}`); } })
      .then(() => { finished = true; step({ done: ++done, failed }); });
  };

  let total = todo.length + (draw ? 1 : 0);
  step({ total, done: 0 });
  let waited = false;
  for (const ids of todo) {
    waited ||= ids.includes('outfits') && waits();
    const extras = ids === 'extras', stats = ids === 'stats';
    step({ current: extras || stats ? ids : ids[0], itemStarted: Date.now(), note: extras ? 'Weapons & tools' : stats ? 'Stats' : ids.map((x) => secs[x].label).join(', ') });
    try {
      if (extras) { const r = await writeExtras(sid, id, about, { change, gear, signal }); if (formsFor(r.change)) { todo.splice(todo.indexOf(ids) + 1, 0, ['forms']); step({ total: ++total }); } }
      else if (stats) await rateCast(sid, { ids: [id] }, { signal });
      else {
        const blanks = () => { const g = graphOf(sid); return blanksIn(g[id] || { data: {} }, ids, g); };
        const got = await write(ids, blanks());
        if (signal?.aborted) return { ok: done, failed };
        // Models skip fields: ask once more for just the ones left out.
        const left = blanks().filter((k) => !OPTIONAL.has(k));
        const more = left.length ? await write(ids, left) : 0;
        if (left.length && !got && !more) throw blank(`Nothing usable came back for ${ids.map((x) => secs[x].label).join(', ')}.`);
      }
      if (signal?.aborted) return { ok: done, failed };
    } catch (err) {
      if (signal?.aborted) throw err;
      // Not signed in, or the record is gone: no other section will do better.
      if (err.code === 'no_provider' || !Entities.get(id)) throw err;
      failed++; last = err; if (err.blank && (ids === 'extras' || ids[0] === 'forms')) skipped++;
    }
    step({ current: '', done: ++done, failed });
    if (Array.isArray(ids) && ids.includes('look')) startArt();
  }
  if (waits()) {
    const e = Entities.get(id);
    Entities.update(id, { data: { ...e.data, outfitAsk: { batch: batch || id, sheet: !!sheet } } }, { source: 'ai' });
    if (draw) step({ total: total - 1 });
    return { ok: done - failed, failed, name: e.name, error: last?.message, ask: true };
  }
  // Answered with their own clothes while the rest was being written.
  if (waited && blanksIn(Entities.get(id) || { data: {} }, ['outfits'], graphOf(sid)).includes('outfits')) await write(['outfits'], ['outfits']).catch((err) => { if (signal?.aborted) throw err; failed++; last = err; });
  startArt();
  if (art && !finished) { step({ current: 'sheet', itemStarted: artFrom, note: 'Character sheet' }); await art; step({ current: '' }); }
  if (failed > skipped && failed === total) throw last;
  return { ok: done - failed, failed, skipped, name: Entities.get(id)?.name, error: last?.message, uncut: drawn?.uncut || [], problems: sheetError ? { [id]: sheetError } : {}, copy: !!sheet && !draw };
}
