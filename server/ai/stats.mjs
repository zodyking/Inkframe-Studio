// Character stats with AI: which ones a series needs, and what each character is worth.
// Characters are always rated next to each other, since a number only means something against the rest of the cast.
import { Entities, Series, tx } from '../db.mjs';
import { chat, safeJSON } from './providers.mjs';
import { arcText, bible } from '../../shared/story.js';
import { castOrder } from '../../shared/casting.js';
import { ranksOf } from '../../shared/uniforms.js';
import { cleanStats, findStat, statList, statText, statsFor, unrated } from '../../shared/stats.js';
import { giftLines } from '../../shared/gifts.js';
import { plain } from '../../shared/rich.js';

export const SCALE = '10 is an untrained civilian, 30 a trainee, 50 a solid professional, 70 an elite, 85 the best of a nation, 95 and up a living legend.';
const PER = 15, KNOWN = 16;
const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const clip = (s, n) => { const t = plain(String(s || '')).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const graphOf = (all) => Object.fromEntries(all.map((e) => [e.id, e]));
const read = (r) => safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')) || {};

// Stats that fit how fights work in this story. Nothing is saved: the page shows them to be changed first.
export async function suggestStats(sid, { signal } = {}) {
  const series = Series.get(sid); if (!series) throw new Error('Series not found');
  const all = Entities.all(sid), g = graphOf(all), of = (t) => all.filter((e) => e.type === t);
  const facts = [
    ...of('world').slice(0, 3).map((w) => `World ${w.name}: ${[clip(w.data.summary, 300), w.data.powerSystem && `Power system: ${clip(w.data.powerSystem, 900)}`, ...arr(w.data.laws).slice(0, 6).map((l) => l.rule)].filter(Boolean).join(' ')}`),
    of('power').length && `Powers: ${of('power').slice(0, 25).map((p) => `${p.name}${p.data.kind ? ` (${p.data.kind})` : ''}`).join(', ')}`,
    ...of('lore').filter((l) => ['Magic', 'Technology', 'Species'].includes(l.data.category)).slice(0, 6).map((l) => `${l.name}: ${clip(l.data.summary, 200)}`),
    `Abilities in use: ${[...new Set(of('character').flatMap((c) => arr(c.data.abilities).map((a) => a.name)).filter(Boolean))].slice(0, 40).join(', ') || 'none yet'}`,
    series.data?.story && `Story: ${clip(series.data.story, 1500)}`, arcText(series),
    statList(g).length && `Stats now: ${statList(g).map((p) => p.name).join(', ')}`,
  ].filter(Boolean).join('\n');
  const r = await chat({ task: 'records', json: true, signal, maxTokens: 1200,
    system: `You design the character stat sheet of an anime and manga series, like the data books fans know. ${bible(series)}\nChoose 6 to 8 stats that decide who wins in THIS story. Where nobody fights, conflicts are won in other ways: choose what decides them, such as nerve, influence, faith, cunning or patience, and leave out combat and powers. Use the story's own words for its energy, magic or fighting arts, and split them only where the story does. Add the plain ones it still needs. No two may measure the same thing. If the story is based on an existing work with known stats, use those. Reply with JSON only.\nShape: {"stats":[{"name":"1-2 words","meaning":"what it measures, 3-7 words"}]}`,
    messages: [{ role: 'user', content: facts }] });
  const had = new Set(), stats = arr(read(r).stats).map((x) => ({ name: clip(x?.name, 24), meaning: clip(x?.meaning, 80) })).filter((x) => { const k = x.name.toLowerCase(); return k && !had.has(k) && had.add(k); }).slice(0, 10);
  if (!stats.length) throw new Error('No stats came back. Try again.');
  return { stats };
}

// A new series gets its stats before anybody is rated. One that has some keeps them.
export async function setUpStats(sid, { signal } = {}) {
  if (statList(graphOf(Entities.all(sid))).length) return;
  const { stats } = await suggestStats(sid, { signal });
  if (signal?.aborted) return;
  tx(() => stats.forEach((x, order) => Entities.create(sid, 'param', x.name, { kind: 'stat', meaning: x.meaning, order, scope: 'series' }, 'ai')));
}

function brief(c, g) {
  const d = c.data, ranks = ranksOf(c, g).map((r) => r.name);
  return `${c.name}: ${[[d.role, d.age && `age ${d.age}`, d.species, d.occupation, ...ranks, ...arr(d.affiliation).map((x) => g[x]?.name)].filter(Boolean).join(', '), clip(d.summary || d.concept, 260), arr(d.traits).length && `Is ${d.traits.join(', ')}`,
    arr(d.abilities).length && `Can: ${d.abilities.slice(0, 8).map((a) => `${a.name}${a.rank ? ` [${a.rank}]` : ''}${a.description ? `, ${clip(a.description, 80)}` : ''}`).join('; ')}`, ...giftLines(c, g, { track: 'manga', at: 0 }).map((x) => `Special ability, ${clip(x, 200)}`), d.backstory && `Past: ${clip(d.backstory, 260)}`].filter(Boolean).join('. ')}`;
}

// { character id: { stat id: 0-100 } } for these characters, at the start of the story.
export async function rate(sid, ids, { instruction = '', redo, signal } = {}) {
  const series = Series.get(sid), all = Entities.all(sid), g = graphOf(all), out = {};
  const people = ids.map((id) => g[id]).filter((c) => statsFor(c, g).length), asked = new Set(people.map((c) => c.id));
  let model;
  for (let i = 0; i < people.length; i += PER) {
    const part = people.slice(i, i + PER);
    // Whoever has numbers already sets the measure for the rest, this very run included.
    const known = castOrder(all.filter((c) => c.type === 'character' && (!asked.has(c.id) || out[c.id]))).map((c) => (out[c.id] ? { ...c, data: { ...c.data, stats: { ...c.data.stats, ...out[c.id] }, growth: [] } } : { ...c, data: { ...c.data, growth: [] } })).map((c) => ({ c, t: statText(c, g) })).filter((x) => x.t).slice(0, KNOWN);
    const used = statList(g).filter((p) => part.some((c) => statsFor(c, g).includes(p)));
    const r = await chat({ task: 'records', json: true, signal, maxTokens: 1000 + part.length * 160,
      system: `You rate the characters of an anime and manga series for its data book. ${bible(series)}\nSTATS:\n${used.map((p) => `${p.name}${p.data.meaning ? `: ${p.data.meaning}` : ''}`).join('\n')}\nGive every stat listed for a character a whole number from 0 to 100, as they are at the START of the story. ${SCALE} Judge from what is written: role, age, training, rank, abilities, past. Rate them without a special ability in use: what it adds is counted apart. Being the protagonist earns nothing. Give everybody a shape of their own with real weak points, never flat numbers, and keep them right against each other${known.length ? ' and against ALREADY RATED' : ''}. Reply with JSON only.\nShape: {"characters":[{"name":"","stats":{"stat name":50}}]}`,
      messages: [{ role: 'user', content: [instruction && `Direction: ${instruction}`, known.length && `ALREADY RATED:\n${known.map((x) => `${x.c.name}: ${x.t}`).join('\n')}`,
        `RATE:\n${part.map((c) => { const now = !redo && statText({ ...c, data: { ...c.data, growth: [] } }, g); return `${brief(c, g)}\n  Stats: ${statsFor(c, g).map((p) => p.name).join(', ')}${now ? `\n  Fixed by the author, rate the others around them: ${now}` : ''}`; }).join('\n')}`].filter(Boolean).join('\n\n') }] });
    const got = arr(read(r).characters); model = r.model;
    for (const [k, c] of part.entries()) {
      const x = got.find((y) => text(y?.name).toLowerCase() === c.name.toLowerCase()) || (got.length === part.length && got[k]); if (!x?.stats || typeof x.stats !== 'object') continue;
      const mine = new Set(statsFor(c, g).map((p) => p.id));
      const v = cleanStats(Object.fromEntries(Object.entries(x.stats).map(([n, val]) => [findStat(g, n)?.id, val]).filter(([id]) => mine.has(id))));
      if (Object.keys(v).length) out[c.id] = v;
    }
  }
  return { stats: out, model };
}

// The Stats tab: a draft to look over. Blanks are filled; a direction may change what is there.
export async function draftStats(sid, c, { instruction = '', signal } = {}) {
  const g = graphOf(Entities.all(sid));
  if (!statsFor(c, g).length) throw new Error('Choose the stats of this series first');
  const redo = !!instruction.trim() || !unrated(c, g).length, { stats, model } = await rate(sid, [c.id], { instruction, redo, signal });
  if (!stats[c.id]) throw new Error('The AI sent no usable stats. Try again.');
  return { patch: { stats: redo ? { ...c.data.stats, ...stats[c.id] } : { ...stats[c.id], ...c.data.stats } }, model, seen: false, base: { stats: c.data.stats ?? null, growth: c.data.growth ?? null } };
}

// Everyone still without numbers, saved as they come. What somebody typed always stays.
export async function rateCast(sid, { ids } = {}, { signal, step = () => {} } = {}) {
  const g = graphOf(Entities.all(sid)), people = castOrder(Object.values(g).filter((c) => c.type === 'character' && (!ids || ids.includes(c.id)) && unrated(c, g).length));
  let ok = 0, done = 0; const names = [];
  step({ total: people.length, done: 0 });
  for (let i = 0; i < people.length; i += PER) {
    const part = people.slice(i, i + PER).map((c) => c.id), { stats } = await rate(sid, part, { signal });
    if (signal?.aborted) break;
    tx(() => { const now = graphOf(Entities.all(sid)); for (const id of part) {
      const c = now[id]; if (!c || !stats[id]) continue;
      const had = cleanStats(c.data.stats), next = { ...stats[id], ...had }; if (Object.keys(next).length === Object.keys(had).length) continue;
      Entities.update(id, { data: { ...c.data, stats: next } }, { source: 'ai' }); ok++; names.push(c.name);
    } });
    done += part.length; step({ done, failed: done - ok });
  }
  if (people.length && !ok && !signal?.aborted) throw new Error('The AI sent no usable stats. Try again.');
  return { ok, failed: people.length - ok, names };
}
