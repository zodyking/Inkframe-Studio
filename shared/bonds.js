// Relationships nobody has to write down: clanmates, teammates, a sister's father. They are worked out from
// affiliations, ranks, homes, Smart Parameters and the relationships that are written, never saved, so they follow
// every change. A written relationship between two characters always takes their place, and until a secret one is
// revealed the automatic one still shows. data.autoOff = [characterId] hides the automatic one with that character.
import { revealed } from './schema.js';
import { INV, roleOf, term, relationText, partnerOf } from './relations.js';
import { groupsOf } from './uniforms.js';
import { paramList, paramsFor, paramValue } from './params.js';

const arr = (v) => (Array.isArray(v) ? v : []);
const low = (s) => String(s ?? '').trim().toLowerCase();

// What sharing a group makes people: [test, role, role of its leader, how close (lower wins), more]
const GROUPS = {
  clan: ['clan', 'clanHead', 10], family: ['family', null, 11], squad: ['squadmate', 'squadLeader', 20], team: ['teammate', 'teamLeader', 20], crew: ['crewmate', 'captain', 21],
  band: ['bandmate', 'leader', 22], class: ['classmate', 'teacher', 23], dojo: ['fellowStudent', 'sensei', 23], guild: ['guildmate', 'guildmaster', 30], army: ['comrade', 'commander', 31],
  school: ['schoolmate', 'headmaster', 32], company: ['coworker', 'employer', 33], faith: ['believer', 'cultLeader', 34], other: ['fellow', 'leader', 35], nation: ['compatriot', 'ruler', 60], town: ['townsfolk', 'ruler', 50],
};
const LADDER = new Set(['squad', 'crew', 'guild', 'army', 'company', 'faith', 'other']); // where a higher rank gives orders
const WORDS = [
  ['clan', /\b(clan|tribe|bloodline|dynasty)\b/], ['family', /\b(family|household)\b/], ['squad', /\b(squad|squadron|platoon|patrol|unit)\b/], ['team', /\bteam\b/], ['crew', /\b(crew|pirates)\b/],
  ['band', /\b(rock band|band|orchestra)$/], ['class', /\b(class|homeroom)\b/], ['dojo', /\bdojo\b/], ['school', /\b(school|academy|university|college)\b/], ['guild', /\bguild\b/],
  ['army', /\b(army|military|corps|navy|fleet|legion|battalion|regiment|guards?|knights)\b/], ['faith', /\b(cult|church|temple|faith|religion|synod)\b/], ['company', /\b(company|corporation|agency|firm)\b/],
  ['nation', /\b(nation|country|kingdom|empire|republic|village|city)\b/],
];
const kindIn = (text) => WORDS.find(([, re]) => re.test(low(text)))?.[0];
const WEAK = new Set(['town', 'nation']); // the same home town or country: true, but not worth a writer's attention
const FIXED = new Set(['clan', 'family', 'nation']);
// "Kind" decides for clans, families and nations; a more telling name wins elsewhere (an Army's "Squad 9").
function sortOf(f) {
  const kind = kindIn(f.data?.kind);
  return FIXED.has(kind) ? kind : kindIn(f.name) || kind || 'other';
}
const placeSort = (l) => (/^(city|town|village|district)$/i.test(l.data?.kind || '') ? 'town' : /^nation$/i.test(l.data?.kind || '') ? 'nation' : '');

// Smart Parameters that name a group: Team: Seven.
const PARAMS = [[/^(team|squad|unit|crew|guild|clan|band|school|academy|company|employer)s?$/, (w) => ({ unit: 'squad', academy: 'school', employer: 'company' }[w] || w)], [/^(home ?town|home village|village)$/, () => 'town'], [/^(nation|country|nationality)$/, () => 'nation']];
const paramSort = (p) => { for (const [re, to] of PARAMS) { const m = low(p.name).match(re); if (m) return to(m[1]); } return ''; };

// Two people who are both this to the same person are that to each other.
const SHARED = { student: 'fellowStudent', pupil: 'fellowStudent', disciple: 'fellowStudent', apprentice: 'fellowStudent', trainee: 'fellowStudent', protege: 'fellowStudent',
  soldier: 'comrade', retainer: 'comrade', follower: 'comrade', underling: 'comrade', subordinate: 'comrade', crew: 'crewmate', employee: 'coworker', servant: 'coworker', teamMember: 'teammate', squadMember: 'squadmate', guildMember: 'guildmate',
  admirer: 'loveRival', suitor: 'loveRival', parent: 'coParent', captive: 'fellowCaptive', worshipper: 'believer', faithful: 'believer', clansman: 'clan', enrolled: 'schoolmate' };
