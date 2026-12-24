// The guided way to make one character: a short talk with the AI, a sheet to look over, then the profile writer and
// the artist take it from there. Always optional; the plain "New character" form stays.
import { cued } from './living.js';
import { fieldOf } from './schema.js';
import { castOrder } from './casting.js';
import { groupsOf, uniformsFor, uniformsOfGroup, withRank } from './uniforms.js';
import { proseFit, withTraits } from './kin.js';
import { giftsOf, stageNamed } from './gifts.js';
import { families } from './palette.js';
import { realHeight } from './height.js';
import { cleanStats } from './stats.js';

// What makes somebody a character and not a description, in the order it is asked.
// needs: [id, short name on the page, what the AI has to learn]
export const ASPECTS = [
  { id: 'part', label: 'Their part', needs: [['part', 'Why the story needs them', 'who they are, and what would not happen in this story without them']] },
  { id: 'want', label: 'What they want', needs: [['want', 'What they want', 'the concrete thing they are after, something the audience can see them win or lose']] },
  { id: 'past', label: 'What made them', needs: [['past', 'What made them this way', 'the one event in their past they still act on today']] },
  { id: 'flaw', label: 'What holds them back', needs: [['flaw', 'What holds them back', 'the fear, lie or habit of their own that keeps costing them']] },
  { id: 'tie', label: 'Who they are tied to', needs: [['tie', 'Who they are tied to', 'the person or group in this story who matters most to them, and what is unfinished between them']] },
  { id: 'way', label: 'How they fight', needs: [
    ['way', 'How they fight', 'how they fight: range, stance, rhythm, the habit an opponent could learn, and what they do when cornered; for someone who does not fight, how they handle danger'],
    ['power', 'What they can do', 'their abilities: what each one does and what it costs or when it fails; trained skills where this world has no powers; or that they have none; and where a special ability runs in their group, whether it has awakened in them'],
    ['arms', 'What they carry', 'their weapons and tools, how they use them and where they got them, or that they carry nothing'],
    ['edge', 'Best and worst at', 'what they are best at and what they are worst at, measured against somebody in the cast'],
  ] },
  { id: 'look', label: 'What you see first', needs: [
    ['body', 'Age and build', 'their age, how tall they are as a number, their build and how they hold themselves'],
    ['look', 'Face, hair and eyes', 'face, hair, eyes, skin and marks, and the one detail that gives them away across a crowd'],
    ['wear', 'What they wear', 'their clothes: cut, colors, how they are worn'],
  ] },
];
export const WANTS = ASPECTS.flatMap((t) => t.needs.map(([id, label, ask]) => ({ id, label, ask, topic: t.id })));
export const MAX_ASKS = 13;

// Recorded like the wizard's lines: run the Narrator workflow with part "guide" after changing one.
const SCRIPT = {
  'c-who': 'Somebody new is about to walk in. Who are they? One line is enough.',
  'c-sheet': 'I can ~grow~ see them now. Did I get them right?',
  'c-making': "Don't blink. I'm bringing them to ~glow~ life.",
  'c-met': 'There they are. ~party~ Say hello.',
};
export const SAID = Object.fromEntries(Object.entries(SCRIPT).map(([k, v]) => [k, cued(v).text]));
export const saidCues = (id) => cued(SCRIPT[id] || '').cues;

// Ways in that fit the story as it stands.
export function openers(all) {
  const cast = castOrder(all.filter((e) => e.type === 'character')), role = (r) => cast.find((c) => c.data.role === r);
  const foe = role('Antagonist'), lead = role('Protagonist') || cast.find((c) => c !== foe), group = all.find((e) => e.type === 'faction');
  if (!lead) return [...(foe ? [`The one who stands up to ${foe.name}`] : ['The one the whole story is about']), 'Someone who has everything to lose', 'An ordinary person who saw something they should not have'];
  return [`Someone ${lead.name} would give up everything for`, foe ? `Someone close to ${foe.name} who wants out` : `The one who stands against ${lead.name}`,
    group ? `Somebody ${group.name} threw out` : `Someone who knows what ${lead.name} is hiding`, 'An ordinary person who saw something they should not have'];
}

