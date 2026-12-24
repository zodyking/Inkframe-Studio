// The new series wizard: an interview with the AI, a plan of what the first episode or chapter needs, then the build.
// The conversation is kept apart from the series (server/ai/setup.mjs). series.data.wizard is {} until the setup is
// finished or skipped, then { done: true }.
import { cued } from './living.js';
import { fieldOf } from './schema.js';
import { normalizePlan } from './worldplan.js';
import { cleanFace } from './showrunner.js';

export const UNNAMED = 'Untitled series';

// What the interview has to settle, in the order it is asked. needs: the decisions a story cannot be written without,
// [id, short name on the page, what the AI has to learn]. A question that settles none of them is never shown.
export const TOPICS = [
  { id: 'premise', label: 'Premise', needs: [
    ['hook', 'What sets it off', 'the event that breaks the normal life of the lead and leaves them no way back'],
    ['question', 'The big question', 'the one question the whole series makes people wait for, such as whether someone is saved or who is lying'] ] },
  { id: 'world', label: 'World', needs: [
    ['wrong', 'What is wrong with the world', 'what is broken or unfair in this world, who pays for it every day and who lives well from it'] ] },
  { id: 'nations', label: 'Nations', needs: [
    ['conflict', 'What they fight over', 'the nations, cities or groups that matter, the one thing they cannot all have, and why neither can give way'] ] },
  { id: 'rules', label: 'Powers and rules', needs: [
    ['power', 'What powers can do', 'what the powers, technology or skills of this story can do and who gets them, or that there are none'],
    ['cost', 'What power costs', 'the limit or the price of using them, one that hurts and cannot be dodged; without powers, what every use of force or skill risks'] ] },
  { id: 'lead', label: 'Lead', needs: [
    ['want', 'What the lead wants', 'who the lead is and the concrete thing they are after, something the audience can see them win or lose'],
    ['stakes', 'What they stand to lose', 'what happens to them or someone they love if they fail or walk away'],
    ['flaw', 'What holds them back', 'the fear, lie or habit of their own that keeps making things worse, and where it comes from'] ] },
  { id: 'circle', label: 'People close to them', needs: [
    ['ally', 'Who stands with them', 'the person who matters most to them from the start, and what the two disagree about'] ] },
  { id: 'foe', label: 'What stands in the way', needs: [
    ['foe', 'Who stands in the way', 'the person or force working against the lead, what they want, and why they believe they are right'] ] },
  { id: 'opening', label: 'How it opens', needs: [
    ['trouble', 'What goes wrong first', 'what goes wrong in the first episode or chapter, and the choice it forces on the lead'],
    ['last', 'How the first one ends', 'what has changed for good when the first episode or chapter ends, and what makes people need the next one'] ] },
];
export const NEEDS = TOPICS.flatMap((t) => t.needs.map(([id, label, ask]) => ({ id, label, ask, topic: t.id })));
export const needOf = (id) => NEEDS.find((n) => n.id === id);
export const openNeeds = (settled = {}, needs = NEEDS) => needs.filter((n) => !settled[n.id]);
// Asked by the app itself after the AI has what it needs, answered with one click.
export const PICKS = [{ id: 'look', label: 'Art style' }, { id: 'medium', label: 'Manga or anime' }];
export const MAX_ASKED = 15;
const topicIds = TOPICS.map((t) => t.id);
const needsOf = (topics) => topics.flatMap((t) => t.needs.map(([id]) => ({ id, topic: t.id })));

// Recorded once in the default narrator's voice, so a first series is guided before any voice is downloaded.
// After changing a line, run the Narrator workflow with part "guide": it saves them to web/public/guide.
const SCRIPT = {
  hello: "~glow~ Welcome. I'm your narrator. Tell me about the series in your head, and together we'll build it, all the ~dash~ way to its first episode.",
  premise: 'Do you have an idea for your series? Tell me what it is about. One line is enough.',
  look: 'What should it look like? The style you choose here guides every picture we draw.',
  medium: 'One more thing. Do we begin with the manga, or the anime?',
  plan: "I know enough. Here is ~grow~ everything your first story needs. Look it over, and I'll build it.",
  build: "Now watch. I'm ~quake~ building your world, your people, and your first story.",
  question: 'Before I go on, I need a decision only ~zoom~ you can make.',
  ready: 'It is ~party~ done. Your series is ready, and the first story is waiting for you.',
};

