// The guided character creator: the AI asks a few questions about one person, shows them on a page, and once the
// author agrees the record is made and handed to the profile writer. One talk at a time per series, kept apart from it.
import { Assets, Entities, Series, Settings, tx, uid } from '../db.mjs';
import { fieldOf } from '../../shared/schema.js';
import { ASPECTS, MAX_ASKS, SAID, WANTS, cleanSheet, openers, saidCues } from '../../shared/creator.js';
import { cleanTurn, openNeeds } from '../../shared/wizard.js';
import { CUE_RULE } from '../../shared/living.js';
import { POWER_RULE } from '../../shared/showrunner.js';
import { castOrder } from '../../shared/casting.js';
import { bible } from '../../shared/story.js';
import { nameTaken, placeholder } from '../../shared/profile.js';
import { keepToList, ownTypes, relationChoices } from '../../shared/relations.js';
import { rankChoices } from '../../shared/uniforms.js';
import { mentionContext } from '../../shared/mentions.js';
import { createRoster } from './cast.mjs';
import { ask } from './setup.mjs';

const key = (sid) => `creator:${sid}`;
const turn = (who, text, more = {}) => ({ id: uid(), who, text, ...more });
const fixed = (id, more) => turn('ai', SAID[id], { line: id, cues: { text: saidCues(id) }, ...more });
const bad = (text, status = 400) => Object.assign(new Error(text), { status });
const fresh = (sid) => ({ turns: [{ ...fixed('c-who', { kind: 'ask', topic: 'part', choices: openers(Entities.all(sid)) }), id: 'who' }], settled: {}, sheet: null, photo: '', made: '' });

export const getCreator = (sid) => { const s = Settings.get(key(sid)); return s && !(s.made && !Entities.get(s.made)) ? s : fresh(sid); };
function save(sid, fn) {
  if (!Series.get(sid)) throw bad('This series was deleted', 404);
  const s = getCreator(sid); fn(s); Settings.set(key(sid), s); return s;
}
export function restart(sid) { if (!Series.get(sid)) throw bad('This series was deleted', 404); const s = fresh(sid); Settings.set(key(sid), s); return s; }

const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));
const cut = (v, n = 140) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
// The story they walk into: who is there, which groups and places, and whether anybody has powers.
function setting(sid, texts) {
  const g = graphOf(sid), all = Object.values(g), s = Series.get(sid), of = (t) => all.filter((x) => x.type === t), named = (t, n) => of(t).slice(0, n).map((x) => x.name).join('; ') || 'none';
  const cast = castOrder(of('character')).slice(0, 40).map((c) => `- ${c.name} (${[c.data.role, c.data.gender, c.data.age].filter(Boolean).join(', ')}): ${cut(c.data.summary || c.data.concept)}`).join('\n');
  return [bible(s), s.data.story && `STORY:\n${cut(s.data.story, 2500)}`, `CAST SO FAR:\n${cast || 'nobody yet'}`, `GROUPS: ${named('faction', 40)}`, `PLACES: ${named('location', 40)}`,
    `POWERS: ${of('world').map((w) => cut(w.data.powerSystem, 300)).filter(Boolean).join(' ') || 'no power system is written'}; ${named('power', 20)}`, mentionContext(texts, g, {})].filter(Boolean).join('\n\n');
}
const settledText = (s) => WANTS.filter((n) => s.settled[n.id]).map((n) => `- ${n.id}: ${s.settled[n.id]}`).join('\n');
const talk = (s) => s.turns.filter((t) => t.text).slice(-24).map((t) => `${t.who === 'ai' ? 'You' : 'Author'}: ${t.text}`).join('\n');
const said = (s) => s.turns.filter((t) => t.who === 'me').map((t) => t.text);
const PHOTO = 'Exactly as in the photo the author attached.';