const SPREADS = new Set(['teammate', 'squadmate', 'crewmate', 'guildmate', 'bandmate', 'classmate', 'schoolmate', 'roommate', 'coworker', 'fellowStudent', 'clan', 'triplet']);

// Family that follows from what is written: a sister's father is a father too.
const PLAIN = { olderSibling: 'sibling', youngerSibling: 'sibling', twin: 'sibling', triplet: 'sibling', birthParent: 'parent', birthChild: 'child' };
const plain = (role) => PLAIN[role] || role;
const CHAIN = { // [this is X of a middle person][who is Y of someone]: what this is to that someone
  child: { child: 'grandchild', sibling: 'nibling', parent: 'sibling', grandchild: 'greatGrandchild', auncle: 'cousin', nibling: 'greatNibling' },
  sibling: { child: 'child', sibling: 'sibling', parent: 'auncle', grandchild: 'grandchild', nibling: 'nibling', cousin: 'cousin', grandparent: 'greatAuncle', spouse: 'siblingInLaw' },
  parent: { parent: 'grandparent', sibling: 'parent', spouse: 'parentInLaw', grandparent: 'greatGrandparent', cousin: 'auncle', auncle: 'grandparent' },
  grandchild: { child: 'greatGrandchild', sibling: 'greatNibling' }, grandparent: { parent: 'greatGrandparent', sibling: 'grandparent' },
  nibling: { parent: 'cousin' }, auncle: { sibling: 'auncle' }, cousin: { sibling: 'cousin' },
  spouse: { child: 'childInLaw', sibling: 'siblingInLaw' },
};

// A fact built on relationships that are revealed later is itself revealed with the last of them.
function later(a, b) {
  if (!a || !b) return a || b;
  const out = {};
  for (const k of ['manga', 'anime']) { const n = Math.max(+a[k] || 0, +b[k] || 0); if (n) out[k] = n; }
  return out;
}
const some = (u) => (u && (u.manga || u.anime) ? u : undefined);

// Every written relationship, readable from both ends: S.get(a).get(b) = [{ role, unlock }] says what a is to b.
function written(people, ids, point) {
  const S = new Map(people.map((c) => [c.id, new Map()]));
  const put = (a, b, x) => { const m = S.get(a); if (!m.has(b)) m.set(b, []); m.get(b).push(x); };
  for (const c of people) for (const r of arr(c.data?.relations)) {
    if (!r || r.target === c.id || !ids.has(r.target) || !(r.is || r.they) || !revealed(r.unlock, point)) continue;
    const role = roleOf(r.is) || INV[roleOf(r.they)] || '', unlock = some(r.unlock);
    put(c.id, r.target, { role, unlock }); put(r.target, c.id, { role: INV[role] || '', unlock });
  }
  return S;
}

function familyOf(id, S) {
  const out = new Map(); // target -> { role, unlock, depth, via }
  let edge = [...S.get(id)].flatMap(([t, list]) => list.map((x) => ({ t, role: plain(x.role), unlock: x.unlock })));
  const seen = new Set([id, ...S.get(id).keys()]);
  for (let depth = 1; depth <= 3 && edge.length; depth++) {
    const next = [];
    for (const m of edge) for (const [t, list] of CHAIN[m.role] ? S.get(m.t) : []) {
      if (seen.has(t)) continue;
      const hit = list.find((x) => CHAIN[m.role][plain(x.role)]); if (!hit) continue;
      const x = { t, role: CHAIN[m.role][plain(hit.role)], unlock: later(m.unlock, hit.unlock), depth, via: m.t };
      seen.add(t); out.set(t, x); next.push(x);
    }
    edge = next;
  }
  return out;
}

const age = (c) => { const m = String(c.data?.age ?? '').match(/^\s*(\d{1,3})\b/); return m ? +m[1] : NaN; };
const teaches = (c) => /\b(teacher|professor|instructor|lecturer|headmaster|headmistress)\b/i.test(c.data?.occupation || '');

