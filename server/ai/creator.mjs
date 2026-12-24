// The guided character creator: the AI asks a few questions about one person, shows them on a page, and once the
// author agrees the record is made and handed to the profile writer. One talk at a time per series, kept apart from it.
import { Assets, Entities, Series, Settings, tx, uid } from '../db.mjs';
import { fieldOf } from '../../shared/schema.js';
import { ASPECTS, GIFT_STATES, LOOKS, MAX_ASKS, SAID, WANTS, cleanSheet, fitSheet, openers, saidCues, standIn, uniformsAt, wholeSheet } from '../../shared/creator.js';
import { CHOICE_RULE, cleanTurn, openNeeds } from '../../shared/wizard.js';
import { CUE_RULE } from '../../shared/living.js';
import { castOrder } from '../../shared/casting.js';
import { bible } from '../../shared/story.js';
import { nameTaken, placeholder } from '../../shared/profile.js';
import { keepToList, ownTypes, relationChoices } from '../../shared/relations.js';
import { dressAs, rankChoices, uniformText } from '../../shared/uniforms.js';
import { allTraits, cleanTraits, proseFit, withTraits } from '../../shared/kin.js';
import { groupGifts, stagesOf, withGift } from '../../shared/gifts.js';
import { fitPatch } from '../../shared/fit.js';
import { cleanStats, findStat, statList, statText, statsFor } from '../../shared/stats.js';
import { mentionContext } from '../../shared/mentions.js';
import { createRoster } from './cast.mjs';
import { SCALE, setUpStats } from './stats.mjs';
import { ask, transcript } from './setup.mjs';

const key = (sid) => `creator:${sid}`;
const turn = (who, text, more = {}) => ({ id: uid(), who, text, ...more });
const fixed = (id, more) => turn('ai', SAID[id], { line: id, cues: { text: saidCues(id) }, ...more });
const bad = (text, status = 400) => Object.assign(new Error(text), { status });
const fresh = (sid) => ({ turns: [{ ...fixed('c-who', { kind: 'ask', topic: 'part', choices: openers(Entities.all(sid)) }), id: 'who' }], settled: {}, sheet: null, photo: '', made: '' });

export const getCreator = (sid) => { const s = Settings.get(key(sid)); return s && !(s.made && !Entities.get(s.made)) ? { ...s, sheet: wholeSheet(s.sheet) } : fresh(sid); };
function save(sid, fn) {
  if (!Series.get(sid)) throw bad('This series was deleted', 404);
  const s = getCreator(sid); fn(s); Settings.set(key(sid), s); return s;
}
export function restart(sid) { if (!Series.get(sid)) throw bad('This series was deleted', 404); const s = fresh(sid); Settings.set(key(sid), s); return s; }

const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));
const cut = (v, n = 140) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
// What each clan or nation passes on to everybody born into it.
const shared = (all) => { const l = all.filter((x) => ['faction', 'location'].includes(x.type)).map((x) => [x.name, cleanTraits(x.data.sharedTraits)]).filter(([, t]) => t.length).slice(0, 30);
  return l.length ? `TRAITS EVERYBODY OF A GROUP SHARES:\n${l.map(([n, t]) => `- ${n}: ${t.map((x) => `${x.part} ${[x.colors.map((c) => c.name || c.hex).join(' or '), x.detail].filter(Boolean).join(', ')}`).join('; ')}`).join('\n')}` : ''; };
// Abilities that run in a group and awaken in some of its members.
const special = (all, g) => { const l = all.filter((x) => ['faction', 'location'].includes(x.type)).flatMap((x) => groupGifts(x, g).map((p) => `- ${x.name}: ${p.name}. ${[cut(p.data.effect || p.data.summary, 200).replace(/\.$/, ''), p.data.gained && `Awakens: ${cut(p.data.gained)}`, stagesOf(p).length && `Stages: ${stagesOf(p).map((s) => s.name).join(', ')}`, p.data.limits && `Cost: ${cut(p.data.limits)}`].filter(Boolean).join('. ')}`)).slice(0, 20);
  return l.length ? `SPECIAL ABILITIES THAT RUN IN A GROUP:\n${l.join('\n')}` : ''; };
