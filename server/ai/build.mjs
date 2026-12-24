// Builds a new series from its plan: world, codex, story, characters, then the first episode or chapter up to its
// pictures. Everything is saved as it lands and only what is missing is made, so a stopped build carries on.
import { Entities, Series, materializeRefs, tx } from '../db.mjs';
import { TYPES, fieldsOf, isEmpty, normalizeData } from '../../shared/schema.js';
import { DEFAULTS } from '../../shared/mapgen.js';
import { layOut } from '../../shared/layout.js';
import { mapsOf, artOf } from '../../shared/world.js';
import { arcsOf, unitName } from '../../shared/story.js';
import { approve, builtFrom, planJobs, writtenFrom } from '../../shared/director.js';
import { hasArt } from '../../shared/charprompt.js';
import { sampleOf } from '../../shared/style.js';
import { CUE_RULE, cued } from '../../shared/living.js';
import { UNNAMED, cleanQuestion, lengthOf, phasesOf, recapOf, storyText } from '../../shared/wizard.js';
import { chat, route, safeJSON } from './providers.mjs';
import { draft, drawSample, generateFor, pool } from './media.mjs';
import { writePlaces } from './atlas.mjs';
import { drawEmblem } from './emblems.mjs';
import { drawTitle } from './titleart.mjs';
import { titleOf } from '../../shared/title.js';
import { writeProfile } from './profile.mjs';
import { fillSimple } from './cast.mjs';
import { isFiller, trackOf } from '../../shared/casting.js';
import { faceData } from '../../shared/showrunner.js';
import { rateCast, setUpStats } from './stats.mjs';
import { writeStory } from './story.mjs';
import { makeEpisode } from './episode.mjs';
import * as director from './director.mjs';
import { decisionsText, getSetup, saveSetup } from './setup.mjs';

const MAX_QUESTIONS = 2;
const got = (id) => (id ? Entities.get(id) : null);
const low = (s) => String(s || '').trim().toLowerCase();
const all = (sid) => Entities.all(sid);
const graph = (sid) => Object.fromEntries(all(sid).map((e) => [e.id, e]));
const byName = (sid, type, name) => (low(name) ? all(sid).find((e) => e.type === type && low(e.name) === low(name))?.id || '' : '');
const setData = (id, fn) => { const e = got(id); if (e) Entities.update(id, { data: { ...e.data, ...fn(e.data, e) } }, { source: 'ai' }); };
const setSeries = (sid, fn) => { const s = Series.get(sid); if (!s) throw new Error('This series was deleted'); const { name, ...data } = fn(s.data, s); Series.update(sid, { name, data: { ...s.data, ...data } }); };
// Nothing connected, no credit or not signed in: every other request would fail the same way.
const dead = (err) => ['no_provider', 'no_credit'].includes(err?.code) || [401, 402, 403].includes(err?.status);

