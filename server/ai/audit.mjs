// The AI half of the checker (the free half is shared/audit.js). It judges what rules can't: whether a listed
// power is a chore, whether a thing is filed as the right kind, facts that contradict, holes in the plot.
// Tokens: a record is sent as one short line, only when it changed since it was last read, many to a request,
// and the reply names problems only. A series nobody edited costs nothing to check.
import { Audits, Entities, Series, uid } from '../db.mjs';
import { TYPES, fieldOf, fieldsOf, isEmpty, isId } from '../../shared/schema.js';
import { abilityFlag, goTo, kindFlag, watched } from '../../shared/audit.js';
import { castOrder, peopleOf } from '../../shared/casting.js';
import { lifeOf, lifeText } from '../../shared/life.js';
import { relationText } from '../../shared/relations.js';
import { arcText, bible, gist, hasStory, inOrder, titled } from '../../shared/story.js';
import { plain } from '../../shared/rich.js';
import { sig } from '../../shared/director.js';
import { chat, safeJSON } from './providers.mjs';

const PER = 20, KNOWN = 15, NEAR = 700, FAR = 160;
const arr = (v) => (Array.isArray(v) ? v : []);
const clip = (s, n) => { const t = plain(String(s ?? '')).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const graphOf = (all) => Object.fromEntries(all.map((e) => [e.id, e]));

// ---------- Records ----------
const DULL = new Set(['pronunciation', 'aliases', 'birthday', 'catchphrases', 'concept', 'motto', 'likes', 'dislikes', 'wearStyle', 'visualStyle', 'entrance', 'stats', 'growth', 'gifts', 'boosts']);
const read = (type) => fieldsOf(type).filter((f) => !DULL.has(f.k) && !['colors', 'images', 'unlock'].includes(f.t) && !(f.voice && !f.story && !f.visual));
const contents = (e) => read(e.type).filter((f) => !isEmpty(e.data[f.k]));
export const recordSig = (e) => sig([e.name, contents(e).map((f) => [f.k, e.data[f.k]])]);

function line(e, n, g) {
  const name = (v) => g[v]?.name || (isId(v) ? '' : v);
  const say = (f) => {
    const v = e.data[f.k];
    if (f.t === 'ref') return name(v);
    if (f.t === 'refs') return arr(v).map(name).filter(Boolean).slice(0, 8).join(', ');
    if (f.t === 'tags') return arr(v).slice(0, 8).join(', ');
    if (f.t !== 'list') return clip(v, f.t === 'long' ? 180 : 60);
    if (f.k === 'relations') return arr(v).filter((r) => g[r.target]).slice(0, 8).map((r) => relationText(r, e.name, g[r.target].name)).join('; ');
    if (f.k === 'abilities') return arr(v).slice(0, 12).map((a, i) => `a${i + 1} ${a.name || '?'}: ${clip(a.description, 70)}`).join('; ');
    if (f.k === 'life') return arr(v).filter((x) => x.event).slice(0, 8).map((x) => `${x.event}${+x.unlock?.manga ? ` in chapter ${x.unlock.manga}` : ''}${+x.unlock?.anime ? ` in episode ${x.unlock.anime}` : ''}${x.detail ? `: ${clip(x.detail, 50)}` : ''}`).join('; ');
    const key = f.of.find((s) => ['text', 'long'].includes(s.t))?.k;
    return arr(v).slice(0, 6).map((x) => clip(x[key], 50)).filter(Boolean).join('; ');
  };
  return `#${n} ${e.name} (${e.type})${contents(e).map((f) => { const t = say(f); return t ? ` | ${f.k}=${t}` : ''; }).join('')}`;
}
const brief = (e) => [`${e.name} (${e.type})`, ...['kind', 'role', 'status', 'age'].map((k) => e.data[k] && `${k}=${e.data[k]}`), e.data.summary && clip(e.data.summary, 80)].filter(Boolean).join(' | ');

const RECORD_RULES = `You check the database of an anime and manga series for mistakes. Each line is one record: #number, name, type, then field=value. Report only clear mistakes a careful editor would fix. Fantasy, exaggeration, mystery and unusual choices are not mistakes. Blank fields, wording, spelling and quality are not your concern. A character's status is how they start the story; life holds what happens later, so those two may differ. When unsure, leave it out. Most records are fine.
"k" is one of:
- "chore": an entry in abilities (a1, a2...) that is an ordinary everyday task, hobby or job duty anyone could do, not a power, technique or trained combat skill. Give "a".
- "kind": the record's kind is wrong for what it is. Give "to", one of the kinds listed for its type. An item is a Weapon only if it is meant for fighting, and a Tool only if work or a mission is done with it. Food is Consumable, letters, books and photos are Document, clothes and keepsakes are Other.
- "field": a value sits in a field it does not belong to. Give "f" with that field.
- "conflict": two facts cannot both be true. Give "f" with the fields on this record and, if the other fact is on another record, "with" its exact name and "wf" its fields.
"say" tells the user what is wrong in under 14 words, using names, never numbers.
Reply with JSON only: {"flags":[{"r":record number,"k":"","a":"","to":"","f":[],"with":"","wf":[],"say":""}]}, leaving out what does not apply. Nothing wrong: {"flags":[]}`;

const kindsFor = (types) => types.map((t) => { const o = fieldOf(t, 'kind')?.opts; return o && `${t}: ${o.join('|')}`; }).filter(Boolean).join('\n');

async function ask(task, system, user, signal, maxTokens) {
  const r = await chat({ task, json: true, system, messages: [{ role: 'user', content: user }], signal, maxTokens });
  const out = safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, ''));
  if (!Array.isArray(out?.flags)) throw Object.assign(new Error('The check came back unreadable. Try again, or pick another model in Settings.'), { code: 'bad_reply' });
  return { out, cost: +r.usage?.cost || 0 };
}