// { role: what a is to b, n: closeness, from?: the group behind it, via?: the person behind it, top?: 'a'|'b' }
function pairBond(a, b, x) {
  const found = [];
  const add = (role, n, more) => { if (role) found.push({ role, n, ...more }); };
  // Family, from whichever end gets there sooner.
  const fa = x.fam.get(a.id).get(b.id), fb = x.fam.get(b.id).get(a.id);
  const kin = fa && (!fb || fa.depth <= fb.depth) ? { ...fa } : fb && { ...fb, role: INV[fb.role] };
  if (kin) return { role: kin.role, n: 0, via: kin.via, unlock: kin.unlock };
  // Through one person both have something written with.
  const sa = x.S.get(a.id), sb = x.S.get(b.id);
  for (const [m, la] of sa) if (sb.has(m)) for (const p of la) for (const q of sb.get(m)) {
    const pr = plain(p.role), qr = plain(q.role), role = (SHARED[pr] && SHARED[pr] === SHARED[qr] && SHARED[pr]) || (SPREADS.has(p.role) && p.role === q.role && p.role);
    if (role) add(role, role === 'clan' ? 10 : 5, { via: m, unlock: later(p.unlock, q.unlock) });
  }
  // Groups in common, the nearest ones first.
  const ga = x.groups.get(a.id), gb = x.groups.get(b.id);
  for (const [id, { e, kind, depth }] of ga) {
    const o = gb.get(id); if (!o) continue;
    const sort = kind === 'faction' ? sortOf(e) : placeSort(e); if (!sort) continue;
    const [peer, head, base] = GROUPS[sort], n = base + Math.min(8, depth + o.depth) / 10, from = e.id;
    const chief = kind === 'faction' ? e.data?.leader : e.data?.ruler;
    if (head && chief === a.id) { add(head, n - 0.05, { from, top: 'a' }); continue; }
    if (head && chief === b.id) { add(INV[head], n - 0.05, { from, top: 'b' }); continue; }
    if (LADDER.has(sort) && arr(e.data?.ranks).length) {
      const at = (c) => arr(e.data.ranks).findIndex((r) => r.id === c.data?.standing?.[e.id]), i = at(a), j = at(b);
      if (i >= 0 && j >= 0 && i !== j) { add(i < j ? 'superior' : 'subordinate', n - 0.02, { from, top: i < j ? 'a' : 'b' }); continue; }
    }
    if (sort === 'school' || sort === 'class') {
      if (teaches(a) !== teaches(b)) { add(teaches(a) ? 'teacher' : 'pupil', n, { from, top: teaches(a) ? 'a' : 'b' }); continue; }
      if (teaches(a)) { add('coworker', n, { from }); continue; }
      const d = age(a) - age(b);
      if (sort === 'school' && d && Math.abs(d) <= 4 && age(a) < 20 && age(b) < 20) { add(d > 0 ? 'senpai' : 'kohai', n, { from, top: d > 0 ? 'a' : 'b' }); continue; }
    }
    add(peer, n, { from, weak: WEAK.has(sort) });
  }
  for (const [pid, v] of x.params.get(a.id)) {
    const w = x.params.get(b.id).get(pid);
    if (w && [...v.keys].some((k) => w.keys.has(k))) add(GROUPS[v.sort][0], GROUPS[v.sort][2] + 0.5, { from: pid, weak: WEAK.has(v.sort), label: v.names.find((s) => w.keys.has(low(s))) });
  }
  return found.sort((p, q) => p.n - q.n)[0];
}

function build(g, point) {
  const people = Object.values(g).filter((c) => c?.type === 'character').sort((a, b) => (a.id < b.id ? -1 : 1)), ids = new Set(people.map((c) => c.id));
  const S = written(people, ids, point), out = new Map(people.map((c) => [c.id, []]));
  const plist = paramList(g).map((p) => [p, paramSort(p)]).filter(([, s]) => s);
  // A leader belongs to the group they lead, listed as a member or not.
  const leads = new Map();
  for (const f of Object.values(g)) if (f?.type === 'faction' && ids.has(f.data?.leader)) leads.set(f.data.leader, [...(leads.get(f.data.leader) || []), f.id]);
  const placed = (c) => (leads.has(c.id) ? { ...c, data: { ...c.data, affiliation: [...arr(c.data?.affiliation), ...leads.get(c.id)] } } : c);
  const x = {
    S, fam: new Map(people.map((c) => [c.id, familyOf(c.id, S)])),
    groups: new Map(people.map((c) => [c.id, new Map(groupsOf(placed(c), g).map((v) => [v.e.id, v]))])),
    params: new Map(people.map((c) => [c.id, new Map(plist.length ? plist.filter(([p]) => paramsFor(c, g).includes(p)).map(([p, sort]) => { const names = [].concat(paramValue(p, c.data?.params?.[p.id])).map(String).filter(Boolean); return [p.id, { sort, names, keys: new Set(names.map(low)) }]; }) : [])])),
  };
  people.forEach((a, i) => {
    const offA = new Set(arr(a.data?.autoOff));
    for (let j = i + 1; j < people.length; j++) {
      const b = people[j];
      if (S.get(a.id).has(b.id)) continue;
      const bond = pairBond(a, b, x); if (!bond) continue;
      const { role, from, via, unlock, top, label } = bond, off = offA.has(b.id) || arr(b.data?.autoOff).includes(a.id);
      const src = from || via, more = { detail: '', auto: true, ...(src ? { from: src, why: label || g[src]?.name || '' } : {}), ...(via ? { via: true } : {}), ...(unlock ? { unlock } : {}), ...(off ? { off } : {}), ...(bond.weak ? { weak: true } : {}), n: bond.n };
      const same = INV[role] === role;
      out.get(a.id).push({ id: `auto-${b.id}`, target: b.id, is: term(role, a.data?.gender), role, ...more, ...(same ? {} : { top: top === 'a' }) });
      out.get(b.id).push({ id: `auto-${a.id}`, target: a.id, is: term(INV[role], b.data?.gender), role: INV[role], ...more, ...(same ? {} : { top: top === 'b' }) });
    }
  });
  for (const l of out.values()) l.sort((p, q) => p.n - q.n || g[p.target].name.localeCompare(g[q.target].name));
  return out;
}

