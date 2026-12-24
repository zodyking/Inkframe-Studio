// The free half of finding what an edit broke: places the code itself can see are wrong now. It needs no AI and
// runs a moment after typing stops. What it can only suspect is handed on as `maybe`, for the AI or the user to judge.
import { fieldOf } from './schema.js';
import { isGone, lifeOf, statusAt } from './life.js';
import { entrance } from './casting.js';
import { giftAt, giftsOf } from './gifts.js';
import { inverseOf, roleOf, worded } from './relations.js';
import { titled } from './story.js';
import { sig } from './director.js';
import { COMMON } from './rename.js';
import { LOOKS, SERIES, UNITS, differ, facts, reader, sentences, spotOf, swapped, untwin, withSeries } from './ripple.js';

const arr = (v) => (Array.isArray(v) ? v : []);
const low = (s) => String(s ?? '').toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
let known = new Map();
const word = (s, flags = 'iu') => { const k = flags + s; let r = known.get(k); if (!r) { if (known.size > 2000) known = new Map(); known.set(k, r = new RegExp(`(?<![\\p{L}\\p{N}])${s}(?![\\p{L}\\p{N}])`, flags)); } return r; };
const idIn = (l) => l.match(/@([0-9a-f]{16})/)?.[1] || '';
const cased = (to, like) => (/^\p{Lu}/u.test(like) ? to[0].toUpperCase() + to.slice(1) : /^\p{Lu}/u.test(to) && !/\s/.test(to) && like === low(like) ? low(to) : to);
const told = (type) => !!UNITS[type] || type === SERIES; // writing it for the first time is not a change
export const tracked = (e) => !!UNITS[e.type] || e.type === SERIES || !!fieldOf(e.type, 'summary');

// Where a place is dealt with.
export function placeOf(p, g, goTo) {
  const e = g[p.id];
  if (e.type === SERIES) return { view: 'story', id: p.k === 'arcs' ? p.item : p.k === 'logline' ? 'premise' : 'script' };
  if (p.k === 'pages' || p.k === 'scenes') if (UNITS[e.type]) return { view: UNITS[e.type], id: e.id };
  return goTo(e, UNITS[e.type] ? (p.k === 'script' ? 'script' : 'summary') : p.k);
}

// ---------- Rules ----------
// Each takes the change and gives back tests: (line, passage) => { say, quote, to?, every? } or nothing.
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const spelled = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '') : '');
const PARTS = { hair: 'hair|haired|locks|braids?|ponytail|bangs', eyes: 'eyes?|eyed|gaze', skin: 'skin|skinned|complexion' };
// Naming an old home or leader is only wrong where the sentence says that is what it is.
const CLAIMS = {
  origin: /\b(from|born|native|raised|hails?|hometown|homeland|grew up)\b/i, affiliation: /\b(of|member|belongs?|joined|serves?|sworn|recruit|fellow)\b/i,
  leader: /\b(leads?|leader|led|heads?|chief|captain|commands?|commander|rules|ruler|master|boss|runs)\b/i, ruler: /\b(rules|ruler|king|queen|lord|lady|governs?|governor|throne|reigns?)\b/i,
  base: /\b(base|headquarters|stronghold|home|based|den)\b/i, owner: /['’]s\b|\b(belongs?|owns?|owner|carries|wields?)\b/i,
};
const PLAIN = new Set(['occupation', 'species', 'epithet', 'era', 'founded', 'government', 'population']);
const LISTS = new Set(['abilities', 'forms', 'ranks', 'landmarks', 'stages']);
const spokenOf = (l) => (l.said ? l.text.replace(/^[^:]{1,60}: /, '') : l.text); // a line without its speaker's name
const bare = (l) => spokenOf(l).split('\n')[0];
const nameIn = (line) => line.split(': ')[0].replace(/ \((chapter|episode) [^)]*\)$/, '');
const dated = (line, w) => +(line.match(new RegExp(`${w} (\\d+)[^(]*\\)$`))?.[1] || 0);