async function readRecords(batch, g, signal) {
  const inside = new Set(batch.map((e) => e.id)), near = new Set();
  // The records these ones point at, in a few words, so a contradiction across two of them shows.
  for (const e of batch) for (const f of read(e.type)) { const v = e.data[f.k]; for (const id of f.t === 'ref' ? [v] : f.t === 'refs' ? arr(v) : f.k === 'relations' ? arr(v).map((r) => r.target) : []) if (g[id] && !inside.has(id)) near.add(id); }
  const types = [...new Set(batch.map((e) => e.type))], kinds = kindsFor(types);
  const { out, cost } = await ask('audit', RECORD_RULES, [
    kinds && `KINDS\n${kinds}`, `RECORDS\n${batch.map((e, i) => line(e, i + 1, g)).join('\n')}`,
    near.size && `ALSO KNOWN (do not check, only compare)\n${[...near].slice(0, KNOWN).map((id) => brief(g[id])).join('\n')}`,
  ].filter(Boolean).join('\n\n'), signal, 3000);
  const byName = new Map([...near, ...inside].map((id) => [g[id].name.toLowerCase(), g[id]])), found = [];
  for (const x of out.flags) {
    const e = batch[Number(String(x?.r).replace(/\D/g, '')) - 1]; if (!e) continue;
    const say = clip(x.say, 140), ks = (o, l) => [...new Set([].concat(l || []).map(String))].filter((k) => read(o.type).some((f) => f.k === k) && !isEmpty(o.data[k])).slice(0, 3);
    if (x.k === 'chore') {
      const a = arr(e.data.abilities)[Number(String(x.a).replace(/\D/g, '')) - 1];
      if (a?.id && a.name && e.type === 'character') found.push({ ...abilityFlag(e, a, say, 1), item: a.id });
    } else if (x.k === 'kind') {
      const to = fieldOf(e.type, 'kind')?.opts.find((o) => o.toLowerCase() === String(x.to).toLowerCase()), f = to && e.data.kind && kindFlag(e, to, say, 1);
      if (f) found.push({ ...f, kind: e.data.kind });
    } else if ((x.k === 'field' || x.k === 'conflict') && say) {
      const f = ks(e, x.f); if (!f.length) continue;
      const o = x.k === 'conflict' && byName.get(String(x.with || '').toLowerCase()), wf = o && o !== e ? ks(o, x.wf) : [];
      const keys = [[e.id, f, watched(e, f)], ...(wf.length ? [[o.id, wf, watched(o, wf)]] : [])];
      found.push({ id: `${x.k}:${keys.map(([id, l]) => `${id}.${[...l].sort().join('+')}`).sort().join('-')}`, group: 'wrong', weight: x.k === 'conflict' ? 3 : 2, about: e.id, text: say, detail: `${e.name}: ${f.map((k) => fieldOf(e.type, k).label.toLowerCase()).join(', ')}${wf.length ? `. ${o.name}: ${wf.map((k) => fieldOf(o.type, k).label.toLowerCase()).join(', ')}` : ''}`, keys, sig: sig(keys.map((k) => k[2])), go: goTo(e, f[0]), ai: 1 });
    }
  }
  return { found, cost };
}

