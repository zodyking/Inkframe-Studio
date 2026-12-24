// Who the story is about. Reads every character's own record and where they already appeared, and turns it into
// what a story writer needs: what drives each one, their own storyline, when they come in and where they stand now.
import { plain } from './rich.js';
import { relationText } from './relations.js';
import { autoLines } from './bonds.js';
import { ranksOf } from './uniforms.js';
import { FILLER_RULE } from './filler.js';
import { giftDue, giftGuide, giftLines } from './gifts.js';
import { growthOf, statGuide, statText, statsAt } from './stats.js';
import { EVENTS, groupsAt, isGone, lifeOf, lifeText, statusAt } from './life.js';

const clip = (s, n) => { const t = plain(String(s || '')).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const arr = (v) => (Array.isArray(v) ? v : []);
const num = (e) => +e?.data?.number || 0;
export const trackOf = (type) => (type === 'episode' ? 'anime' : 'manga');
const typeOf = (track) => (track === 'anime' ? 'episode' : 'chapter');
const unitWord = (track) => typeOf(track);

const RANK = ['Protagonist', 'Deuteragonist', 'Antagonist', 'Rival', 'Mentor', 'Ally', 'Supporting', '', 'Minor', 'Background'];
const weight = (c) => { const i = RANK.indexOf(c.data.role || ''); return i < 0 ? 7 : i; };
// People made to fill small parts. Everybody else has a story of their own.
export const isFiller = (c) => ['Minor', 'Background'].includes(c?.data?.role);
export const castOrder = (list) => [...list].sort((a, b) => weight(a) - weight(b));

// The chapter or episode somebody first enters in, when the user set one.
export const entrance = (c, track) => +c?.data?.entrance?.[track] || 0;
export const waiting = (c, point) => !!point && entrance(c, point.track) > point.at;

// Everyone who is in a chapter or episode: planned, speaking in the script, or drawn.
export function peopleOf(e) {
  const d = e.data, out = new Set(arr(d.cast));
  for (const s of arr(d.script?.scenes)) for (const b of arr(s.beats)) if (b.speaker) out.add(b.speaker);
  for (const f of [...arr(d.pages).flatMap((p) => arr(p.panels)), ...arr(d.scenes).flatMap((s) => arr(s.shots))]) {
    for (const c of arr(f.cast)) out.add(c.id);
    for (const l of arr(f.dialogue)) if (l.speaker) out.add(l.speaker);
  }
  return out;
}

// The chapters or episodes somebody is in, in order.
export const appearances = (id, all, track) => all.filter((e) => e.type === typeOf(track) && peopleOf(e).has(id)).sort((a, b) => num(a) - num(b));
// Where somebody comes in: as the author set it, else the first one they are in. 0 when neither says.
export const introduced = (c, all, track) => entrance(c, track) || num(appearances(c.id, all, track).find((e) => num(e)));

// What became of each character so far: { id: { first, last, times, now: [{ at, text }] } }, before point when given.
export function trails(all, track, before = Infinity) {
  const out = {};
  const units = all.filter((e) => e.type === typeOf(track) && num(e) < before).sort((a, b) => num(a) - num(b));
  for (const e of units) {
    const t = (id) => (out[id] ||= { first: num(e), last: num(e), times: 0, now: [] });
    for (const id of peopleOf(e)) { const x = t(id); x.last = num(e); x.times++; }
    for (const c of arr(e.data.changes)) if (c.who && (c.text || c.event)) t(c.who).now.push({ at: num(e), unit: e.id, text: c.text || c.event });
  }
  return out;
}

const from = (u, track) => (+u?.[track] ? ` (not known before ${unitWord(track)} ${+u[track]})` : '');

// One character as the writers see them.
function profile(c, g, { all, track, at, trail, arcs }) {
  const d = c.data, w = unitWord(track), point = { track, at }, status = statusAt(c, all, point, { before: true }), life = lifeOf(c, all, track);
  const was = life.filter((x) => x.at < at).slice(-4), next = life.filter((x) => x.at >= at && !x.unit);
  const who = [d.role, status !== 'Alive' && status, d.age && `age ${d.age}`, d.occupation, ...ranksOf(c, g).filter((r) => r.group).map((r) => `${r.name} of ${r.group.name}`), ...groupsAt(c, all, point).filter((x) => g[x] && !ranksOf(c, g).some((r) => r.group?.id === x)).map((x) => g[x].name)].filter(Boolean).join(', ');
  const bonds = arr(d.relations).filter((r) => g[r.target]).slice(0, 5).map((r) => relationText(r, c.name, g[r.target].name) + from(r.unlock, track));
  // Clanmates, teammates and family nobody had to write down.
  const follows = autoLines(c, g, { track, at }).slice(0, 4);
  const own = arr(d.arcs).filter((a) => a.name || a.detail).map((a) => [a.name, clip(a.detail, 220)].filter(Boolean).join(': ') + from(a.unlock, track));
  const inArcs = arcs.filter((a) => arr(a.cast).includes(c.id)).map((a) => a.name).filter(Boolean);
  const enters = entrance(c, track), last = trail?.now.at(-1);
  const place = trail?.times ? `In ${trail.times} ${w}${trail.times > 1 ? 's' : ''} so far, ${trail.first === trail.last ? `${w} ${trail.first}` : `first ${trail.first}, last ${trail.last}`}` : enters ? `Not in the story yet, enters in ${w} ${enters}` : 'Not in the story yet';
  return [
    `## ${c.name}${who ? ` (${who})` : ''}`, clip(d.summary || d.concept, 260),
    [arr(d.traits).length && `Is: ${d.traits.join(', ')}`, d.goals && `Wants: ${clip(d.goals, 140).replace(/\.$/, '')}`, d.fears && `Fears: ${clip(d.fears, 100).replace(/\.$/, '')}`].filter(Boolean).join('. '),
    d.backstory && `Past: ${clip(d.backstory, 320)}`, own.length && `Own storyline: ${own.join(' | ')}`,
    bonds.length && `Ties: ${bonds.join('; ')}`,
    follows.length && `Also: ${follows.join('; ')}`,
    statText(c, g, point) && `Stats: ${statText(c, g, point)}`,
    arr(d.abilities).length && `Can: ${d.abilities.slice(0, 4).map((a) => a.name + from(a.unlock, track)).filter(Boolean).join(', ')}`,
    ...giftLines(c, g, point).map((x) => `Special ability: ${x}`),
    was.length && `Life so far: ${was.map((x) => lifeText(x, g, track)).join(' | ')}`,
    next.length && `Set by the author, show it there and never before: ${next.map((x) => lifeText(x, g, track)).join(' | ')}`,
    inArcs.length && `Belongs to: ${inArcs.join(', ')}`,
    `${place}.${last ? ` Now (since ${w} ${last.at}): ${last.text}` : ''}`,
  ].filter(Boolean).join('\n');
}

// The cast for anybody planning story. at: the number of the first chapter or episode being written.
export function castBook(all, g, { series, track = 'manga', at = Infinity, max = 18, first = [] } = {}) {
  const lead = new Set(first), people = castOrder(all.filter((x) => x.type === 'character')).sort((a, b) => lead.has(b.id) - lead.has(a.id));
  const seen = trails(all, track, at), arcs = arr(series?.data?.arcs);
  const cast = people.filter((c) => !isFiller(c) || lead.has(c.id)), filler = people.filter((c) => !cast.includes(c)), point = { track, at };
  const line = (c) => `${c.name}${c.data.role ? ` (${c.data.role})` : ''}${c.data.summary ? `: ${clip(c.data.summary, 110)}` : ''}${entrance(c, track) > at ? ` Enters in ${unitWord(track)} ${entrance(c, track)}.` : seen[c.id]?.times ? ` Last in ${unitWord(track)} ${seen[c.id].last}.` : ''}`;
  return [
    cast.length && `CAST (from their own records):\n${cast.slice(0, max).map((c) => profile(c, g, { all, track, at, trail: seen[c.id], arcs })).join('\n\n')}`,
    cast.length > max && `MORE CAST:\n${cast.slice(max, max + 40).map(line).join('\n')}`,
    statGuide(cast.slice(0, max), g, point),
    giftGuide(cast.slice(0, max), g, point),
    filler.length && `FILLER WITH A NAME (small parts only):\n${filler.slice(0, 30).map((c) => `${c.name}: ${[c.data.occupation, ...arr(c.data.affiliation).map((x) => g[x]?.name)].filter(Boolean).join(', ') || clip(c.data.summary, 60)}${arr(c.data.arcs)[0]?.detail ? `. ${clip(c.data.arcs[0].detail, 140)}` : ''}${entrance(c, track) > at ? ` Enters in ${unitWord(track)} ${entrance(c, track)}.` : seen[c.id]?.times ? ` Last in ${unitWord(track)} ${seen[c.id].last}.` : ''}`).join('\n')}`,
  ].filter(Boolean).join('\n\n');
}

// Where the people in a scene stand after everything before it, and who has to stay out.
export function standing(all, g, ids, point) {
  if (!point) return '';
  const seen = trails(all, point.track, point.at), w = unitWord(point.track);
  const now = ids.filter((id) => g[id]).flatMap((id) => { const t = seen[id]; return t?.now.length ? [`${g[id].name}: ${t.now.slice(-2).map((x) => `${x.text} (${w} ${x.at})`).join('; ')}`] : t?.times ? [] : [`${g[id].name}: first appearance, give them an entrance`]; });
  const out = all.filter((c) => c.type === 'character' && !ids.includes(c.id) && waiting(c, point) && !seen[c.id]?.times).map((c) => c.name);
  // Life events: who is out of the story, what this very chapter has to show, and what is saved for later.
  const people = all.filter((c) => c.type === 'character'), here = new Set(ids);
  const lives = people.map((c) => ({ c, life: lifeOf(c, all, point.track), status: statusAt(c, all, point, { before: true }) }));
  const said = ({ c, life, status }) => { const since = life.findLast((x) => x.status && x.at < point.at); return `${c.name}: ${status.toLowerCase()}${since ? ` since ${w} ${since.at}` : ''}`; };
  const off = lives.filter((x) => isGone(x.status)).map(said), away = lives.filter((x) => ['Missing', 'Presumed dead', 'Captured'].includes(x.status)).map(said);
  const due = lives.flatMap(({ c, life }) => life.filter((x) => x.at === point.at).map((x) => `${c.name}: ${lifeText(x, g)}`));
  for (const c of people) due.push(...giftDue(c, g, point).map((x) => `${c.name}: ${x}`));
  for (const c of people) for (const x of growthOf(c, g, point.track)) if (x.at === point.at) {
    const was = new Map(statsAt(c, g, { ...point, at: point.at - 1 }).map((s) => [s.p.id, s.value])), now = statsAt(c, g, point).filter((s) => s.value != null && s.value !== was.get(s.p.id));
    if (now.length) due.push(`${c.name}: ${now.map((s) => `${s.p.name} ${was.get(s.p.id) == null ? '' : `${was.get(s.p.id)} `}to ${s.value}`).join(', ')}${x.detail ? ` (${x.detail})` : ''}`);
  }
  const later = lives.filter((x) => here.has(x.c.id)).flatMap(({ c, life }) => life.filter((x) => x.at > point.at && x.status).slice(0, 1).map((x) => `${c.name}: ${x.event} in ${w} ${x.at}`));
  return [off.length && `NOT AROUND (only in memories, talk or flashbacks, unless this ${w} brings them back):\n${off.join('\n')}`,
    away.length && `AWAY (not with the others until something brings them back):\n${away.join('\n')}`,
    due.length && `HAPPENS IN THIS ${w.toUpperCase()} (must be shown):\n${due.join('\n')}`,
    later.length && `SAVED FOR LATER (never do or give away now):\n${later.join('\n')}`,
    now.length && `WHERE THEY STAND NOW:\n${now.join('\n')}`, out.length && `NOT IN THE STORY YET (never show, name or mention): ${out.join(', ')}`].filter(Boolean).join('\n\n');
}

export const CASTING_RULE = `Grow the story out of the CAST. What they want, fear, hide and did before is what causes events, and their ties decide who helps, clashes or betrays. When a character appears, their own storyline moves a step. Places are lived in: the people who work, wait and pass there are seen at it, and now and then one of them says or does the thing that matters. Give the leads quiet moments with them, so there is something to lose. ${FILLER_RULE}`;
// For whoever decides who appears when.
export const ROTATION_RULE = 'Choose who each one needs: usually 2 to 6 of the CAST, picked by role, place, ties and storyline. The leads carry most of them, the others come and go, and nobody appears just to be seen. Bring people into the story over time, each entrance with a reason and an effect; not everyone has to be in by the end. Somebody marked as entering later stays out, unnamed, until then. Somebody who has been away for long returns when the story calls for them. The dead and sealed appear only in memories until something brings them back.';
export const CHANGE_SHAPE = '"changes":[{"name":"cast member","now":"what is different for them afterwards, under 15 words","event":"only for a real turning point in their life, one of ' + EVENTS.filter((x) => x !== 'Other').join('|') + '; else leave out"}]';