const str = (v, n = 400) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, n) : '');
const list = (v) => (Array.isArray(v) ? v : []);
const pick = (k, v) => fieldOf('character', k).opts.find((o) => o.toLowerCase() === str(v).toLowerCase()) || '';
const longer = (v, k) => str(v, k === 'height' || k === 'skin' ? 60 : 600);
export const LOOKS = ['height', 'build', 'face', 'hair', 'eyes', 'skin', 'marks'];
const TOLD = ['concept', 'want', 'past', 'flaw', 'way', 'look'];
const BLANK = { names: [], relations: [], abilities: [], gifts: [], gear: [], stats: {}, off: [], uniform: '', wear: '', palette: [], ...Object.fromEntries([...LOOKS, ...TOLD].map((k) => [k, ''])) };
const named = (v, n, row) => { const had = new Set(); return list(v).map((x) => ({ name: str(x?.name, 60), x })).filter(({ name }) => name && !/^(none|nothing|n\/a)$/i.test(name) && !had.has(name.toLowerCase()) && had.add(name.toLowerCase())).slice(0, n).map(({ name, x }) => ({ name, ...row(x) })); };
const optOf = (type, k, sub, v) => { const f = fieldOf(type, k), o = (sub ? f.of.find((y) => y.k === sub) : f).opts; return o.find((y) => y.toLowerCase() === str(v).toLowerCase()) || ''; };
// How a special ability of their group stands in them: awakened, not awakened, or never to be theirs.
export const GIFT_STATES = ['awake', 'dormant', 'none'];
// The character on one page, as the AI proposes them. null: nothing to show.
export function cleanSheet(o) {
  const name = str(o?.name, 60).replace(/^["“]|["”]$/g, ''); if (!name) return null;
  const names = [...new Set(list(o.names).map((x) => str(x, 60)).filter((x) => x && x.toLowerCase() !== name.toLowerCase()))].slice(0, 3);
  const out = { ...BLANK, name, names, role: pick('role', o.role) || 'Supporting', gender: pick('gender', o.gender), age: str(o.age, 12), affiliation: str(o.affiliation, 60), origin: str(o.origin, 60), rank: str(o.rank, 60) };
  for (const k of [...LOOKS, ...TOLD, 'wear']) out[k] = longer(o[k], k);
  out.relations = list(o.relations).map((r) => ({ target: str(r?.target, 60), is: str(r?.is, 60) })).filter((r) => r.target && r.is).slice(0, 5);
  out.abilities = named(o.abilities, 5, (x) => ({ type: optOf('character', 'abilities', 'type', x.type), description: str(x.description), visual: str(x.visual), limits: str(x.limits, 120) }));
  out.gear = named(o.gear, 4, (x) => ({ kind: optOf('item', 'kind', '', x.kind) || 'Other', summary: str(x.summary), appearance: str(x.appearance) }));
  out.gifts = named(o.gifts, 4, (x) => ({ state: GIFT_STATES.includes(x.state) ? x.state : 'dormant', stage: str(x.stage, 60), how: str(x.how, 160) }));
  return out.concept ? out : null;
}
// A page written by an earlier version has fewer things on it.
export const wholeSheet = (p) => (p ? { ...BLANK, ...p } : p);

// The person on the page as a record would have them, to ask what their clan passes on and what it wears.
export function standIn(p, g) {
  const find = (type, name) => name && Object.values(g).find((x) => x.type === type && x.name.toLowerCase() === name.toLowerCase())?.id, group = find('faction', p.affiliation);
  const ch = { id: p.name || 'new', type: 'character', name: p.name || '', data: { affiliation: group ? [group] : [], origin: find('location', p.origin) || '', age: p.age, gender: p.gender, hair: p.hair || '', eyes: p.eyes || '', skin: p.skin || '', palette: p.palette || [], traitsOff: p.off || [], stats: p.stats || {} } };
  const data = p.rank && withRank(ch, p.rank, g); return data ? { ...ch, data } : ch;
}
// Uniforms they could wear: the ones meant for them, else whatever their groups have.
export function uniformsAt(p, g) {
  const ch = standIn(p, g), mine = uniformsFor(ch, g);
  return (mine.length ? mine : [...new Set(groupsOf(ch, g).flatMap((x) => uniformsOfGroup(x.e.id, g)))]).slice(0, 4);
}