const GIFT_ASK = 'Being born into a group with a special ability does not mean having it. Most members never awaken it. Where the character belongs to such a group, "power" is only settled once the author has also said whether it has awakened in them, and if so how far and what set it off. When you ask about power, name the ability, and let one choice be that it has not awakened, one that it has and what that cost them.';
const TRAIT_RULE = 'Somebody who belongs to a group has every trait TRAITS EVERYBODY OF A GROUP SHARES lists for it, exactly. Only life itself outranks that: hair gone gray or white with age, an eye lost or blind, hair the author said is dyed, or somebody the author said was adopted or married in.';
const ARMS_RULE = 'Abilities, weapons, fighting style and strengths are the author\'s call, and their answer decides, "none" included. Offer what fits this world, the group, the age and the rank: powers only where this world has them, trained skills elsewhere. Every ability has a cost, a limit or a way it fails.';
// The story they walk into: who is there, which groups and places, and whether anybody has powers.
function setting(sid, texts) {
  const g = graphOf(sid), all = Object.values(g), s = Series.get(sid), of = (t) => all.filter((x) => x.type === t), named = (t, n) => of(t).slice(0, n).map((x) => x.name).join('; ') || 'none';
  const cast = castOrder(of('character')).slice(0, 40).map((c) => `- ${c.name} (${[c.data.role, c.data.gender, c.data.age].filter(Boolean).join(', ')}): ${cut(c.data.summary || c.data.concept)}`).join('\n');
  return [bible(s), s.data.story && `STORY:\n${cut(s.data.story, 2500)}`, `CAST SO FAR:\n${cast || 'nobody yet'}`, `GROUPS: ${named('faction', 40)}`, shared(all), special(all, g), `PLACES: ${named('location', 40)}`,
    `POWERS: ${of('world').map((w) => cut(w.data.powerSystem, 300)).filter(Boolean).join(' ') || 'no power system is written'}; ${named('power', 20)}`, mentionContext(texts, g, {})].filter(Boolean).join('\n\n');
}
const settledText = (s) => WANTS.filter((n) => s.settled[n.id]).map((n) => `- ${n.id}: ${s.settled[n.id]}`).join('\n');
const talk = (s) => transcript(s.turns, 24);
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
  const q = s.turns.findLast((t) => t.kind === 'ask'); if (q.uniforms) return clothes(sid, s, q, signal);
  const g = graphOf(sid), asked = s.turns.filter((t) => t.kind === 'ask').length, offers = offersNow(s, g).length > 0;
  // Where their group has a uniform, the app asks about clothes itself, last.
  const topics = offers ? ASPECTS.map((t) => ({ ...t, needs: t.needs.filter(([id]) => id !== 'wear') })) : ASPECTS, wants = WANTS.filter((n) => !offers || n.id !== 'wear'), open = openNeeds(s.settled, wants);
  if (!open.length) return save(sid, (x) => finish(x, g));
  const system = `You are the head writer of an anime and manga series, helping the author invent ONE new character. You are finding a person, not filling in a form.

THE SERIES THEY WALK INTO
${setting(sid, said(s))}

WHAT TO SETTLE
${wants.map((n) => `- ${n.id}: ${n.ask}`).join('\n')}

HOW TO ASK
1. First read the author's last answer. In "settled", write every point it makes clear, one or two concrete sentences each, keeping every fact the author gave, including points you did not ask about. Count only what the author said or accepted. A mood settles nothing: "she is brave" is no want.
2. Then ask ONE question about a point still open, normally the first in the list, or the one their answer has just made urgent. Put its id in "decides". Ask about how they look last, and never skip how they fight, what they can do and what they carry.
3. Build it on what they said, and on the people, groups and places of this series, by name, where that fits. If the character guards a gate, do not ask "What do they want?", ask "Who did they let through that night, and what were they promised for it?"
4. Two different answers have to give two different people. If they would not, ask something else.
5. This character must not repeat somebody in the cast: no second one with the same part, wound or skill.
6. How big they are is the author's choice. If they want somebody small, plain or in the background, keep them that way: settle what is left yourself in a few plain words, with no secret, no tragedy, no hidden talent, no ability and no weapon their job does not hand them, and stop asking.
7. ${ARMS_RULE} For power, every choice names the ability, what it does and what it costs. For way, every choice is a way of moving and fighting you could draw. For edge, every choice names a strength and a weakness${statList(g).length ? ` out of ${statList(g).map((p) => p.name).join(', ')}` : ''}, against somebody by name.
8. ${GIFT_ASK}
9. ${TRAIT_RULE} Your choices keep to that. Heights are always numbers, such as 172 cm.
Never ask for a name, and never two things at once. Never ask what was already answered. Under 30 words, plain, spoken language.

CHOICES: 3 or 4 answers of 4 to 18 words, each leading to a different person, at least one the author would not expect. For look, each is a whole face and head of hair with one telling detail. No jokes, no filler, no "something else".
${CHOICE_RULE}

If the author says to decide for them or has no idea, decide it yourself, boldly and specifically. Say what you chose in "reply", write it in "settled", and move on. Nothing comes from an existing work.
You have asked ${asked} of at most ${MAX_ASKS} questions and ${open.length} points are open. Aim to be done after about 9: let one answer settle two points where that comes naturally, but only what it really says. When all are settled, leave "question" empty. Write in the author's language.

In "reply" and "question" only: ${CUE_RULE}

Reply with JSON only. Shape: {"reply":"one short sentence on what their answer makes of this person, specific, no praise","group":"exact name from GROUPS they belong to as far as the author said, or empty","rank":"","age":"number, once known","settled":{"${open[0].id}":"only points that are new or changed"},"question":"","decides":"${open.map((n) => n.id).join('|')}","choices":["",""]}`;
  const user = `${settledText(s) ? `ALREADY SETTLED:\n${settledText(s)}\n\n` : ''}STILL OPEN: ${open.map((n) => n.id).join(', ')}\n\nTHE TALK:\n${talk(s)}`;
  const past = s.turns.filter((t) => t.kind === 'ask').map((t) => t.text);
  const t = await ask(sid, { system, user, signal, maxTokens: 2000, ok: (o) => { const c = cleanTurn(o, { settled: s.settled, asked: past, topics }); return c && { ...c, who: { group: known(g, 'faction', o.group), rank: cut(o.rank, 60), age: cut(o.age, 12) } }; } });
  if (signal?.aborted) throw new Error('Stopped');
  return save(sid, (x) => {
    x.settled = { ...t.settled, ...(x.photo ? { look: x.settled.look || PHOTO } : {}) };
    x.who = Object.fromEntries(['group', 'rank', 'age'].map((k) => [k, t.who[k] || x.who?.[k] || '']));
    if (t.enough || asked >= MAX_ASKS || !openNeeds(x.settled, WANTS.filter((n) => n.id !== 'wear' || !offersNow(x, g).length)).length) finish(x, g, t);
    else { const me = kinOf(x, g); x.turns.push(turn('ai', t.question, { kind: 'ask', topic: t.topic, decides: t.decides, reply: t.reply, choices: t.choices.map((c) => proseFit(c, me, g, true)), cues: t.cues })); }
  });
}