// act: 'say' (text), 'decide' (the AI answers for the author), 'enough' (stop asking), 'retry' (the last answer again),
// 'sheet' (put them on a page; text: what the author wants changed on it).
export async function meet(sid, { act = 'say', text = '', signal } = {}) {
  text = String(text || '').trim().slice(0, 4000);
  let s = getCreator(sid);
  if (s.made) return s;
  if (act === 'retry' && s.enough) { act = 'sheet'; text = s.sheet && s.turns.at(-1).who === 'me' ? s.turns.at(-1).text : ''; }
  if (act === 'sheet') return writeSheet(sid, text, signal);
  if (s.enough) return s;
  if (act === 'say' && !text) { if (!s.photo) throw bad('Write an answer first'); text = 'They look like the photo.'; }
  if (act !== 'retry' || s.turns.at(-1).who === 'ai') {
    // An answer sent again after a failure takes the place of the one that got no reply.
    const mine = act === 'decide' ? 'You decide.' : act === 'enough' ? "That's enough. Show me." : text;
    if (mine) s = save(sid, (x) => { if (x.turns.at(-1).who === 'me') x.turns.pop(); x.turns.push(turn('me', mine)); });
  }
  if (act === 'enough') return save(sid, (x) => { x.enough = true; });
  const asked = s.turns.filter((t) => t.kind === 'ask').length, open = openNeeds(s.settled, WANTS);
  if (!open.length) return save(sid, (x) => { x.enough = true; });
  const system = `You are the head writer of an anime and manga series, helping the author invent ONE new character. You are finding a person, not filling in a form.

THE SERIES THEY WALK INTO
${setting(sid, said(s))}

WHAT TO SETTLE
${WANTS.map((n) => `- ${n.id}: ${n.ask}`).join('\n')}

HOW TO ASK
1. First read the author's last answer. In "settled", write every point it makes clear, one or two concrete sentences each, keeping every fact the author gave, including points you did not ask about. Count only what the author said or accepted. A mood settles nothing: "she is brave" is no want.
2. Then ask ONE question about a point still open, normally the first in the list, or the one their answer has just made urgent. Put its id in "decides". Ask about look last.
3. Build it on what they said, and on the people, groups and places of this series, by name, where that fits. If the character guards a gate, do not ask "What do they want?", ask "Who did they let through that night, and what were they promised for it?"
4. Two different answers have to give two different people. If they would not, ask something else.
5. This character must not repeat somebody in the cast: no second one with the same part, wound or skill.
6. How big they are is the author's choice. If they want somebody small, plain or in the background, keep them that way: settle what is left yourself in a few plain words, with no secret, no tragedy and no hidden talent, and stop asking.
7. ${POWER_RULE}
Never ask for a name, and never two things at once. Never ask what was already answered. Under 30 words, plain, spoken language.

CHOICES: 3 or 4 answers of 4 to 18 words, each leading to a different person, at least one the author would not expect. For look, each is a whole look with one telling detail. No jokes, no filler, no "something else".

If the author says to decide for them or has no idea, decide it yourself, boldly and specifically. Say what you chose in "reply", write it in "settled", and move on. Nothing comes from an existing work.
You have asked ${asked} of at most ${MAX_ASKS} questions and ${open.length} points are open. Aim to be done after about 5: let one answer settle two points where that comes naturally. When all are settled, leave "question" empty. Write in the author's language.

In "reply" and "question" only: ${CUE_RULE}

Reply with JSON only. Shape: {"reply":"one short sentence on what their answer makes of this person, specific, no praise","settled":{"${open[0].id}":"only points that are new or changed"},"question":"","decides":"${open.map((n) => n.id).join('|')}","choices":["",""]}`;
  const user = `${settledText(s) ? `ALREADY SETTLED:\n${settledText(s)}\n\n` : ''}STILL OPEN: ${open.map((n) => n.id).join(', ')}\n\nTHE TALK:\n${talk(s)}`;
  const past = s.turns.filter((t) => t.kind === 'ask').map((t) => t.text);
  const t = await ask(sid, { system, user, signal, maxTokens: 2000, ok: (o) => cleanTurn(o, { settled: s.settled, asked: past, topics: ASPECTS }) });
  if (signal?.aborted) throw new Error('Stopped');
  return save(sid, (x) => {
    x.settled = { ...t.settled, ...(x.photo ? { look: x.settled.look || PHOTO } : {}) };
    if (t.enough || asked >= MAX_ASKS || !openNeeds(x.settled, WANTS).length) { x.enough = true; if (t.reply) x.turns.push(turn('ai', t.reply, { kind: 'note', cues: { text: t.cues.reply } })); }
    else x.turns.push(turn('ai', t.question, { kind: 'ask', topic: t.topic, decides: t.decides, reply: t.reply, choices: t.choices, cues: t.cues }));
  });
}