const first = (t) => t && t[0].toUpperCase() + t.slice(1);
// What holds for everybody, whatever the AI wrote or the author typed: a height is a number, and somebody of a clan has
// the traits of that clan, unless the author took one off or their age says otherwise.
export function fitSheet(p, g) {
  const out = { ...p, height: realHeight(p.height, { age: p.age, gender: p.gender, seed: p.name }) }, ch = standIn({ ...out, palette: [] }, g), d = withTraits(ch, g);
  out.palette = d.palette;
  for (const [k, part] of [['hair', 'Hair'], ['eyes', 'Eyes'], ['skin', 'Skin']]) {
    const c = d.palette.find((x) => x.part === part), text = d[k];
    out[k] = c?.name && !families(text).length && !text.toLowerCase().includes(c.name.toLowerCase()) ? first([c.name, text && text[0].toLowerCase() + text.slice(1)].filter(Boolean).join(', ')) : text;
  }
  // Every special ability of their groups is on the page, and it sleeps until somebody says otherwise.
  const had = (p) => (out.gifts || []).find((x) => x.name.toLowerCase() === p.name.toLowerCase()), runs = giftsOf({ ...ch, data: { ...ch.data, gifts: [] } }, g).map((x) => x.p);
  out.gifts = runs.map((p) => { const x = had(p), state = x?.state || 'dormant'; return { name: p.name, power: p.id, state, stage: state === 'awake' ? stageNamed(p, x.stage) : '', how: state === 'awake' ? x.how || '' : '' }; });
  out.abilities = out.abilities.filter((a) => !runs.some((p) => p.name.toLowerCase() === a.name.toLowerCase()));
  for (const k of TOLD) out[k] = proseFit(out[k], { ...ch, data: d }, g);
  out.stats = cleanStats(out.stats);
  if (out.uniform && out.uniform !== 'own' && !uniformsAt(out, g).some((u) => u.id === out.uniform)) out.uniform = '';
  return out;
}
export const SHEET_PARTS = [['want', 'Wants'], ['flaw', 'Held back by'], ['past', 'Made by'], ['way', 'Fighting style'], ['look', 'You notice']];
const lookOf = (p) => LOOKS.filter((k) => p[k]).map((k) => (['hair', 'eyes', 'skin'].includes(k) && !new RegExp(`\\b${k}\\b`, 'i').test(p[k]) ? `${p[k]} ${k}` : p[k])).concat(p.look || []).join('. ').replace(/\.\.+/g, '.');

// Everything settled, for the writer of the full profile. The author's words come first.
export const briefOf = (s) => { const p = wholeSheet(s.sheet); return [WANTS.filter((n) => s.settled?.[n.id]).map((n) => `${n.label}: ${s.settled[n.id]}`).join('\n'),
  p && [p.concept, ...SHEET_PARTS.map(([k, l]) => p[k] && `${l}: ${p[k]}`), `Looks: ${lookOf(p)}`, p.wear && `${p.uniform && p.uniform !== 'own' ? 'Wears the uniform their own way' : 'Wears'}: ${p.wear}`,
    p.abilities.length ? `Abilities: ${p.abilities.map((a) => `${a.name}${a.description ? ` (${a.description})` : ''}`).join('; ')}` : 'Abilities: none', ...p.gifts.map((x) => (x.state === 'awake' ? `Special ability, awakened: ${[x.name, x.stage, x.how].filter(Boolean).join(', ')}` : `Special ability ${x.name}: ${x.state === 'none' ? 'they do not have it and never will' : 'not awakened, they cannot use it'}`)), p.gear.length ? `Carries: ${p.gear.map((x) => x.name).join(', ')}` : 'Carries no weapon'].filter(Boolean).join('\n')].filter(Boolean).join('\n\n'); };

// 0..1. live: how far the writing and drawing are.
export function creatorProgress(s, live = 0) {
  if (!s) return 0;
  if (s.made) return 0.6 + 0.4 * live;
  return s.sheet ? 0.6 : 0.55 * (s.enough ? 1 : WANTS.filter((n) => s.settled?.[n.id]).length / WANTS.length);
}
