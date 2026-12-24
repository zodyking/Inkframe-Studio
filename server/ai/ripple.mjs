// The AI layer over the free search for what an edit broke (shared/breaks.js). It gets only the passages the code
// could not judge, once, with the lines that went and came. Without an AI everything else here still works.
import { Audits, Entities, Series } from '../db.mjs';
import { Jobs } from '../jobs.mjs';
import { goTo, isIgnored, stands } from '../../shared/audit.js';
import { impact, maybeFlag, moved, placeOf, tracked } from '../../shared/breaks.js';
import { SERIES, UNITS, facts, labelOf, quoteCount, spoken, spotOf, swapped, textAt, withSeries } from '../../shared/ripple.js';
import { bible, titled } from '../../shared/story.js';
import { inWizard } from '../../shared/wizard.js';
import { sig } from '../../shared/director.js';
import { ask, brief, clip } from './ask.mjs';

const PER = 36, MOST = 200, FEW = 40; // passages per request, for a change, and for something only added
const graph = (all) => Object.fromEntries(all.map((e) => [e.id, e]));

// Everything written so far is the starting point. A series still being set up has none yet.
export function startFrom(sid) {
  const s = !Audits.facts(sid) && Series.get(sid); if (!s) return;
  if (inWizard(s) || Jobs.list().some((j) => j.sid === sid && j.kind === 'build' && ['queued', 'running'].includes(j.state))) return;
  Audits.setFacts(sid, Object.fromEntries(Object.values(withSeries(s, graph(Entities.all(sid)))).filter(tracked).map((e) => [e.id, facts(e)])));
}

// Edits whose passages the AI has not read yet.
export function unread(series, all) {
  const ents = graph(all), base = Audits.facts(series.id)?.of; if (!moved(series, ents, base).length) return [];
  return impact(series, ents, base, { read: Audits.get(series.id).read, goTo }).filter((c) => c.maybe.length).map((c) => c.about);
}

// An edit is over once nothing it reached is left to decide. From then on the record as it is now is the starting point.
// quiet: "record|field" that were put right. ai: passages wait for the AI, else only the likely ones wait, for the user.
export function settle(sid, { ai, quiet = [] } = {}) {
  startFrom(sid);
  const s = Series.get(sid), of = Audits.facts(sid)?.of; if (!s || !of) return;
  const ents = graph(Entities.all(sid)), g = withSeries(s, ents), state = Audits.get(sid); let hit = false;
  for (const x of quiet) { const [id, k] = String(x).split('|'); if (!g[id] || !of[id]) continue; const now = facts(g[id])[k]; if (now) of[id][k] = now; else delete of[id][k]; hit = true; }
  const open = impact(s, ents, of, { read: state.read, goTo }), left = (f) => !isIgnored(f, state.ignored);
  const held = new Set(open.filter((c) => c.sure.some(left) || state.flags.some((f) => f.change === c.about && left(f) && stands(f, g, open)) || c.maybe.some((m) => (ai || m.strong) && left(maybeFlag(c, m, g, goTo)))).map((c) => c.about));
  for (const e of Object.values(g).filter(tracked)) { const now = facts(e); if (!held.has(e.id) && sig(of[e.id]) !== sig(now) && (of[e.id] || Object.keys(now).length)) { of[e.id] = now; hit = true; } }
  if (hit) Audits.setFacts(sid, of);
  const over = (k) => /^(break|maybe):/.test(k) && !held.has(k.split(':')[1]);
  if (state.flags.some((f) => f.change && !held.has(f.change)) || Object.keys(state.read).some((id) => !held.has(id)) || Object.keys(state.ignored).some(over)) Audits.change(sid, (v) => { for (const k in v.ignored) if (over(k)) delete v.ignored[k]; v.flags = v.flags.filter((f) => !f.change || held.has(f.change)); for (const id in v.read) if (!held.has(id)) delete v.read[id]; });
}

const RULES = `You are the continuity editor of an anime and manga series. The author just changed something. CHANGES says what was true before and what is true now. PASSAGES are other places in the series, written before the change. Find every passage that can no longer stand as written: it states or relies on what used to be true, contradicts what is true now, has somebody know, have, be or do what they now can't, or gives them a motive or tone that no longer makes sense.
Not broken: a passage that just doesn't mention the change, one that fits both versions, a lie, a rumor or a mistake somebody makes on purpose, and anything told before the chapter or episode in which the change happens. Taste and missed chances are not your concern. When unsure, leave it out. Most passages are fine.
"c": the change. "p": the passage. "say": what no longer fits, under 14 words, using names, never codes. "w": 3 the story contradicts itself, 2 noticeable, 1 small.
"old": the exact words in the passage that no longer fit, copied letter by letter from one line without the speaker's name, as short as possible. "new": what to put in their place so the passage fits, in the same voice and language, about the same length. Leave "new" out if it takes more than a sentence or changes what happens.
Reply with JSON only: {"flags":[{"c":"c1","p":"p1","say":"","w":2,"old":"","new":""}]}. Nothing broken: {"flags":[]}`;