async function writeSheet(sid, change, signal) {
  let s = getCreator(sid);
  if (!s.enough) throw bad('Answer the questions first');
  if (s.sheet && !change) return s;
  if (change) s = save(sid, (x) => { if (x.turns.at(-1).who === 'me') x.turns.pop(); x.turns.push(turn('me', change)); });
  const g = graphOf(sid), all = Object.values(g), series = Series.get(sid), types = ownTypes(series), old = s.sheet, people = all.filter((x) => x.type === 'character'), ranks = [...new Set(rankChoices(g).map((r) => r.name))].slice(0, 60);
  const opts = (k) => fieldOf('character', k).opts.join('|'), left = openNeeds(s.settled, WANTS);
  const system = `You are the head writer of an anime and manga series. From the talk with the author, put ONE new character on a page.

THE SERIES THEY WALK INTO
${setting(sid, said(s))}

Keep everything the author said. Decide what they left open, specifically, in the same spirit and at the same size: somebody small stays small. ${POWER_RULE}
- name: fits the setting and their group, not used by anybody in the cast, never from an existing work. If the author gave a name, use exactly that. names: 2 others that would fit as well.
- affiliation and origin: the exact name of an existing group or place, or empty. A new group only if the author named one.
- relations: only to people in the cast, only ties the talk supports. "is" says what the new character is to them, copied exactly from this list: ${[...new Set(relationChoices('none', '', types).map((x) => x.word))].join('|')}. Sharing a group is no relation.${s.photo ? '\n- look: the author attached a photo you cannot see. Write only what the author said about their look in words, or leave it empty.' : ''}
Reply with JSON only. Shape: {"name":"","names":["",""],"role":"${opts('role')}","gender":"${opts('gender')}","age":"number","affiliation":"","origin":"",${ranks.length ? `"rank":"one of ${ranks.join('|')}, or empty",` : ''}"concept":"2 sentences: who they are and why the story needs them","want":"1 sentence","flaw":"1 sentence","way":"1 sentence: what they do better than others, and when it fails","past":"1-2 sentences","look":"1-2 sentences: build, hair, face, one outfit, the telling detail","relations":[{"target":"name","is":""}]}`;
  const user = [`THE TALK:\n${talk(s)}`, settledText(s) && `SETTLED BY THE AUTHOR:\n${settledText(s)}`, left.length && `LEFT TO YOU:\n${left.map((n) => `- ${n.ask}`).join('\n')}`, old && `CURRENT PAGE:\n${JSON.stringify(old)}`, change && `The author wants this changed, and everything else kept as it is: ${change}`].filter(Boolean).join('\n\n');
  const sheet = await ask(sid, { system, user, signal, maxTokens: 2500, ok: (o) => {
    const p = cleanSheet(o); if (!p) return null;
    p.names = p.names.filter((n) => !nameTaken(n, people));
    p.relations = p.relations.flatMap((r) => { const who = people.find((x) => x.name.toLowerCase() === r.target.toLowerCase()), [fit] = who ? keepToList([{ target: who.name, is: r.is }], [], p.gender, types) : []; return fit ? [{ target: who.name, is: fit.is }] : []; });
    p.origin = all.find((x) => x.type === 'location' && x.name.toLowerCase() === p.origin.toLowerCase())?.name || '';
    if (placeholder(p.name) || nameTaken(p.name, people)) return { ...p, why: `The name ${p.name} can't be used, somebody already has it. Choose another.` };
    return p;
  } });
  if (signal?.aborted) throw new Error('Stopped');
  const { why, ...page } = sheet;
  return save(sid, (x) => { x.sheet = page; x.turns.push(old ? turn('ai', 'Changed. Look again.', { kind: 'sheet' }) : fixed('c-sheet', { kind: 'sheet' })); });
}

// Small corrections on the page itself, and the photo that shows how they look.
export function editSheet(sid, { name, role, gender, age, drop, photo } = {}) {
  return save(sid, (s) => {
    if (s.made) throw bad('This character is already made');
    if (photo !== undefined) {
      const a = photo && Assets.get(photo);
      if (photo && (!a || a.series_id !== sid || !/^image\//.test(a.mime))) throw bad('Choose a picture');
      s.photo = photo || '';
      if (s.photo) s.settled.look ||= PHOTO; else if (s.settled.look === PHOTO) delete s.settled.look;
      return;
    }
    const p = s.sheet; if (!p) throw bad('There is nobody on the page yet');
    if (typeof name === 'string' && name.trim() && name.trim() !== p.name) { const n = name.trim().slice(0, 60); p.names = [p.name, ...p.names].filter((x) => x !== n).slice(0, 3); p.name = n; }
    if (typeof age === 'string') p.age = age.trim().slice(0, 12);
    for (const [k, v] of [['role', role], ['gender', gender]]) if (fieldOf('character', k).opts.includes(v)) p[k] = v;
    if (drop === 'affiliation') { p.affiliation = ''; p.rank = ''; } else if (drop === 'origin') p.origin = ''; else if (drop) p.relations = p.relations.filter((r) => r.target !== drop);
  });
}

// The record, with only what was agreed. Everything else is written into its blanks by the profile task.
export function makeCharacter(sid) {
  const s = getCreator(sid); if (s.made) return s;
  const p = s.sheet; if (!p) throw bad('There is nobody on the page yet');
  const taken = nameTaken(p.name, Entities.byType(sid, 'character')); if (taken) throw bad(`${taken.name} already exists. Choose another name.`);
  return tx(() => {
    const [id] = createRoster(sid, { affiliation: p.affiliation, origin: p.origin, cast: [{ ...p, concept: p.look || p.concept }] });
    const e = Entities.get(id);
    Entities.update(id, { data: { ...e.data, summary: p.concept, ...(s.photo && Assets.get(s.photo) ? { likeness: [{ asset: s.photo }] } : {}) } }, { source: 'ai' });
    return save(sid, (x) => { x.made = id; });
  });
}