const known = (g, type, name) => { const n = cut(name, 60).toLowerCase(); return (n && Object.values(g).find((x) => x.type === type && x.name.toLowerCase().replace(/^the /, '') === n.replace(/^the /, ''))?.name) || ''; };
// What is known of them during the talk, as somebody of their clan.
const person = (s) => ({ name: '', affiliation: s.who?.group || '', rank: s.who?.rank || '', age: s.who?.age || '' });
const kinOf = (s, g) => { const ch = standIn(person(s), g); return { ...ch, data: withTraits(ch, g) }; };
const offersNow = (s, g) => (s.settled.wear || s.dress ? [] : uniformsAt(person(s), g));

// Nothing is left to ask, except whether they wear what their group wears.
function finish(x, g, t) {
  const us = offersNow(x, g).slice(0, 2);
  if (!us.length) { x.enough = true; if (t?.reply) x.turns.push(turn('ai', t.reply, { kind: 'note', cues: { text: t.cues.reply } })); return; }
  const n = us.map((u) => u.name.replace(/^the /i, '')), group = x.who.group || 'Their rank';
  x.turns.push(turn('ai', n.length > 1 ? `${group} has uniforms: the ${n[0]} and the ${n[1]}. Do they wear one?` : `${group} has a uniform, the ${n[0]}. Do they wear it?`, { kind: 'ask', topic: 'look', decides: 'wear', reply: t?.reply || '', cues: { reply: t?.cues.reply }, uniforms: us.map((u) => u.id),
    choices: [...n.map((v) => `They wear the ${v}`), n.length > 1 ? 'Their own version of one' : `Their own version of the ${n[0]}`, 'No uniform, their own clothes'] }));
}
// The answer to that. A version of their own, or clothes of their own, still have to be described.
async function clothes(sid, s, q, signal) {
  const g = graphOf(sid), us = q.uniforms.map((id) => g[id]).filter(Boolean), said1 = s.turns.at(-1).text, at = q.about ? -1 : q.choices.indexOf(said1), stay = (id, how) => save(sid, (x) => {
    const u = g[id]; x.dress = { uniform: u ? id : 'own', wear: how }; x.enough = true;
    x.settled.wear = u ? `The ${u.name.replace(/^the /i, '')}${how ? `, worn their own way: ${how}` : ''}` : how;
  });
  if (at >= 0 && at < us.length) return stay(us[at].id, '');
  if (q.about && said1.split('\n').every((l) => q.choices.includes(l))) return stay(q.about, said1.replace(/\n/g, '. '));
  const t = await ask(sid, { signal, maxTokens: 900, ok: (o) => {
    const wears = ['uniform', 'variant', 'own'].find((k) => k === o?.wears), u = us.find((x) => x.name.toLowerCase() === cut(o?.uniform).toLowerCase()) || g[q.about] || us[0], how = cut(o?.how, 400), ideas = (Array.isArray(o?.ideas) ? o.ideas : []).map((c) => cut(c, 160)).filter(Boolean).slice(0, 4);
    if (!wears) return null;
    return { wears, id: wears === 'own' || !u ? 'own' : u.id, how: wears === 'uniform' ? '' : how, ideas, name: wears, ...(wears !== 'uniform' && !how && ideas.length < 2 ? { why: 'Fill "how", or give 3 ideas.' } : {}) };
  }, system: `You are the head writer of an anime and manga series. The author is inventing one character, and you settle ONE thing: what they wear.
THE CHARACTER SO FAR
${settledText(s)}
UNIFORMS THEY COULD WEAR
${us.map((u) => `- ${uniformText(u, null, g)}`).join('\n') || 'none'}

Read the author's last answer. wears: "uniform" for the uniform as it is, "variant" for the uniform changed in some way, "own" for other clothes. A uniform is never forced on anybody.
how: for a variant only what is different about it, for own clothes the clothes, both in the author's words, one or two sentences you could draw. Leave it empty if the author has not said it yet. If the author leaves it to you, decide it, specifically.
ideas: when "how" is empty, 3 different answers for the author to choose from, 5 to 18 words each, each fitting who this person is, how they fight and what happened to them. ${CHOICE_RULE}
Write in the author's language. Reply with JSON only. Shape: {"wears":"uniform|variant|own","uniform":"exact name, or empty","how":"","ideas":["","",""]}`, user: `THE TALK:\n${talk(s)}` });
  if (signal?.aborted) throw new Error('Stopped');
  if (t.wears === 'uniform' || t.how || q.about) return stay(t.id, t.how);
  return save(sid, (x) => { x.turns.push(turn('ai', t.id === 'own' ? 'Then what do they wear?' : 'What is different about theirs?', { kind: 'ask', topic: 'look', decides: 'wear', reply: '', cues: {}, choices: t.ideas, uniforms: q.uniforms, about: t.id })); });
}