function testsFor(c, g, all, marks) {
  const e = g[c.about], out = [], about = (s) => marks(s).some((h) => h === e.id);
  // Sentences that speak of the edited record: by name, or right after one that does.
  const of = (line) => { const l = sentences(spokenOf(line)), named = l.map(about); return l.filter((s, i) => named[i] || (i && named[i - 1] && !marks(s).some((id) => g[id]?.type === 'character'))); };
  const each = (fn) => out.push((line, p) => { for (const s of of(line)) { const hit = fn(s, line, p); if (hit) return hit; } });
  const say = (quote, now) => `Still says ${quote}${now ? `, now ${now}` : ''}`;

  for (const d of c.diff) {
    const now = d.now.length === 1 ? d.now[0] : '', nameOf = (v) => (idIn(v) ? g[idIn(v)]?.name || '' : v);
    // A renamed clan, place or thing: the old name is wrong wherever it stands.
    if (d.k === 'name' && d.was[0] && now && d.was[0].length > 2 && !all.some((x) => x !== e && x.name === d.was[0])) {
      const re = word(esc(d.was[0]), 'u'), plain = COMMON.has(low(d.was[0]));
      if (!plain) out.push((line) => { const m = line.text.match(re); return m && !word(esc(now), 'u').test(line.text) && { say: `${d.was[0]} is now ${now}`, quote: m[0], to: now, every: 1 }; });
    } else if (d.k === 'age') {
      const n = +(d.was[0] || '').match(/^\d+/)?.[0]; if (!n) continue;
      const m = +now.match(/^\d+/)?.[0], re = word(`(${n}${spelled(n) ? `|${spelled(n).replace('-', '[- ]')}` : ''})(?=[- ]years?[- ]old|[- ]year[- ]old| years of age)|(?<=\\b(?:aged?|is|turned|turns|was) )(${n}${spelled(n) ? `|${spelled(n).replace('-', '[- ]')}` : ''})(?=[.,;!?]|$| and)`);
      each((s) => { const x = s.match(re); return x && { say: `Says ${e.name} is ${x[0]}${m ? `, now ${m}` : ''}`, quote: x[0], sentence: s, to: m ? (/\d/.test(x[0]) ? `${m}` : cased(spelled(m) || `${m}`, x[0])) : '' }; });
    } else if (PARTS[d.k]) {
      const words = (l) => new Set(l.flatMap((x) => low(x).match(/\p{L}{3,}/gu) || [])), a = words(d.was), b = words(d.now), gone = [...a].filter((w) => !b.has(w) && !word(PARTS[d.k]).test(w)), came = [...b].filter((w) => !a.has(w) && !word(PARTS[d.k]).test(w));
      for (const w of gone) each((s) => { const x = s.match(new RegExp(`(?<![\\p{L}])(${esc(w)})(?=[- ,](?:\\p{L}+[- ,]+){0,2}(?:${PARTS[d.k]})(?!\\p{L}))|(?<=(?:${PARTS[d.k]}) (?:is|are|was|were) (?:\\p{L}+ )?)(${esc(w)})(?!\\p{L})`, 'iu')); return x && { say: `${say(`${low(x[0])} ${d.k}`, low(now))}`, quote: x[0], sentence: s, to: gone.length === 1 && came.length === 1 ? cased(came[0], x[0]) : '' }; });
    } else if (CLAIMS[d.k]) {
      for (const v of d.was) { const n = nameOf(v), to = d.was.length === 1 && now ? nameOf(now) : ''; const re = word(esc(n)); if (n.length > 2) each((s) => { const x = s.match(re); return x && CLAIMS[d.k].test(s.replace(x[0], '')) && { say: `${fieldOf(e.type, d.k).label} was ${n}${to ? `, now ${to}` : ''}`, quote: x[0], sentence: s, to }; }); }
    } else if (PLAIN.has(d.k)) {
      for (const v of d.was) { const re = word(esc(v)); if (v.length > 2) each((s) => { const x = s.match(re); return x && { say: say(x[0], now), quote: x[0], sentence: s, to: now && cased(now, x[0]) }; }); }
    } else if (LISTS.has(d.k)) {
      const had = [...new Set(d.was.map(nameIn))], has = new Set(facts(e)[d.k]?.map(nameIn) || []), gone = had.filter((n) => !has.has(n) && n.length > 3), came = d.now.map(nameIn).filter((n) => !had.includes(n));
      const others = (n) => all.some((x) => x !== e && (x.name === n || ['abilities', 'forms'].some((k) => arr(x.data[k]).some((a) => a?.name === n))));
      for (const n of gone) {
        const to = gone.length === 1 && came.length === 1 ? came[0] : '', re = word(esc(n));
        out.push((line, p) => { const x = line.text.match(re); return x && !(COMMON.has(low(n)) && x[0] === low(x[0])) && (line.who.has(e.id) || (p.who.has(e.id) && !others(n)) || (/\s/.test(n) && !others(n))) && { say: to ? `${n} is now ${to}` : `${e.name} no longer has ${n}`, quote: x[0], to, every: !!to }; });
      }
      // Shown later than it was: too early in the chapters before that.
      for (const l of d.now) for (const [track, w] of [['manga', 'chapter'], ['anime', 'episode']]) {
        const n = nameIn(l), from = dated(l, w), before = dated(d.was.find((x) => nameIn(x) === n) || '', w); if (!from || from <= before || n.length < 4) continue;
        out.push((line, p) => { const x = p.track === track && p.n && p.n < from && (line.who.has(e.id) || p.who.has(e.id)) && line.text.match(word(esc(n))); return x && { say: `${n} is only revealed in ${w} ${from}`, quote: x[0] }; });
      }
    } else if (d.k === 'relations') {
      for (const l of d.was) {
        const o = g[idIn(l)], w = l.split(' of @')[0], role = roleOf(w); if (!o || !role) continue;
        const next = arr(e.data.relations).filter((r) => r.target === o.id && r.is), to = next.length === 1 ? next[0].is : '';
        if (next.some((r) => roleOf(r.is) === role)) continue;
        const back = inverseOf(w, o.data.gender), backTo = to && roleOf(to) ? inverseOf(to, o.data.gender) : '';
        const alone = (x, is) => !arr(x.data.relations).some((r) => roleOf(r.is) && low(inverseOf(r.is, g[r.target]?.data.gender)) === low(is)); // nobody else it could mean
        const flat = (r) => [...new Set([r, worded(r, 'Male'), worded(r, 'Female'), worded(r, '')])].filter(Boolean).map(esc).join('|');
        const both = [[w, to, o, e], [back, backTo, e, o]].filter(([x]) => x);
        out.push((line, p) => {
          if (p.k === 'relations') return; // both ends of a tie are written together
          for (const [is, turn, whose, who] of both) {
            const re = flat(is);
            for (const s of sentences(spokenOf(line))) {
              const ids = [...new Set(marks(s))], first = whose.name.split(/\s+/)[0], crowd = ids.some((i) => i !== whose.id && i !== who.id && g[i]?.type === 'character'), mine = arr(line.ids).includes(whose.id) && line.said;
              const x = (ids.includes(whose.id) && ids.includes(who.id) && ids.filter((i) => g[i]?.type === 'character').length === 2 && s.match(word(`(${re})`)))
                || (p.own === whose.id && ids.includes(who.id) && s.match(word(`(?<=\\b(?:my|his|her|their) (?:\\p{L}+ )?)(${re})`)))
                || (mine && (ids.includes(who.id) || (!crowd && alone(whose, is))) && s.match(word(`(?<=\\bmy (?:\\p{L}+ )?)(${re})`)))
                || (!crowd && alone(whose, is) && s.match(word(`(?<=(?:${esc(whose.name)}|${esc(first)})['’]s (?:\\p{L}+ )?)(${re})`)));
              if (x) return { say: `${who.name} is no longer ${whose.name}'s ${low(is)}`, quote: x[0], sentence: s, to: turn ? cased(low(turn), x[0]) : '' };
            }
          }
        });
      }
    }
  }
  return out;
}

