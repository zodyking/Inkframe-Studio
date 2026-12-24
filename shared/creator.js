// The guided way to make one character: a short talk with the AI, a sheet to look over, then the profile writer and
// the artist take it from there. Always optional; the plain "New character" form stays.
import { cued } from './living.js';
import { fieldOf } from './schema.js';
import { castOrder } from './casting.js';

// What makes somebody a character and not a description, in the order it is asked.
// needs: [id, short name on the page, what the AI has to learn]
export const ASPECTS = [
  { id: 'part', label: 'Their part', needs: [['part', 'Why the story needs them', 'who they are, and what would not happen in this story without them']] },
  { id: 'want', label: 'What they want', needs: [['want', 'What they want', 'the concrete thing they are after, something the audience can see them win or lose']] },
  { id: 'past', label: 'What made them', needs: [['past', 'What made them this way', 'the one event in their past they still act on today']] },
  { id: 'flaw', label: 'What holds them back', needs: [['flaw', 'What holds them back', 'the fear, lie or habit of their own that keeps costing them']] },
  { id: 'tie', label: 'Who they are tied to', needs: [['tie', 'Who they are tied to', 'the person or group in this story who matters most to them, and what is unfinished between them']] },
  { id: 'way', label: 'How they get their way', needs: [['way', 'How they get their way', 'what they do better than others when it counts, and when that fails them; a power only if this world has them']] },
  { id: 'look', label: 'What you see first', needs: [['look', 'What you see first', 'how they look: age, build, hair, clothes, and the one detail that gives them away across a crowd']] },
];
export const WANTS = ASPECTS.flatMap((t) => t.needs.map(([id, label, ask]) => ({ id, label, ask, topic: t.id })));
export const MAX_ASKS = 8;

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
// The character on one page, as the AI proposes them. null: nothing to show.
export function cleanSheet(o) {
  const name = str(o?.name, 60).replace(/^["“]|["”]$/g, ''); if (!name) return null;
  const names = [...new Set(list(o.names).map((x) => str(x, 60)).filter((x) => x && x.toLowerCase() !== name.toLowerCase()))].slice(0, 3);
  const out = { name, names, role: pick('role', o.role) || 'Supporting', gender: pick('gender', o.gender), age: str(o.age, 12), affiliation: str(o.affiliation, 60), origin: str(o.origin, 60), rank: str(o.rank, 60) };
  for (const k of ['concept', 'want', 'past', 'flaw', 'way', 'look']) out[k] = str(o[k], 600);
  out.relations = list(o.relations).map((r) => ({ target: str(r?.target, 60), is: str(r?.is, 60) })).filter((r) => r.target && r.is).slice(0, 5);
  return out.concept ? out : null;
}
export const SHEET_PARTS = [['want', 'Wants'], ['flaw', 'Held back by'], ['way', 'Gets their way by'], ['past', 'Made by'], ['look', 'You see']];

// Everything settled, for the writer of the full profile. The author's words come first.
export const briefOf = (s) => [WANTS.filter((n) => s.settled?.[n.id]).map((n) => `${n.label}: ${s.settled[n.id]}`).join('\n'),
  s.sheet && [s.sheet.concept, ...SHEET_PARTS.map(([k, l]) => s.sheet[k] && `${l}: ${s.sheet[k]}`)].filter(Boolean).join('\n')].filter(Boolean).join('\n\n');

// 0..1. live: how far the writing and drawing are.
export function creatorProgress(s, live = 0) {
  if (!s) return 0;
  if (s.made) return 0.6 + 0.4 * live;
  return s.sheet ? 0.6 : 0.55 * (s.enough ? 1 : WANTS.filter((n) => s.settled?.[n.id]).length / WANTS.length);
}