// What is said, and where it acts. Cues never reach the recordings.
export const LINES = Object.fromEntries(Object.entries(SCRIPT).map(([k, v]) => [k, cued(v).text]));
export const cuesOf = (line) => { const v = Object.values(SCRIPT).find((x) => cued(x).text === line); return v ? cued(v).cues : undefined; };

export const IDEAS = [
  'A salvager girl finds a memory of the end of the world, and it is only a week old.',
  'The last lamplighter in a city without sunrise learns that the dark is hiding someone.',
  'A retired demon king runs a failing noodle shop next door to the hero who beat him.',
  'Every eclipse, a school basketball team wakes up a hundred years in the past.',
  'A boy who cannot dream is hired to guard a town whose nightmares are real.',
  'Two rival mapmakers are lost inside the map they both drew.',
  'A mecha pilot discovers that her machine remembers its last pilot, and misses him.',
  'A ghost has one summer to win the cooking contest she died before entering.',
];
export const AUDIENCES = ['Shonen', 'Shojo', 'Seinen', 'Josei', 'All ages'];
// How long the first episode or chapter is.
export const LENGTHS = { episode: [6, 12, 22], chapter: [8, 18, 30] };
export const lengthOf = (type, n) => (LENGTHS[type].includes(+n) ? +n : LENGTHS[type][type === 'episode' ? 2 : 1]);

const str = (v, n = 400) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, n) : '');
const list = (v) => (Array.isArray(v) ? v : []);
const pick = (v, all, d = '') => all.find((x) => x.toLowerCase() === str(v).toLowerCase()) || d;
const rows = (v, max, fn) => { const seen = new Set(); return list(v).map((x) => x && typeof x === 'object' && { ...x, name: str(x.name, 60) }).filter((x) => x && x.name && !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase())).slice(0, max).map(fn); };
const opts = (type, k) => fieldOf(type, k).opts;