export async function build(sid, _, { signal, step }) {
  const start = getSetup(sid);
  if (!start.plan) throw new Error('There is no plan to build yet');
  if (start.build?.state === 'waiting') throw new Error('Answer the question first');
  const plan = start.plan, type = start.picks.medium, slot = type === 'episode' ? 'anime' : 'manga', pictures = !!(await route('imageChar'));
  const put = (fn) => saveSetup(sid, (s) => { s.build ||= { done: {}, made: {} }; fn(s.build, s); });
  put((b) => { b.state = 'running'; b.error = ''; b.trouble = 0; b.pictures = pictures; if (!pictures) delete b.done.art; });
  const made = () => getSetup(sid).build.made, keep = (k, v) => { put((b) => { b.made[k] = v; }); return v; };
  const stop = () => { if (signal.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' }); };
  const sheets = { uncut: [], problems: {} };

  let done = 0, total = 0, failed = 0, last;
  const count = (n) => { done = 0; total = n; step({ done: 0, total: n, failed: 0 }); };
  // A few at a time. One that fails is left for the next run; the rest go on, unless all of them would fail.
  const each = async (list, n, name, work) => {
    let streak = 0, over;
    await pool(list, n, async (x) => {
      if (over || signal.aborted) return;
      step({ current: String(x?.id || x?.name || x), itemStarted: Date.now(), note: name(x) });
      try { await work(x); streak = 0; } catch (err) { if (signal.aborted) return; failed++; last = err; streak++; if (dead(err) || streak >= 3) over = err; }
      step({ done: ++done, current: '' });
    });
    stop(); if (over) throw over;
  };
  const fill = async (id, about = '', skip = []) => {
    const e = got(id); if (!e) return;
    // Links and people are set by the plan. A field that would create more records is left alone, or half-made ones pile up.
    const only = fieldsOf(e.type).filter((f) => f.t !== 'images' && !f.manual && !f.create && !f.invent && !f.ranks && !skip.includes(f.k) && isEmpty(e.data[f.k])).map((f) => f.k);
    const sections = TYPES[e.type].sections.filter((s) => s.fields.some((f) => only.includes(f.k))).map((s) => s.id);
    if (!only.length) return;
    const { patch } = await draft(sid, { id, kind: 'section', section: sections.join('+'), only, tidy: false, instruction: `Write the complete entry. ${about}`.trim(), signal });
    stop();
    setData(id, (d) => Object.fromEntries(Object.entries(patch).filter(([k, v]) => only.includes(k) && !isEmpty(v) && isEmpty(d[k]))));
  };
  const spec = () => decisionsText(getSetup(sid));

  // Whether the author has to settle something before this part is made. Never more than twice, and never the same thing.
  const consult = async (id, about) => {
    const s = getSetup(sid);
    if (s.build.asked?.[id] || (s.decisions || []).length >= MAX_QUESTIONS) return;
    let q = null;
    try {
      const series = Series.get(sid);
      const r = await chat({ task: 'interview', json: true, signal, maxTokens: 500,
        system: 'You are the showrunner building an author\'s series. Before the next part is made, decide whether there is one open choice that changes the whole story, that only the author should make, and that nothing below settles. Different answers must lead to different scenes, and the question names the people it is about. Usually there is none. Never ask about names, looks or details you can decide yourself. Write in the author\'s language. Reply with JSON only: {"question":null} or {"question":{"text":"one question, under 25 words","choices":["3 answers, 2-14 words, very different from each other"]}}' + `\nIn "text" only: ${CUE_RULE}`,
        messages: [{ role: 'user', content: `Next part: ${about}\n\nINTERVIEW:\n${Object.values(s.brief).join('\n')}\n${spec()}\n\nCAST:\n${plan.cast.map((c) => `${c.name} (${c.role}): ${c.concept}`).join('\n')}\n\nSTORY:\n${String(series.data.story || storyText(plan.story)).slice(0, 5000)}\n\nFIRST: ${plan.first.summary}` }] });
      q = cleanQuestion(safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')));
    } catch (err) { stop(); if (dead(err)) throw err; } // the build does not need it
    stop();
    put((b, x) => { b.asked = { ...b.asked, [id]: true }; if (q) { b.state = 'waiting'; x.turns.push({ id: `q-${id}`, who: 'ai', kind: 'question', line: 'question', text: q.text, choices: q.choices, cues: { text: q.cues } }); } });
    if (q) throw Object.assign(new Error('waiting'), { waiting: true });
  };

  // The finished story, told back to the author by the narrator. It never holds up a build that is done.
  const recap = async () => {
    if (getSetup(sid).build.recap) return;
    step({ note: 'Your story, start to finish' });
    let out = null;
    try {
      const d = Series.get(sid).data, unit = got(made().unit), scenes = (unit?.data.script?.scenes || []).map((s) => [s.heading || s.title, s.summary || s.synopsis || s.action].filter((x) => typeof x === 'string').join(': ')).join('\n').slice(0, 6000);
      const r = await chat({ task: 'interview', signal, maxTokens: 900,
        system: `You are the narrator of an anime and manga studio. The author's series has just been made. Tell it back to them in 90 to 140 words, spoken aloud, like the opening of a great trailer that knows the whole story: who it is about, what their world is, what goes wrong, who stands with them and against them, what it costs, and how the first ${type} ends. Use the real names. Short spoken sentences, no headings, no lists, no praise, no questions to the author, nothing that is not in the material. End on the line that makes them want the next one. Write in the language of the material.\n\n${CUE_RULE}`,
        messages: [{ role: 'user', content: `SERIES: ${Series.get(sid).name}\n${d.logline || ''}\n\nSTORY:\n${String(d.story || storyText(plan.story)).slice(0, 7000)}\n\nCAST:\n${plan.cast.map((c) => `${c.name} (${c.role}): ${c.concept}`).join('\n')}${plan.recurring?.length ? `\nAROUND THEM: ${plan.recurring.map((c) => `${c.name} (${c.concept})`).join('; ')}` : ''}\n\nFIRST ${type.toUpperCase()}: ${unit?.name || plan.first.title}\n${unit?.data.synopsis || plan.first.summary}\n${scenes}\nLast moment: ${plan.first.hook}` }] });
      const c = cued(String(r.text || '').replace(/[*#_`]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 1800)); if (c.text.length > 80) out = c;
    } catch (err) { stop(); }
    stop(); put((b) => { b.recap = out || { text: recapOf(plan), cues: [] }; });
  };

  // ---------- The parts ----------
  const PART = {
    async world() {
      setSeries(sid, (d, s) => ({ name: s.name === UNNAMED || !s.name ? plan.title || s.name : s.name, logline: d.logline || plan.logline, genre: d.genre?.length ? d.genre : plan.genre, tone: d.tone || plan.tone, audience: d.audience || plan.audience }));
      const m = made();
      const world = got(m.world)?.id || keep('world', byName(sid, 'world', plan.world.name) || Entities.create(sid, 'world', plan.world.name, normalizeData('world', { summary: plan.world.summary, era: plan.world.era, tone: plan.tone, genre: plan.genre, powerSystem: plan.world.powerSystem }), 'ai').id);
      if (!mapsOf(world, graph(sid)).length) tx(() => {
        const proc = { ...DEFAULTS, ...plan.map, seed: (parseInt(sid.slice(0, 6), 16) || 7) % 9973 + 1 };
        Entities.create(sid, 'map', plan.world.name, { world, procedural: proc }, 'ai');
        for (const r of layOut({ regions: plan.nations }, proc)) {
          const nation = Entities.create(sid, 'location', r.name, normalizeData('location', { world, kind: r.kind, color: r.color, pin: r.pin, area: r.area, summary: r.summary, climate: r.climate, government: r.government, culture: r.culture }), 'ai').id;
          for (const p of r.places) Entities.create(sid, 'location', p.name, normalizeData('location', { parent: nation, kind: p.kind, summary: p.summary, pin: p.pin }), 'ai');
        }
      });
      const places = all(sid).filter((e) => e.type === 'location'), art = pictures ? places.filter((l) => !artOf(l)) : [];
      count(places.length + art.length + 1 + (pictures ? 3 : 0));
      // The style comes first: every other picture is drawn after it.
      if (pictures && !sampleOf(Series.get(sid).data, slot)) await each(['Art style'], 1, (x) => x, () => drawSample(sid, { slot }, signal)); else if (pictures) step({ done: ++done });
      // The title on the book. Without it the book has the name in type, so a build never waits for one that won't come out.
      if (pictures && !titleOf(Series.get(sid))) await each(['Title'], 1, () => 'The title on your book', async () => { try { await drawTitle(sid, {}, signal); } catch (err) { if (signal.aborted || dead(err)) throw err; } }); else if (pictures) step({ done: ++done });
      await Promise.all([
        each([world], 1, () => plan.world.name, (id) => fill(id)),
        writePlaces(sid, { world, scenes: true }, { signal, step: (p) => p.note && step({ note: p.note }) }).then((r) => { if (r.failed) { failed += r.failed; last = new Error(r.error); } done += places.length; step({ done }); }),
      ]);
      stop();
      if (pictures) {
        if (!got(world).data.images?.length) await each([world], 1, () => plan.world.name, (id) => generateFor(sid, { id }, signal)); else step({ done: ++done });
        await each(art, 3, (l) => l.name, (l) => generateFor(sid, { id: l.id, place: got(l.id).data.scenes?.[0]?.id }, signal));
      }
    },

    async codex() {
      const m = made(), world = m.world, ids = { ...m.codex };
      const add = (t, x, data) => { const k = `${t}:${low(x.name)}`; if (!got(ids[k])) ids[k] = byName(sid, t, x.name) || Entities.create(sid, t, x.name, normalizeData(t, { summary: x.summary, ...data }), 'ai').id; return ids[k]; };
      tx(() => {
        for (const x of plan.groups) { const home = byName(sid, 'location', x.nation), base = byName(sid, 'location', plan.nations.find((n) => low(n.name) === low(x.nation))?.places[0]?.name); add('faction', x, { kind: x.kind, status: 'Active', ...(home ? { territory: [home] } : {}), ...(base ? { base } : {}) }); }
        for (const x of plan.powers) { const g = byName(sid, 'faction', x.group), id = add('power', x, { kind: x.kind, ...(g ? { factions: [g] } : {}) }); if (g) setData(g, (d) => ({ powers: [...new Set([...(d.powers || []), id])], ...(x.kind === 'Bloodline' ? { gifts: [...new Set([...(d.gifts || []), id])] } : {}) })); }
        for (const x of plan.creatures) add('creature', x, { kind: x.kind });
        for (const x of plan.items) add('item', x, { kind: x.kind });
        for (const x of plan.lore) add('lore', x, { category: x.category, world });
      });
      keep('codex', ids);
      const list = Object.values(ids).map(got).filter(Boolean);
      const wants = (e) => pictures && (e.type === 'faction' ? !e.data.crest?.length : ['power', 'item', 'creature'].includes(e.type) && !e.data.images?.length);
      count(list.length * 2 + 1);
      // What decides a fight here, read from the world and its powers. First, so a power can say which stats it changes.
      await each(['Stats'], 1, (x) => x, () => setUpStats(sid, { signal }));
      // An object does something special only when the plan says so.
      const special = new Map(plan.items.map((x) => [low(x.name), x.special]));
      await each(list, 3, (e) => e.name, (e) => { const s = special.get(low(e.name)); return e.type !== 'item' || s ? fill(e.id, s ? `What it does: ${s}.` : '') : fill(e.id, 'It is an ordinary object without powers.', ['abilities']); });
      await each(list, 3, (e) => e.name, async (e) => { const now = got(e.id); if (now && wants(now)) await (now.type === 'faction' ? drawEmblem(sid, { id: e.id }, signal) : generateFor(sid, { id: e.id }, signal)); });
    },

    async story() {
      // People first, so the story is written about them.
      const ids = { ...made().cast };
      tx(() => { for (const c of plan.cast) {
        const k = low(c.name); if (got(ids[k])) continue;
        const group = byName(sid, 'faction', c.group), home = byName(sid, 'location', c.nation);
        ids[k] = byName(sid, 'character', c.name) || Entities.create(sid, 'character', c.name, materializeRefs(sid, 'character', normalizeData('character', { role: c.role, gender: c.gender, age: c.age, concept: c.concept, ...(group ? { affiliation: [group] } : {}), ...(home ? { origin: home } : {}) }), 'ai'), 'ai').id;
      } });
      // The people around them come and go: a light record each, and out of the story until they enter.
      const faces = { ...made().faces };
      tx(() => { for (const c of plan.recurring || []) {
        const k = low(c.name); if (got(faces[k])) continue;
        const group = byName(sid, 'faction', c.group), home = byName(sid, 'location', c.nation);
        faces[k] = byName(sid, 'character', c.name) || Entities.create(sid, 'character', c.name, normalizeData('character', { ...faceData(c, trackOf(type), c.enters), ...(group ? { affiliation: [group] } : {}), ...(home ? { origin: home } : {}) }), 'ai').id;
      } });
      keep('faces', faces);
      for (const x of plan.groups) { const id = byName(sid, 'faction', x.name), leader = ids[low(x.leader)]; if (id && leader) setData(id, (d) => ({ leader: d.leader || leader })); }
      for (const x of plan.items) { const id = byName(sid, 'item', x.name), owner = ids[low(x.owner)]; if (id && owner) { setData(id, (d) => ({ owner: d.owner || owner })); setData(owner, (d) => ({ gear: [...new Set([...(d.gear || []), id])] })); } }
      keep('cast', ids); count(1); step({ note: 'The whole story, start to finish' });
      if (!Series.get(sid).data.story) {
        const r = await writeStory(sid, { instruction: [`Build the story on this:\n${storyText(plan.story)}`, `The first ${type}: ${plan.first.summary}`, spec()].filter(Boolean).join('\n\n'), signal });
        stop(); setSeries(sid, (d) => (d.story ? {} : r.patch));
      }
    },

    async cast() {
      await consult('cast', 'the full profiles of the cast: who they are, their pasts and what ties them together');
      const ready = { ...made().ready }, list = Object.values(made().cast).map(got).filter((e) => e && !ready[e.id]);
      const faces = Object.values(made().faces || {}).map(got).filter((e) => e && !ready[e.id]), parts = []; for (let i = 0; i < faces.length; i += 5) parts.push({ id: faces[i].id, people: faces.slice(i, i + 5) });
      const planned = new Map(plan.cast.map((c) => [low(c.name), c])), grounded = plan.powered === 'none';
      count(list.length + parts.length + 1);
      // The leads come first, so the others are written around them.
      const [first, rest] = [list.filter((e) => e.data.role === 'Protagonist'), list.filter((e) => e.data.role !== 'Protagonist')];
      const write = async (e) => {
        const c = planned.get(low(e.name)), can = c?.gift ? `What they can do: ${c.gift}` : grounded ? 'Nobody in this story has powers' : c?.gift === '' ? 'They have no powers' : '';
        const r = await writeProfile(sid, { id: e.id, concept: [e.data.concept, can, spec()].filter(Boolean).join('. '), change: grounded ? '' : c?.change, sheet: pictures && !hasArt(e), stats: false }, { signal, step: (p) => p.note && step({ note: `${e.name}: ${p.note}` }) });
        stop(); sheets.uncut.push(...(r.uncut || [])); Object.assign(sheets.problems, r.problems);
        if (r.failed > (r.skipped || 0)) throw new Error(r.error || `${e.name} is unfinished`);
        put((b) => { b.made.ready = { ...b.made.ready, [e.id]: true }; });
      };
      await each(first, 2, (e) => e.name, write); await each(rest, 3, (e) => e.name, write);
      // Five to a request and never drawn: a written look keeps them the same wherever they turn up.
      await each(parts, 3, (p) => p.people.map((e) => e.name).join(', '), async (p) => {
        const left = () => p.people.map((e) => got(e.id)).filter((e) => e && isEmpty(e.data.summary)), brief = 'The people around the leads of this story. They come and go, and each has a job, a home and a small story of their own.';
        for (let i = 0; i < 2 && left().length; i++) { await fillSimple(sid, left().map((e) => e.id), { prompt: brief }, signal); stop(); }
        const missing = left().map((e) => e.id);
        put((b) => { b.made.ready = { ...b.made.ready, ...Object.fromEntries(p.people.filter((e) => !missing.includes(e.id)).map((e) => [e.id, true])) }; });
        if (missing.length) throw new Error(`${got(missing[0]).name} is unfinished`);
      });
      // Everyone in one go, so the numbers are right against each other.
      await each(['Stats'], 1, (x) => x, () => rateCast(sid, { ids: [...Object.values(made().cast), ...Object.values(made().faces || {}).filter((id) => got(id) && !isFiller(got(id)))] }, { signal }));
      // Gear the profiles came up with is drawn too, so nobody holds something nobody has seen.
      if (pictures) { const bare = all(sid).filter((e) => e.type === 'item' && !e.data.images?.length); step({ total: total += bare.length }); await each(bare, 3, (e) => e.name, (e) => generateFor(sid, { id: e.id }, signal)); }
    },

    async script() {
      await consult('script', `the full script of the first ${type}`);
      const f = plan.first, cast = { ...made().faces, ...made().cast }, size = lengthOf(type, getSetup(sid).size);
      let id = got(made().unit)?.id;
      if (!id) {
        const old = Entities.byType(sid, type).find((e) => +e.data.number === 1), arc = arcsOf(Series.get(sid))[0]?.id;
        id = keep('unit', old?.id || Entities.create(sid, type, f.title || unitName({ type, data: { number: 1 } }), normalizeData(type, { number: 1, status: 'Idea', synopsis: f.summary, moments: f.moments, hook: f.hook, cast: f.cast.map((n) => cast[low(n)]).filter(Boolean), ...(arc ? { arc } : {}), ...(type === 'chapter' ? { pages: [], targetPages: size } : { scenes: [], targetMinutes: size }) }), 'ai').id);
      }
      count(1);
      if (got(id).data.script?.scenes?.length) return;
      const extras = plan.extras.length ? `Filler people who may appear: ${plan.extras.join(', ')}.` : '';
      const r = await draft(sid, { id, kind: 'script', instruction: [spec(), extras].filter(Boolean).join(' '), signal, onStep: (p) => step({ total: total = p.total || 1, done: done = p.done || 0, note: p.note || 'Writing scenes' }) });
      stop(); setData(id, (d, e) => { const next = { ...d, script: { ...(d.script || {}), scenes: r.patch.script.scenes } }; return { script: next.script, stages: writtenFrom({ ...e, data: next }) }; });
    },

    async board() {
      const id = made().unit; count(1);
      if (type === 'episode') { await makeEpisode(sid, { id, until: 'shots', signal, step: (p) => step({ ...(p.total ? { total: p.total } : {}), ...(p.done != null ? { done: p.done } : {}), note: 'Planning shots' }) }); stop(); return; }
      if (got(id).data.pages?.length) return;
      const r = await draft(sid, { id, kind: 'pages', signal, onStep: (p) => step({ total: p.total || 1, done: p.done || 0, note: 'Planning pages' }) });
      stop(); setData(id, (d, e) => { const next = { ...d, pages: r.patch.pages, stages: approve(e, 'script') }; return { pages: next.pages, stages: { ...next.stages, board: builtFrom({ ...e, data: next }).board } }; });
    },

    // Pictures only: no clips.
    async art() {
      const id = made().unit;
      if (type === 'episode') {
        const r = await makeEpisode(sid, { id, until: 'frames', signal, step: (p) => step({ ...(p.total ? { total: p.total } : {}), ...(p.done != null ? { done: p.done } : {}), note: p.note || 'Pictures' }) });
        stop(); if (r.failed) { failed += r.failed; last = new Error(r.stopped || r.error); } return;
      }
      setData(id, (d, e) => ({ stages: approve(e, 'board') }));
      for (let turn = 0; turn < 2; turn++) {
        const left = planJobs(got(id)).filter((j) => j.kind === 'image' && !j.done); if (!left.length) return;
        count(left.length); step({ note: 'Pages' });
        const r = await director.run(sid, { id, only: left.map((j) => j.id), signal, emit: (ev) => { if (ev.type === 'job' && ev.state !== 'running') step({ done: ++done }); } });
        stop(); if (r.stopped) throw new Error(r.stopped);
        if (turn && r.failed) { failed += r.failed; last = new Error(r.error); }
      }
    },
  };

  try {
    for (const p of phasesOf(getSetup(sid).build)) {
      if (getSetup(sid).build.done[p.id]) continue;
      failed = 0; last = null;
      put((b) => { b.phase = p.id; }); step({ phase: p.id, note: '', done: 0, total: 0 });
      await PART[p.id]();
      stop();
      put((b) => { if (failed) { b.trouble = (b.trouble || 0) + failed; b.error = last?.message || ''; } else b.done[p.id] = true; });
      // The parts after this one stand on it, unless only pictures are missing.
      if (failed && ['script', 'board'].includes(p.id)) throw last;
    }
    const open = phasesOf(getSetup(sid).build).some((p) => !getSetup(sid).build.done[p.id]);
    if (!open) await recap();
    put((b, s) => { b.state = open ? 'partly' : 'done'; b.phase = ''; if (!open) { b.error = ''; s.turns.push({ id: 'ready', who: 'ai', kind: 'ready', line: 'ready', text: '' }); } });
    return { ok: true, partly: open, unit: made().unit, type, sheets };
  } catch (err) {
    if (err.waiting) return { waiting: true, sheets };
    if (Series.get(sid)) put((b) => { b.state = signal.aborted ? 'paused' : 'failed'; b.error = signal.aborted ? '' : err.message; });
    throw err;
  }
}

// The author's answer to a question the build stopped for.
export function decide(sid, text) {
  text = String(text || '').trim().slice(0, 1500); if (!text) throw Object.assign(new Error('Write an answer first'), { status: 400 });
  return saveSetup(sid, (s) => {
    if (s.build?.state !== 'waiting') throw Object.assign(new Error('There is nothing to answer'), { status: 409 });
    const { text: q, choices } = s.turns.findLast((t) => t.kind === 'question');
    s.decisions = [...(s.decisions || []), { q, choices, a: text }];
    s.turns.push({ id: `a-${s.decisions.length}`, who: 'me', text }); s.build.state = 'paused';
  });
}