// People whose life an edit moved: shown while dead or sealed, or before they come in.
function lifeBreaks(c, g, all, list) {
  const e = g[c.about], ids = new Set(c.diff.flatMap((d) => (e.type === 'character' ? (['life', 'status', 'entrance'].includes(d.k) ? [e.id] : []) : d.k === 'changes' ? [...d.was, ...d.now].map(idIn) : [])));
  return [...ids].filter((id) => g[id]).flatMap((id) => {
    const who = g[id], lives = {};
    return list.flatMap((p) => {
      if (!p.track || !p.n || (UNITS[e.type] && p.track !== UNITS[e.type])) return [];
      const w = p.track === 'manga' ? 'chapter' : 'episode', here = p.lines.find((l) => arr(l.ids).includes(id)) || (['synopsis', 'moments'].includes(p.k) && arr(g[p.id].data.cast).includes(id) && p.lines.find((l) => l.who.has(id)));
      if (!here || p.k === 'changes') return [];
      const from = entrance(who, p.track); if (from > p.n && (e.type !== 'character' || c.diff.some((d) => d.k === 'entrance'))) return [{ p, hit: { say: `${who.name} only comes in in ${w} ${from}`, quote: bare(here) } }];
      const life = (lives[p.track] ||= lifeOf(who, all, p.track)), status = statusAt(who, all, { track: p.track, at: p.n }, { before: true });
      if (!isGone(status) || life.some((x) => x.at === p.n && x.status && !isGone(x.status))) return [];
      const end = life.findLast((x) => isGone(x.status) && x.at < p.n);
      return [{ p, hit: { say: `${who.name} is here, but ${end ? `${end.event === 'Sealed' ? 'was sealed' : 'died'} in ${w} ${end.at}` : `starts the story ${low(status)}`}`, quote: bare(here) } }];
    });
  });
}