// ---------- The plot ----------
const told = (all) => ['chapter', 'episode'].flatMap((t) => inOrder(all.filter((e) => e.type === t && gist(e))));
const unitSig = (e) => sig([e.data.number, gist(e, 1e5), e.data.hook, arr(e.data.changes).map((c) => [c.who, c.text, c.event]), [...peopleOf(e)].sort()]);
const code = (e) => `${e.type === 'chapter' ? 'M' : 'A'}${e.data.number || 0}`;

const PLOT_RULES = `You are the continuity editor of an anime and manga series. Find holes in the plot: something that contradicts an earlier chapter, somebody who knows, has or does what they can't by then, somebody dead, absent or not yet introduced who acts, a setup or question the story drops although later parts should have dealt with it, a broken rule of the world, a jump nothing explains. Report only real problems a reader would notice. A question the story is still leaving open, and anything later parts can still answer, is not a hole. Manga (M) and anime (A) are separate tellings: never compare one with the other. At most 8, the worst first.
"at": the codes of the chapters or episodes involved, the one to fix first. "who": names involved. "say": the hole in under 12 words. "why": what clashes, in under 25 words. "w": 3 breaks the story, 2 noticeable, 1 small.
"keep": ids under STILL OPEN that are still true. Leave out those that are fixed. Do not report again anything under STILL OPEN or DISMISSED.
Reply with JSON only: {"keep":["p1"],"flags":[{"at":["M2"],"who":[],"say":"","why":"","w":2}]}`;

async function readPlot(series, all, g, changed, state, signal) {
  const units = told(all), spots = units.flatMap((e, i) => (changed.has(e.id) ? [i - 1, i, i + 1] : [])), near = new Set(spots);
  const cast = castOrder(all.filter((e) => e.type === 'character' && units.some((u) => peopleOf(u).has(e.id)))).slice(0, 30);
  const open = state.flags.filter((f) => f.plot && g[f.about]), off = Object.entries(state.ignored).filter(([k]) => k.startsWith('plot:')).map(([, x]) => x.text).slice(-20);
  const laws = all.filter((e) => e.type === 'world').flatMap((w) => arr(w.data.laws).map((l) => clip([l.rule, l.detail].filter(Boolean).join(': '), 120))).slice(0, 10);
  const { out, cost } = await ask('auditPlot', PLOT_RULES, [
    bible(series), hasStory(series) && `STORY PLAN\n${clip(series.data.story, 2500)}`, arr(series.data.arcs).length && `ARCS\n${clip(arcText(series), 1500)}`,
    laws.length && `RULES OF THE WORLD\n${laws.join('\n')}`, cast.length && `CAST\n${cast.map((c) => [brief(c), ...['manga', 'anime'].map((t) => { const l = lifeOf(c, all, t).slice(0, 6).map((x) => clip(lifeText(x, g, t), 90)).join('; '); return l && `${t}: ${l}`; })].filter(Boolean).join(' | ')).join('\n')}`,
    `TOLD SO FAR\n${units.map((e, i) => [`${code(e)} ${titled(e)}: ${gist(e, near.has(i) ? NEAR : FAR)}`, near.has(i) && e.data.hook && `ends on: ${clip(e.data.hook, 120)}`, ...arr(e.data.changes).filter((c) => g[c.who] && c.text).map((c) => `after it, ${g[c.who].name}: ${clip(c.text, 80)}`)].filter(Boolean).join(' | ')).join('\n')}`,
    open.length && `STILL OPEN\n${open.map((f, i) => `p${i + 1} ${f.text}. ${f.detail}`).join('\n')}`, off.length && `DISMISSED\n${off.join('\n')}`,
  ].filter(Boolean).join('\n\n'), signal, 2500);
  const by = new Map(units.map((e) => [code(e), e])), keep = new Set(arr(out.keep).map(String));
  const found = out.flags.slice(0, 8).flatMap((x) => {
    const at = [].concat(x?.at || []).map((c) => by.get(String(c).toUpperCase())).filter(Boolean), text = clip(x?.say, 120); if (!at.length || !text) return [];
    return [{ id: `plot:${uid()}`, group: 'plot', weight: [1, 2, 3].includes(+x.w) ? +x.w : 2, about: at[0].id, text, detail: clip(x.why, 220), go: goTo(at[0], arr(at[0].data.script?.scenes).length ? 'script' : 'summary'), plot: 1, ai: 1 }];
  });
  return { found: [...open.filter((f, i) => keep.has(`p${i + 1}`)), ...found], cost };
}