// ---------- The interview ----------
export const choicesOf = (v) => [...new Set(list(v).map((x) => str(cued(x).text, 140)).filter(Boolean))].slice(0, 4);
const wordsOf = (v) => new Set(str(v).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
const alike = (a, b) => { const x = wordsOf(a), y = wordsOf(b); if (x.size < 3 || y.size < 3) return str(a).toLowerCase() === str(b).toLowerCase(); let n = 0; for (const w of x) if (y.has(w)) n++; return n / Math.min(x.size, y.size) > 0.75; };
// One reply of the interviewer, checked. null: nothing to show. why: what is wrong with the question, so it can be asked for again.
// Choices are lettered on the page, so an author may answer "B and C". Whoever reads such an answer needs the wording:
// it is left out only where the answer is made of the choices themselves.
export const letterOf = (i) => String.fromCharCode(65 + i);
export const offered = (choices, answer = '') => (!choices?.length || (answer && answer.split('\n').every((l) => choices.includes(l))) ? '' : ` [Choices shown: ${choices.map((c, i) => `${letterOf(i)}. ${c}`).join(' ')}]`);
export const CHOICE_RULE = 'The author sees your choices lettered A, B, C, D and may answer by letter, number, order or description, name several, or all but one, and add to them. Read that as the full wording of those choices, joined into one decision when there are several. Never say you lack the wording and never ask which ones they meant.';

// How much is known is counted from the decisions made, never taken from the model's word.
// topics: what this talk has to settle; the character creator has its own.
export function cleanTurn(o, { known = {}, settled = {}, asked = [], topics = TOPICS } = {}) {
  if (!o || typeof o !== 'object') return null;
  const brief = {}, now = { ...settled }, needs = needsOf(topics);
  for (const { id: k } of topics) { const v = str(o.brief?.[k], 700); if (v) brief[k] = v; }
  for (const n of needs) { const v = str(o.settled?.[n.id], 300); if (v.length > 5) now[n.id] = v; }
  const share = Object.fromEntries(topics.map((t) => [t.id, Math.max(+known[t.id] || 0, t.needs.filter(([id]) => now[id]).length / t.needs.length)]));
  const open = openNeeds(now, needs), enough = !open.length, raw = cued(str(o.question, 500)), line = cued(str(o.reply, 500)), question = raw.text, choices = choicesOf(o.choices), aim = open.find((n) => n.id === o.decides);
  const out = { reply: line.text, cues: { reply: line.cues, text: raw.cues }, question: enough ? '' : question, decides: enough ? '' : (aim || open[0]).id, topic: enough ? '' : (aim || open[0]).topic, choices, brief, settled: now, known: share, enough };
  if (enough) return out;
  const why = !question ? `These are still open: ${open.map((n) => n.id).join(', ')}. Ask about one of them.` : !aim ? `"decides" has to be one of the decisions still open: ${open.map((n) => n.id).join(', ')}.`
    : asked.some((q) => alike(q, question)) ? 'That question was already asked. Ask about something still open.' : choices.length < 2 ? 'Give 3 or 4 choices.' : '';
  return why ? { ...out, why } : out;
}
// A decision the build needs from the author, or null.
export function cleanQuestion(o) {
  const { text, cues } = cued(str(o?.question?.text ?? o?.question, 500)), choices = choicesOf(o?.question?.choices ?? o?.choices);
  return text && choices.length > 1 ? { text, choices, cues } : null;
}

// ---------- The plan ----------
const PART = { cast: 7, recurring: 14, extras: 14, groups: 4, powers: 4, items: 5, creatures: 3, lore: 3 };
// How common powers are in the story: nobody has any, a few do, or they are part of life.
export const POWERED = ['none', 'rare', 'common'];
export const ROLES = opts('character', 'role');
// Weapons, tools and the like; a habit, a place or a skill is not an item.
const ITEM_KINDS = opts('item', 'kind');
export function cleanPlan(o) {
  if (!o || typeof o !== 'object') return null;
  const w = o.world || {}, powered = pick(o.powered, POWERED), none = powered === 'none', geo = normalizePlan({ world: w, map: o.map, regions: o.nations }, { nations: 4 }), f = o.first || {}, s = o.story || {};
  const plan = {
    title: str(o.title, 60).replace(/^["“]|["”]$/g, ''), logline: str(o.logline, 300), genre: list(o.genre).map((x) => str(x, 24)).filter(Boolean).slice(0, 4), tone: str(o.tone, 60), audience: pick(o.audience, AUDIENCES),
    world: { name: str(w.name, 60) || 'The world', summary: str(w.summary, 900), era: str(w.era, 60), powerSystem: none ? '' : str(w.powerSystem, 900) }, powered, map: geo.map, nations: geo.regions,
    groups: rows(o.groups, PART.groups, (x) => ({ name: x.name, kind: pick(x.kind, opts('faction', 'kind'), 'Other'), nation: str(x.nation, 60), leader: str(x.leader, 60), summary: str(x.summary) })),
    powers: rows(none ? [] : o.powers, PART.powers, (x) => ({ name: x.name, kind: pick(x.kind, opts('power', 'kind'), 'Other'), group: str(x.group, 60), summary: str(x.summary) })),
    items: rows(o.items, PART.items, (x) => ({ name: x.name, kind: pick(x.kind, ITEM_KINDS, 'Other'), owner: str(x.owner, 60), summary: str(x.summary), special: none ? '' : str(x.special, 200) })),
    creatures: rows(o.creatures, PART.creatures, (x) => ({ name: x.name, kind: pick(x.kind, opts('creature', 'kind'), 'Other'), summary: str(x.summary) })),
    lore: rows(o.lore, PART.lore, (x) => ({ name: x.name, category: pick(x.category, opts('lore', 'category'), 'Other'), summary: str(x.summary) })),
    cast: rows(o.cast, PART.cast, (x) => ({ name: x.name, role: pick(x.role, ROLES, 'Supporting'), gender: pick(x.gender, opts('character', 'gender')), age: str(x.age, 12), concept: str(x.concept, 300), nation: str(x.nation, 60), group: str(x.group, 60), gift: none ? '' : str(x.gift, 240), change: none ? '' : str(x.change, 240) })),
    recurring: [], extras: [...new Set(list(o.extras).map((x) => str(x?.name ?? x, 40).toLowerCase()).filter(Boolean))].slice(0, PART.extras),
    story: { opening: str(s.opening, 600), turn: str(s.turn, 600), ending: str(s.ending, 600) },
    first: { title: str(f.title, 60), summary: str(f.summary, 1200), moments: list(f.moments).map((x) => str(x, 240)).filter(Boolean).slice(0, 6), hook: str(f.hook, 300), cast: list(f.cast).map((x) => str(x?.name ?? x, 60)).filter(Boolean) },
  };
  // Where few have powers, one transformation is an event; a second would make it a habit.
  if (powered === 'rare') { const first = plan.cast.find((c) => c.change); for (const c of plan.cast) if (c !== first) c.change = ''; }
  const leads = new Set(plan.cast.map((c) => c.name.toLowerCase()));
  plan.recurring = rows(o.recurring, PART.recurring, (x) => ({ ...cleanFace(x), nation: str(x.nation, 60), group: str(x.group, 60), enters: Math.min(99, Math.max(1, Math.round(+x.enters) || 1)) })).filter((x) => !leads.has(x.name.toLowerCase()));
  // Somebody the first story is told with is there from the first story on.
  for (const x of plan.recurring) if (plan.first.cast.some((n) => n.toLowerCase() === x.name.toLowerCase())) x.enters = 1;
  return plan.cast.length && plan.logline && plan.first.summary && plan.nations.length ? plan : null;
}
// What a producer would send back, or ''. Asked for once more, never insisted on.
export function planFault(plan) {
  if (plan.recurring.length < 4) return 'The leads have almost nobody around them. Add the recurring people this community needs, each with a thread of their own, unless the story truly takes place without anybody else.';
  if (plan.extras.length < 3) return 'The places in the first story are empty. Name the everyday people seen in them under extras.';
  if (plan.powered !== 'common' && plan.cast.length > 2 && plan.cast.filter((c) => c.gift).length > plan.cast.length / 2) return 'Too many of the cast have a power. Keep it for those whose part in the story fails without it, or say that powers are common in this world.';
  return '';
}
// Who the first story needs, counted by the part they play.
export function headcount(plan) {
  const n = {}; for (const c of plan?.cast || []) n[c.role] = (n[c.role] || 0) + 1;
  return [...ROLES.filter((r) => n[r]).map((r) => [r, n[r]]), ...(plan?.recurring?.length ? [['Recurring', plan.recurring.length]] : []), ...(plan?.extras?.length ? [['Filler', plan.extras.length]] : [])];
}
export const storyText = (b = {}) => [['The beginning', b.opening], ['What changes everything', b.turn], ['The end', b.ending]].filter(([, v]) => str(v)).map(([k, v]) => `${k}: ${v}`).join('\n\n');

// ---------- The build ----------
// share: how much of the bar a phase fills. pictures: only with an image service connected.
export const PHASES = [
  { id: 'world', label: 'World', share: 12 }, { id: 'codex', label: 'Codex', share: 12 }, { id: 'story', label: 'Story', share: 7 }, { id: 'cast', label: 'Characters', share: 27 },
  { id: 'script', label: 'Script', share: 12 }, { id: 'board', label: 'Storyboard', share: 10 }, { id: 'art', label: 'Pictures', share: 20, pictures: true },
];
export const phasesOf = (build) => PHASES.filter((p) => !p.pictures || build?.pictures);
const TALK = 0.22; // the interview is the first stretch of the same bar
export const talkProgress = (s) => { if (!s) return 0; if (s.plan) return 1; const picks = PICKS.filter((p) => s.picks?.[p.id]).length; return s.enough ? 0.85 + picks * 0.05 : 0.85 * topicIds.reduce((a, k) => a + (+s.known?.[k] || 0), 0) / topicIds.length; };
// 0..1 across the whole project. live: how far the phase at work is, 0..1.
export function progressOf(s, live = 0) {
  if (!s) return 0;
  const b = s.build; if (!b) return TALK * talkProgress(s);
  if (b.state === 'done') return 1;
  const list = phasesOf(b), all = list.reduce((a, p) => a + p.share, 0);
  const got = list.reduce((a, p) => a + (b.done?.[p.id] ? p.share : p.id === b.phase ? p.share * Math.min(0.98, live) : 0), 0);
  return TALK + (1 - TALK) * (got / all);
}

export const inWizard = (series) => !!series?.data?.wizard && !series.data.wizard.done;
// The finished story in the words of the plan, for when the AI can't tell it.
export const recapOf = (plan) => [plan?.logline, plan?.first?.summary, plan?.first?.hook].filter(Boolean).join(' ');
// Empty and never offered the wizard, like a series made before there was one.
const untouched = ({ data: d = {}, counts = {} }) => !d.wizard && !['logline', 'artStyle', 'story'].some((k) => str(d[k])) && !d.arcs?.length && !Object.values(counts).some(Boolean);
// The page a series from the list opens on.
export const doorOf = (s) => (inWizard(s) || untouched(s) ? 'start' : 'home');