const memo = new WeakMap(); // records are replaced, not edited, so one graph always gives one answer
function bondsOf(g, point) {
  if (!memo.has(g)) memo.set(g, new Map());
  const k = point ? `${point.track}:${point.at}` : '', m = memo.get(g);
  if (!m.has(k)) m.set(k, build(g, point));
  return m.get(k);
}

// The automatic relationships of one character, closest first. all: hidden ones too, marked off.
export const autoRelations = (e, g, point, { all } = {}) => (bondsOf(g, point).get(e?.id) || []).filter((r) => all || !r.off);
// Everything between this character and others: what is written, then what follows.
export const relationsFor = (e, g, point) => [...arr(e?.data?.relations).filter((r) => r && g[r.target] && revealed(r.unlock, point)), ...autoRelations(e, g, point)];

// Alike entries together: [{ key, is, why, from, list }]
export function autoGroups(list) {
  const out = new Map();
  for (const r of list) { const key = `${r.is}|${r.from || ''}|${r.why || ''}|${r.off ? 1 : 0}`; if (!out.has(key)) out.set(key, { key, is: r.is, why: r.why, from: r.from, via: r.via, list: [] }); out.get(key).list.push(r); }
  return [...out.values()];
}
const names = (ids, g, cap = 15) => ids.slice(0, cap).map((id) => g[id].name).join(', ') + (ids.length > cap ? ` and ${ids.length - cap} more` : '');

// One character's automatic relationships for the AI: "Clanmate of Aki, Ren (Ash Clan)".
export const autoLines = (e, g, point) => autoGroups(autoRelations(e, g, point).filter((r) => !r.weak)).map((x) => `${x.is} of ${names(x.list.map((r) => r.target), g)}${x.why ? ` (${x.via ? 'through ' : ''}${x.why})` : ''}`);

// The relationships inside a group of characters, each said once.
export function bondLines(ids, g, point) {
  const here = [...new Set(ids)].filter((id) => g[id]), present = new Set(here), out = [], told = new Set();
  for (const id of here) for (const r of arr(g[id].data?.relations)) {
    if (!r || !present.has(r.target) || !revealed(r.unlock, point)) continue;
    // "Lily is Mark's daughter" already says what Mark is to Lily: the other side is listed only when it adds a detail.
    const p = partnerOf(r, id, g[id].data.relations, arr(g[r.target].data?.relations));
    if (p && told.has(p) && !r.detail) continue;
    told.add(r);
    out.push(relationText(r, g[id].name, g[r.target].name));
  }
  const clusters = new Map(), into = (key, head, who) => { if (!clusters.has(key)) clusters.set(key, { head, who: new Set() }); for (const w of who) clusters.get(key).who.add(w); };
  here.forEach((id, i) => {
    for (const r of autoRelations(g[id], g, point)) {
      if (!present.has(r.target) || r.weak) continue;
      const why = r.why ? ` (${r.via ? 'through ' : ''}${r.why})` : '';
      if (INV[r.role] === r.role && r.n) into(`${r.role}|${r.from}`, `${term(r.role)}s${why}`, [id, r.target]);
      else if (r.top) into(`${id}|${r.role}|${r.from}`, `${g[id].name}, ${r.is.toLowerCase()}${why} of`, [r.target]);
      else if (!r.n && i < here.indexOf(r.target)) out.push(relationText(r, g[id].name, g[r.target].name));
    }
  });
  for (const { head, who } of clusters.values()) out.push(`${head}: ${names([...who], g, 40)}`);
  return out;
}