// ---------- One check ----------
function pending(all, seen) {
  const order = (e) => `${e.type}|${e.data.affiliation?.[0] || e.data.world || ''}|${e.name}`; // clanmates side by side
  const records = all.filter((e) => TYPES[e.type] && contents(e).length > 1 && seen[e.id] !== recordSig(e)).sort((a, b) => (order(a) < order(b) ? -1 : 1));
  return { records, units: told(all).filter((e) => seen[e.id] !== unitSig(e)) };
}
export function due(sid) { const { records, units } = pending(Entities.all(sid), Audits.get(sid).seen); return records.length + units.length; }

// all: read everything again. Whatever a failed request held stays due.
export async function auditSeries(sid, { all: again } = {}, { signal, step }) {
  const series = Series.get(sid); if (!series) throw new Error('Series not found');
  const all = Entities.all(sid), g = graphOf(all), start = Audits.get(sid), { records, units } = pending(all, again ? {} : start.seen);
  const batches = Array.from({ length: Math.ceil(records.length / PER) }, (_, i) => records.slice(i * PER, i * PER + PER)), total = batches.length + (units.length ? 1 : 0);
  let done = 0, failed = 0, cost = 0, last;
  if (total) step({ total, done });
  const work = async (note, fn) => {
    step({ note, current: note, itemStarted: Date.now() });
    try { cost += await fn(); } catch (e) { if (signal?.aborted || e.code === 'no_provider') throw e; failed++; last = e; }
    step({ done: ++done, failed, current: '' });
  };
  for (const b of batches) await work('Records', async () => {
    const r = await readRecords(b, g, signal), ids = new Set(b.map((e) => e.id));
    Audits.change(sid, (v) => { for (const e of b) v.seen[e.id] = recordSig(e); v.flags = [...v.flags.filter((f) => f.plot || !ids.has(f.about)), ...r.found]; });
    return r.cost;
  });
  if (units.length) await work('Story', async () => {
    const r = await readPlot(series, all, g, new Set(units.map((e) => e.id)), Audits.get(sid), signal);
    Audits.change(sid, (v) => { for (const e of units) v.seen[e.id] = unitSig(e); v.flags = [...v.flags.filter((f) => !f.plot), ...r.found]; });
    return r.cost;
  });
  if (failed && failed === total) throw last;
  Audits.change(sid, (v) => { v.at = Date.now(); v.cost = cost; for (const id in v.seen) if (!g[id]) delete v.seen[id]; });
  return { read: records.length + units.length, failed, error: last?.message, cost };
}