// A special ability shown at work before it awakens in the person whose awakening was edited.
function giftBreaks(c, g, list) {
  const e = g[c.about]; if (e.type !== 'character' || !c.diff.some((d) => ['gifts', 'life'].includes(d.k))) return [];
  return giftsOf(e, g).filter((x) => x.p.name.length > 2).flatMap((x) => { const re = word(esc(x.p.name)); return list.flatMap((p) => {
    if (!p.track || !p.n || p.k === 'changes' || !p.who.has(e.id)) return [];
    const { on, next } = giftAt(x, g, { track: p.track, at: p.n }); if (on) return [];
    const l = p.lines.find((y) => y.who.has(e.id) && re.test(spokenOf(y))); if (!l) return [];
    return [{ p, hit: { say: `${e.name} has ${x.p.name} here, but ${next ? `it only awakens in ${p.track === 'manga' ? 'chapter' : 'episode'} ${next.at}` : 'it has not awakened'}`, quote: bare(l) } }];
  }); });
}

// ---------- Everything an edit reaches ----------
// base: { id: facts } the story was written for. quiet: ids of "record|field" being put right, which start nothing new.
// read: { id: { sig, keys, left } } what the AI has already looked at.
// Returns [{ about, isNew, added, diff, sig, left, sure: [flag], maybe: [{ p, text, strong, key }] }].
export const keyOf = (p) => `${p.id}:${p.k}:${p.item || ''}:${sig(p.lines.map((l) => l.text))}`;
export function moved(series, ents, base, quiet = new Set()) {
  if (!base) return [];
  const g = withSeries(series, ents), list = [];
  for (const e of Object.values(g)) {
    if (!tracked(e)) continue;
    const now = facts(e), was = base[e.id];
    if (!was) { if (Object.keys(now).length && !told(e.type)) list.push({ about: e.id, isNew: true, added: true, diff: differ({}, now).filter((d) => d.k !== 'name') }); continue; }
    const diff = differ(was, now).filter((d) => (!told(e.type) || d.was.length) && !quiet.has(`${e.id}|${d.k}`));
    if (diff.length) list.push({ about: e.id, added: diff.every((d) => !d.was.length), diff });
  }
  return untwin(list, g).map((c) => ({ ...c, sig: sig(c.diff) }));
}
export function impact(series, ents, base, { read = {}, quiet, goTo } = {}) {
  const changes = moved(series, ents, base, quiet); if (!changes.length) return [];
  const { g, list, reach, named } = reader(series, ents), all = Object.values(ents);
  return changes.map((c) => {
    const tests = testsFor(c, g, all, named), sure = new Map(), hit = new Set(), done = read[c.about]?.sig === c.sig ? new Set(read[c.about].keys) : new Set();
    const put = (p, x) => { hit.add(keyOf(p)); const f = flagOf(c, p, x, g, goTo); if (!sure.has(f.id)) sure.set(f.id, f); };
    for (const p of list) {
      if (p.id === c.about) continue;
      // Manga and anime are tellings of their own, but a fact about the world holds in both.
      for (const l of p.lines) for (const t of tests) { const x = t(l, p); if (x) put(p, x); }
    }
    for (const { p, hit: x } of [...lifeBreaks(c, g, all, list), ...giftBreaks(c, g, list)]) put(p, x);
    const maybe = reach(c).map((x) => ({ ...x, key: keyOf(x.p) })).filter((x) => !hit.has(x.key) && !done.has(x.key));
    return { ...c, left: done.size ? read[c.about].left || 0 : 0, sure: [...sure.values()], maybe };
  });
}