async function writeSheet(sid, change, signal) {
  let s = getCreator(sid);
  if (!s.enough) throw bad('Answer the questions first');
  if (s.sheet && !change) return s;
  if (change) s = save(sid, (x) => { if (x.turns.at(-1).who === 'me') x.turns.pop(); x.turns.push(turn('me', change)); });
  // Somebody is only measured once the series has stats to measure by.
  await setUpStats(sid, { signal }).catch((e) => { if (signal?.aborted || e.code === 'no_provider') throw e; });
  const g = graphOf(sid), all = Object.values(g), series = Series.get(sid), types = ownTypes(series), old = s.sheet, people = all.filter((x) => x.type === 'character'), ranks = [...new Set(rankChoices(g).map((r) => r.name))].slice(0, 60);
  const opts = (k) => fieldOf('character', k).opts.join('|'), left = openNeeds(s.settled, WANTS), stats = statList(g), runs = !!special(all, g), typeOpts = fieldOf('character', 'abilities').of.find((x) => x.k === 'type').opts.join('|');
  const rated = castOrder(people).map((c) => [c.name, statText({ ...c, data: { ...c.data, growth: [] } }, g)]).filter(([, t]) => t).slice(0, 12), names = (o) => Object.fromEntries(Object.entries(o.stats).map(([id, v]) => [g[id]?.name, v]).filter(([n]) => n));
  const system = `You are the head writer of an anime and manga series. From the talk with the author, put ONE new character on a page.

THE SERIES THEY WALK INTO
${setting(sid, said(s))}

Keep everything the author said. Decide what they left open, specifically, in the same spirit and at the same size: somebody small stays small, with no ability and no weapon their job does not hand them. ${ARMS_RULE}
${runs ? `- gifts: for each special ability that runs in their group, its name and state: "awake" only if the author said so or accepted it, "dormant" when it has not awakened, which is the normal case, "none" if they can never have it. For an awake one also the stage, by its exact name, and in "how" what set it off. Never repeat it in abilities. Stats are without it in use.\n` : ''}- ${TRAIT_RULE} If one of those reasons applies, name the trait and the reason in "exceptions".
- height: always a number of centimeters that fits age, gender and build, never a word.
${s.photo ? '- Looks: the author attached a photo you cannot see. In height, build, face, hair, eyes, skin, marks and look write only what the author said in words, and leave the rest empty.' : '- Looks: fill every one, specific enough that two artists would draw the same person. hair says length, cut, texture and color; eyes say shape and color; face says its shape and one feature. marks only if they have any.'}
- way: how they fight, so it could be drawn: stance, range, rhythm, a signature habit, and what goes wrong. abilities: exactly what the author settled, otherwise what their part and rank call for, possibly none. gear: what they carry into a scene, never clothes or keepsakes, possibly none.${stats.length ? `\n- stats: every stat listed, a whole number from 0 to 100 as they are at the START of the story. ${SCALE} Follow what the author said they are best and worst at, give them real weak points, and keep them right against the cast. STATS: ${stats.map((p) => `${p.name}${p.data.meaning ? ` (${p.data.meaning})` : ''}`).join('; ')}.${rated.length ? ` ALREADY RATED: ${rated.map(([n, t]) => `${n}: ${t}`).join(' / ')}` : ''}` : ''}
- name: fits the setting and their group, not used by anybody in the cast, never from an existing work. If the author gave a name, use exactly that. names: 2 others that would fit as well.
- affiliation and origin: the exact name of an existing group or place, or empty. A new group only if the author named one.
- relations: only to people in the cast, only ties the talk supports. "is" says what the new character is to them, copied exactly from this list: ${[...new Set(relationChoices('none', '', types).map((x) => x.word))].join('|')}. Sharing a group is no relation.
Reply with JSON only. Shape: {"name":"","names":["",""],"role":"${opts('role')}","gender":"${opts('gender')}","age":"number","affiliation":"","origin":"",${ranks.length ? `"rank":"one of ${ranks.join('|')}, or empty",` : ''}"concept":"2 sentences: who they are and why the story needs them","want":"1 sentence","flaw":"1 sentence","past":"1-2 sentences","height":"e.g. 172 cm","build":"1-4 words","face":"2-8 words","hair":"2-8 words","eyes":"1-5 words","skin":"1-3 words","marks":"0-8 words","look":"1 sentence: the one detail that gives them away across a crowd","wear":"${s.dress ? 'empty' : '1-2 sentences: their clothes, with colors'}","way":"1-2 sentences","abilities":[{"name":"1-4 words","type":"${typeOpts}","description":"1 sentence: what it does","visual":"1 sentence: what you see","limits":"2-6 words: cost or how it fails"}],"gear":[{"name":"1-4 words","kind":"${fieldOf('item', 'kind').opts.join('|')}","summary":"1 sentence: what it is to them and how they use it","appearance":"1 sentence"}],${stats.length ? `"stats":{${stats.map((p) => `"${p.name}":0`).join(',')}},` : ''}${runs ? '"gifts":[{"name":"","state":"awake|dormant|none","stage":"","how":"3-10 words"}],' : ''}"exceptions":[{"trait":"Hair","why":""}],"relations":[{"target":"name","is":""}]}`;
  const user = [`THE TALK:\n${talk(s)}`, settledText(s) && `SETTLED BY THE AUTHOR:\n${settledText(s)}`, left.length && `LEFT TO YOU:\n${left.map((n) => `- ${n.ask}`).join('\n')}`, old && `CURRENT PAGE:\n${JSON.stringify({ ...old, stats: names(old), palette: undefined, off: undefined, uniform: undefined })}`, change && `The author wants this changed, and everything else kept as it is: ${change}`].filter(Boolean).join('\n\n');
  const sheet = await ask(sid, { system, user, signal, maxTokens: 4500, ok: (o) => {
    const p = cleanSheet(o); if (!p) return null;
    p.affiliation = known(g, 'faction', p.affiliation) || p.affiliation;
    p.names = p.names.filter((n) => !nameTaken(n, people));
    p.relations = p.relations.flatMap((r) => { const who = people.find((x) => x.name.toLowerCase() === r.target.toLowerCase()), [fit] = who ? keepToList([{ target: who.name, is: r.is }], [], p.gender, types) : []; return fit ? [{ target: who.name, is: fit.is }] : []; });
    p.origin = known(g, 'location', p.origin);
    p.stats = { ...old?.stats, ...cleanStats(Object.fromEntries(Object.entries(o.stats || {}).map(([n, v]) => [findStat(g, n)?.id, v]).filter(([id]) => id))) };
    const mine = new Set(statsFor(standIn(p, g), g).map((x) => x.id)); for (const id of Object.keys(p.stats)) if (!mine.has(id)) delete p.stats[id];
    if (old && !Array.isArray(o.gifts)) p.gifts = old.gifts;
    p.off = [...new Set([...(old?.off || []), ...excused(o.exceptions, p, g, [...said(s), ...Object.values(s.settled)].join(' '))])];
    if (old) { p.uniform = old.uniform; if (old.uniform && !p.wear) p.wear = old.wear; } else if (s.dress) { p.uniform = s.dress.uniform; p.wear = s.dress.wear; }
    if (placeholder(p.name) || nameTaken(p.name, people)) return { ...p, why: `The name ${p.name} can't be used, somebody already has it. Choose another.` };
    return p;
  } });
  if (signal?.aborted) throw new Error('Stopped');
  const { why, ...page } = sheet;
  return save(sid, (x) => { x.sheet = fitSheet(page, graphOf(sid)); x.turns.push(old ? turn('ai', 'Changed. Look again.', { kind: 'sheet' }) : fixed('c-sheet', { kind: 'sheet' })); });
}

