// Looks records up on the web in the background: finds the page about each one, fills its fields from it,
// measures its colors on the official emblem, and brings the emblem in.
import { Entities, Series, History, tx, materializeRefs } from '../db.mjs';
import { TYPES, fieldsOf, isEmpty } from '../../shared/schema.js';
import { condense, emblemPicks, about } from '../../shared/webpage.js';
import { missingParts } from '../../shared/palette.js';
import { chat, safeJSON, webSearch } from './providers.mjs';
import { draft, pool } from './media.mjs';
import { mark, setCrest } from './emblems.mjs';
import * as web from './web.mjs';

const parse = (r) => safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')) || {};
const hasCrest = (type) => fieldsOf(type).some((f) => f.emblem);
const tinted = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(...c) - Math.min(...c) > 24; };
const calm = (signal, fallback) => (e) => { if (signal?.aborted) throw e; return fallback; };
export const canResearch = (type) => !!TYPES[type];

// Which published work this is, which wiki covers it, and what each record is called there.
async function plan(series, list, { where, instruction, signal }) {
  const s = series.data || {};
  const hosts = [], links = [];
  for (const x of String(where || '').split(/[\s,]+/).filter((x) => x.includes('.'))) { let u; try { u = web.webUrl(x); } catch { continue; } if (web.isWiki(u.hostname) && !/^\/wiki\/./.test(u.pathname)) hosts.push(u.hostname); else links.push(u.href); }
  const r = await chat({ task: 'research', json: true, signal, maxTokens: 3000,
    system: 'You plan web research for a manga and anime studio. Work out which existing published work the series is based on, if any, and what each record is called on its wiki. "wikis" holds host names of real wikis about that work, best first, such as "naruto.fandom.com"; leave it empty for an original story. "title" is the likely wiki page title. "query" is a web search for that record. Reply with JSON only: {"work":"","wikis":[""],"records":{"1":{"title":"","query":""}}}',
    messages: [{ role: 'user', content: `Series: ${series.name}\n${[s.logline, s.genre?.join?.(', ')].filter(Boolean).join('\n')}\n${where ? `Look here: ${where}\n` : ''}${instruction ? `Direction: ${instruction}\n` : ''}Records:\n${list.map((e, i) => `${i + 1}. ${e.name} (${TYPES[e.type].label}${e.data.kind ? `, ${e.data.kind}` : ''})`).join('\n')}` }] });
  const out = parse(r);
  return { work: String(out.work || ''), links, hosts: [...new Set([...hosts, ...[].concat(out.wikis || []).map((x) => String(x).replace(/^https?:\/\//, '').split('/')[0].toLowerCase())])].filter(web.isWiki).slice(0, 3),
    of: Object.fromEntries(list.map((e, i) => [e.id, { title: String(out.records?.[i + 1]?.title || e.name), query: String(out.records?.[i + 1]?.query || `${out.work || series.name} ${e.name}`) }])) };
}

async function pagesFor(e, p, signal) {
  const { title, query } = p.of[e.id], found = [];
  for (const url of p.links.slice(0, 3)) { const x = await web.read(url, { max: 60000, signal }).catch(calm(signal)); if (x?.text) found.push(x); }
  if (found.some((x) => about(`${x.title} ${x.text}`, e.name))) return found;
  for (const host of p.hosts) { const x = await web.wikiFind(host, title, e.name, signal).catch(calm(signal)); if (x?.text) return [x]; }
  for (const x of await web.search(query, { signal, paid: webSearch })) {
    if (found.length >= 2) break;
    if (/pinterest|youtube|tiktok|instagram|facebook|reddit|amazon|etsy/.test(x.url)) continue;
    const page = await web.read(x.url, { max: 60000, signal }).catch(calm(signal)), use = page?.text?.length > 200 ? page : x.text?.length > 200 ? { ...x, images: [] } : null;
    if (use && about(`${use.title} ${use.text}`, e.name)) found.push(use);
  }
  return found;
}

async function emblemFor(e, pages, p, signal) {
  const host = pages.find((x) => x.host)?.host || p.hosts[0], seen = [];
  if (host) {
    const page = pages.find((x) => x.host);
    const names = emblemPicks((page?.files || []).map((name) => ({ name })), e.name).map((x) => x.name).slice(0, 8);
    seen.push(...await web.wikiFileInfo(host, names, signal).catch(calm(signal, [])), ...await web.wikiFiles(host, `${e.name} symbol`, signal).catch(calm(signal, [])));
  }
  seen.push(...pages.flatMap((x) => (x.images || []).filter((i) => (!/\.svg(\?|$)/i.test(i.url) || /wikia\.nocookie\.net/.test(i.url)))));
  const picks = emblemPicks([...new Map(seen.map((x) => [x.name || x.url, x])).values()], e.name).slice(0, 12);
  let order = picks.filter((x) => x.sure);
  // Nothing says so by name: let the model read the list.
  if (!order.length && picks.length) {
    const r = await chat({ task: 'research', json: true, signal, maxTokens: 300, system: 'Pick the picture that is the official emblem of the group, judging by its file name. Reply with JSON only: {"pick":number}, or 0 if none is.',
      messages: [{ role: 'user', content: `Group: ${e.name}${p.work ? ` from ${p.work}` : ''}\n${picks.map((x, i) => `${i + 1}. ${x.name || x.url}`).join('\n')}` }] }).catch(calm(signal));
    const n = r && picks[(+parse(r).pick || 0) - 1]; order = n ? [n] : [];
  }
  for (const x of order.slice(0, 3)) {
    const file = await web.picture(x.url, signal).catch(calm(signal)); if (!file) continue;
    const m = mark(file);
    if (m.cut || x.sure) return { ...m, from: x.page || x.url };
  }
  return null;
}

// what: 'facts' and/or 'emblem'. replace: put right what is already written, instead of only filling blanks.
export async function research(sid, { ids = [], what = ['facts', 'emblem'], replace = false, where = '', instruction = '' }, { signal, step }) {
  const series = Series.get(sid), list = ids.map((id) => Entities.get(id)).filter((e) => e?.seriesId === sid && canResearch(e.type));
  if (!list.length) throw new Error('Nothing to look up');
  step({ total: list.length, done: 0, note: 'Finding sources' });
  const p = await plan(series, list, { where, instruction, signal });
  const changes = [], problems = []; let done = 0, ok = 0, emblems = 0, failed = 0, stop;
  await pool(list, 3, async (e) => {
    if (signal?.aborted || stop) return;
    step({ note: e.name, current: e.id, itemStarted: Date.now() });
    const why = [];
    try {
      const pages = await pagesFor(e, p, signal);
      if (!pages.length) throw new Error('nothing found on the web');
      let crest = null;
      if (what.includes('emblem') && hasCrest(e.type) && (replace || isEmpty(e.data.crest))) {
        crest = await emblemFor(e, pages, p, signal);
        if (signal?.aborted) return;
        if (!crest) why.push('no official emblem found');
        else if (replace || isEmpty(Entities.get(e.id)?.data.crest)) { setCrest(sid, e.id, crest.file, { source: crest.from }); changes.push({ id: e.id, hist: History.last(e.id) }); emblems++; }
      }
      if (what.includes('facts')) {
        const c = await fill(sid, e, pages, { crest, replace, instruction, work: p.work, signal });
        if (signal?.aborted) return;
        changes.push(...c);
      }
      ok++;
    } catch (err) {
      if (signal?.aborted) throw err;
      if (err.code === 'no_provider') stop = err;
      failed++; why.push(err.message);
    }
    if (why.length) problems.push(`${e.name}: ${why.join(', ')}`);
    step({ done: ++done, failed, current: '' });
  });
  if (stop) throw stop;
  if (!ok) throw new Error(problems[0] || 'Nothing found on the web');
  return { ok, failed, emblems, changes, problems, names: list.map((e) => e.name) };
}

async function fill(sid, e, pages, { crest, replace, instruction, work, signal }) {
  const secs = TYPES[e.type].sections, now = Entities.get(e.id); if (!now) throw new Error('it was deleted');
  // A character's clothes and looks may already be drawn, so those stay the user's unless blank.
  const open = (f, d) => isEmpty(d[f.k]) || (f.parts && missingParts(d).length > 0);
  const only = secs.flatMap((s) => s.fields).filter((f) => !f.manual && !['images', 'unlock'].includes(f.t) && (replace || open(f, now.data))).map((f) => f.k);
  if (!only.length) return [];
  const each = Math.floor(15000 / pages.length);
  const sources = [
    crest?.colors.length && `Colors measured on the official emblem, by area: ${crest.colors.map((c) => `${c.hex} ${Math.round(c.share * 100)}%`).join(', ')}. ${crest.colors.some((c) => tinted(c.hex)) ? 'Use these hex values for the palette and name them.' : 'The emblem is a plain ink drawing, so its black is not the palette: use the colors the group is known for in the work, in its clothing, eyes, hair and techniques.'}`,
    ...pages.map((x) => `[${x.title}] ${x.url}\n${condense(x.text, each)}`),
  ].filter(Boolean).join('\n\n');
  const { patch } = await draft(sid, { id: e.id, kind: 'section', section: secs.filter((s) => s.fields.some((f) => only.includes(f.k))).map((s) => s.id).join('+'), only, tidy: false, sources, signal,
    instruction: [work && `This is ${e.name} from ${work}.`, replace ? 'Correct every field to match SOURCES.' : 'Fill every field that SOURCES answer.', instruction].filter(Boolean).join(' ') });
  if (signal?.aborted) return [];
  const { name: _, ...rest } = patch;
  return tx(() => {
    const cur = Entities.get(e.id); if (!cur) throw new Error('it was deleted');
    // Anything the user typed while this ran wins.
    const add = Object.fromEntries(Object.entries(rest).filter(([k, v]) => only.includes(k) && !isEmpty(v) && (JSON.stringify(cur.data[k] ?? null) === JSON.stringify(now.data[k] ?? null))));
    if (!Object.keys(add).length) return [];
    const had = new Set(Entities.all(sid).map((x) => x.id));
    const seen = [...(cur.data.sources || []), ...pages.map(({ title, url }) => ({ title, url }))];
    const data = materializeRefs(sid, e.type, { ...cur.data, ...add, sources: [...new Map(seen.map((x) => [x.url, x])).values()].slice(-6) }, 'ai');
    // Techniques named for the first time belong to the group they were found with.
    const born = Entities.all(sid).filter((x) => !had.has(x.id));
    if (e.type === 'faction') for (const x of born) if (x.type === 'power') Entities.update(x.id, { data: { ...x.data, factions: [e.id] } }, { source: 'ai' });
    Entities.update(e.id, { data }, { source: 'ai' });
    return [...born.map((x) => ({ id: x.id, created: true })), { id: e.id, hist: History.last(e.id) }];
  });
}