function flagOf(c, p, x, g, goTo) {
  const spot = spotOf(p), data = g[p.id].data, quote = x.quote || '';
  // A short word is replaced where it was found, not at its first use.
  const around = x.sentence && x.to ? { from: x.sentence, to: x.sentence.replace(quote, () => x.to) } : { from: quote, to: x.to };
  const ops = [around, { from: quote, to: x.to, only: 1 }].map((o) => ({ op: 'swap', ...spot, ...o, ...(x.every ? { every: 1 } : {}) })).find((o) => x.to && o.to !== o.from && swapped(data, o) !== data[p.k] && !(o.only && x.sentence && JSON.stringify(data[p.k]).split(quote).length > 2));
  return { id: `break:${c.about}:${p.id}:${p.k}:${p.item || ''}:${sig([quote, x.say])}`, group: 'change', change: c.about, weight: 3, about: p.id, text: x.say, where: p.where, at: { ...spot, quote: x.sentence || quote }, sig: c.sig, go: goTo ? placeOf(p, g, goTo) : { view: 'story' }, ...(ops ? { fix: { label: 'Use this', from: x.sentence || quote, to: x.sentence ? x.sentence.replace(quote, () => x.to) : x.to, ops: [ops] } } : {}) };
}
// A place that only might be affected, as a flag the user can open or wave through.
export function maybeFlag(c, m, g, goTo) {
  const line = m.p.lines.find((l) => m.shared.some((w) => l.words.includes(w))) || m.p.lines.find((l) => l.who.has(c.about)) || m.p.lines[0];
  return { id: `maybe:${c.about}:${m.key}`, group: 'change', change: c.about, maybe: 1, weight: 1, about: m.p.id, text: m.p.where, at: { ...spotOf(m.p), quote: bare(line) }, sig: c.sig, go: placeOf(m.p, g, goTo) };
}
export const editName = (c, g) => { const e = g[c.about]; return !e || e.type === SERIES ? 'the story script' : UNITS[e.type] ? titled(e) : e.name; };