// Exceptions the AI claims count only where the author gave a reason for them.
const PART = { Hair: /\b(dyed?|dyes|hair|bald|shaved)\b/i, Eyes: /\b(eyes?|blind)\b/i, Skin: /\b(skin|scales?|burn(ed|t|s)?)\b/i };
function excused(list, p, g, told) {
  const out = /\b(adopted|married in(to)?|taken in|foundling|not born|half[\s-]blood(ed)?|outsider)\b/i.test(told);
  return (Array.isArray(list) ? list : []).filter((x) => cut(x?.why).length > 3).flatMap((x) => allTraits(standIn(p, g), g).filter((t) => t.id && t.part.toLowerCase() === cut(x.trait, 30).toLowerCase() && (out || (PART[t.part] || new RegExp(`\\b${t.part}`, 'i')).test(told))).map((t) => t.id));
}

// Small corrections on the page itself, and the photo that shows how they look.
export function editSheet(sid, { name, role, gender, age, drop, photo, set, stats, uniform, wear, off, gift } = {}) {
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
    for (const k of [...LOOKS, 'way', 'look']) if (typeof set?.[k] === 'string') p[k] = cut(set[k], 600);
    const g = graphOf(sid);
    if (stats) p.stats = { ...p.stats, ...cleanStats(Object.fromEntries(Object.entries(stats).filter(([id]) => g[id]?.type === 'param'))) };
    if (uniform !== undefined && uniform !== p.uniform) { p.uniform = uniform === 'own' || uniformsAt(p, g).some((u) => u.id === uniform) ? uniform : ''; if (wear === undefined) p.wear = ''; }
    if (typeof wear === 'string') p.wear = cut(wear, 400);
    if (off && allTraits(standIn(p, g), g).some((t) => t.id === off)) p.off = [...new Set([...p.off, off])];
    if (gift?.power) p.gifts = (p.gifts || []).map((x) => (x.power !== gift.power ? x : { ...x, ...(GIFT_STATES.includes(gift.state) ? { state: gift.state } : {}), ...(typeof gift.stage === 'string' ? { stage: gift.stage } : {}), ...(typeof gift.how === 'string' ? { how: cut(gift.how, 160) } : {}) }));
    const [kind, what] = /^(ability|gear):(.+)$/.exec(drop || '')?.slice(1) || [];
    for (const [k, v] of [['role', role], ['gender', gender]]) if (fieldOf('character', k).opts.includes(v)) p[k] = v;
    if (drop === 'affiliation') { p.affiliation = ''; p.rank = ''; } else if (drop === 'origin') p.origin = ''; else if (kind) { const k = kind === 'gear' ? 'gear' : 'abilities'; p[k] = p[k].filter((x) => x.name !== what); } else if (drop) p.relations = p.relations.filter((r) => r.target !== drop);
    s.sheet = fitSheet(p, g);
  });
}