const lines = (l, g) => l.slice(0, 12).map((s) => clip(spoken(s, g), 300)).join(' / ') + (l.length > 12 ? ` / and ${l.length - 12} more` : '');
function describe(c, n, g) {
  const e = g[c.about], who = e.type === SERIES ? 'The story script of the series' : UNITS[e.type] ? titled(e) : brief(e);
  return `c${n} ${who}${c.isNew ? ' is NEW in the series' : ''}\n${c.diff.map((d) => `- ${labelOf(e.type, d.k)}: ${d.was.length ? `BEFORE ${lines(d.was, g)} ` : ''}${d.now.length ? `${d.was.length ? 'NOW' : 'ADDED'} ${lines(d.now, g)}` : 'NOW removed'}`).join('\n')}`;
}

function flagOf(x, c, p, g) {
  const say = clip(x.say, 140); if (!say) return null;
  const spot = spotOf(p), e = g[p.id], quote = String(x.old || '').trim(), n = quoteCount(g, spot, quote), to = String(x.new || '').trim();
  const fix = n === 1 && to && to !== quote && swapped(e.data, { ...spot, from: quote, to }) !== e.data[p.k] ? { label: 'Use this', from: quote, to, ops: [{ op: 'swap', ...spot, from: quote, to }] } : undefined;
  return { id: `break:${c.about}:${p.id}:${p.k}:${p.item || ''}:${sig(quote || say)}`, group: 'change', weight: [1, 2, 3].includes(+x.w) ? +x.w : 2, about: p.id, change: c.about, text: say, where: p.where, at: { ...spot, quote: n ? quote : '', was: n ? '' : sig(textAt(g, spot)) }, sig: c.sig, go: placeOf(p, g, goTo), ...(fix ? { fix } : {}), ai: 1 };
}

// The requests that would settle what the code could not. run(work) goes through them; work returns whether one went well.
export function ripples(series, all) {
  startFrom(series.id);
  const ents = graph(all), g = withSeries(series, ents), state = Audits.get(series.id), requests = [];
  const changes = impact(series, ents, Audits.facts(series.id)?.of, { read: state.read, goTo });
  for (const c of changes) {
    const use = c.maybe.slice(0, c.added ? FEW : MOST);
    Object.assign(c, { waiting: use.length, skipped: c.added ? 0 : c.maybe.length - use.length, found: new Map(), failed: false });
    // Small changes share a request.
    for (let i = 0; i < use.length; i += PER) { const part = use.slice(i, i + PER), r = requests.at(-1); if (r && r.list.length + part.length <= PER && r.changes.length < 6 && !r.changes.includes(c)) { r.list.push(...part.filter((x) => !r.list.some((y) => y.p === x.p))); r.changes.push(c); } else requests.push({ list: [...part], changes: [c] }); }
  }
  return {
    requests: requests.length,
    async run(work, signal) {
      for (const r of requests) {
        const ok = await work('What your edits touch', async () => {
          const { out, cost } = await ask('auditChange', RULES, `${bible(series)}\n\nCHANGES\n${r.changes.map((c, i) => describe(c, i + 1, g)).join('\n')}\n\nPASSAGES\n${r.list.map((x, i) => `p${i + 1} [${x.p.where}] ${x.text}`).join('\n\n')}`, signal, 5000);
          for (const x of out.flags) {
            const n = (v) => Number(String(v).replace(/\D/g, '')) - 1, c = r.changes[r.changes.length === 1 ? 0 : n(x?.c)], p = r.list[n(x?.p)]?.p, f = c && p && p.id !== c.about && !c.sure.some((s) => s.at.id === p.id && s.at.k === p.k && s.at.item === p.item) && flagOf(x, c, p, g);
            if (f) c.found.set(f.id, f);
          }
          return cost;
        });
        if (!ok) for (const c of r.changes) c.failed = true;
      }
      // A change with a failed request is read again next time, whole.
      const done = changes.filter((c) => c.waiting && !c.failed);
      if (done.length) Audits.change(series.id, (v) => {
        for (const c of done) {
          const same = v.read[c.about]?.sig === c.sig ? v.read[c.about] : null;
          v.read[c.about] = { sig: c.sig, keys: [...(same?.keys || []), ...c.maybe.map((m) => m.key)], left: c.skipped };
          v.flags = [...v.flags.filter((f) => f.change !== c.about || (same && !c.found.has(f.id))), ...c.found.values()];
        }
      });
      return done.filter((c) => c.found.size).map((c) => ({ about: c.about, name: g[c.about].name, isNew: !!c.isNew, places: c.found.size }));
    },
  };
}