// The record, with only what was agreed. Everything else is written into its blanks by the profile task.
export function makeCharacter(sid) {
  const s = getCreator(sid); if (s.made) return s;
  const p = s.sheet; if (!p) throw bad('There is nobody on the page yet');
  const taken = nameTaken(p.name, Entities.byType(sid, 'character')); if (taken) throw bad(`${taken.name} already exists. Choose another name.`);
  return tx(() => {
    const [id] = createRoster(sid, { affiliation: p.affiliation, origin: p.origin, cast: [{ ...p, concept: p.look || p.concept }] });
    const g = graphOf(sid), e = g[id], off = new Set(p.off), now = { ...p, ...fitSheet(p, g) };
    const gear = p.gear.map((x) => Entities.findByName(sid, 'item', x.name) || Entities.create(sid, 'item', x.name, { ...fitPatch('item', { summary: x.summary, appearance: x.appearance }), kind: x.kind, owner: id }, 'ai').id);
    const add = fitPatch('character', { ...Object.fromEntries(LOOKS.map((k) => [k, now[k]])), fighting: now.way, abilities: now.abilities.map((a, i) => ({ id: `${id.slice(0, 8)}a${i}`, ...a })) }, e.data);
    let data = { ...e.data, ...Object.fromEntries(Object.entries(add).filter(([, v]) => v?.length)), summary: now.concept, stats: now.stats, ...(gear.length ? { gear } : {}), ...(now.palette.length ? { palette: now.palette } : {}), ...(off.size ? { traitsOff: [...off] } : {}), ...(s.photo && Assets.get(s.photo) ? { likeness: [{ asset: s.photo }] } : {}) };
    for (const x of now.gifts) if (g[x.power] && x.state !== 'dormant') data = withGift({ data }, g[x.power], x.state, { stage: x.stage, detail: x.how });
    // Clothes are only settled here when the author did; otherwise the question waits on their page.
    if (now.uniform) data = { ...dressAs({ ...e, data }, now.uniform === 'own' ? [] : [now.uniform], g), ...(now.uniform !== 'own' && now.wear ? { wearStyle: now.wear } : {}) };
    Entities.update(id, { data }, { source: 'ai' });
    const me = { ...e, data };
    return save(sid, (x) => { x.made = id; x.sheet = now; for (const k of Object.keys(x.settled)) if (k !== 'wear') x.settled[k] = proseFit(x.settled[k], me, g); });
  });
}
