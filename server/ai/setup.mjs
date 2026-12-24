// The new series interview: the AI asks one question at a time until it knows enough, then plans what the first
// episode or chapter needs. Kept under its own key, so saving the series elsewhere never touches the conversation.
import { Assets, Series, Settings, uid } from '../db.mjs';
import { eyes } from './takes.mjs';
import { chat, route, safeJSON } from './providers.mjs';
import { imageRate } from './costs.mjs';
import { fieldOf } from '../../shared/schema.js';
import { PRESETS, STYLE_KEYS, addTake, presetFields, styleSig } from '../../shared/style.js';
import { CUE_RULE } from '../../shared/living.js';
import { WORLD_KINDS } from '../../shared/worldplan.js';
import { POWER_RULE, PRODUCER_RULE, FACE_ROLES } from '../../shared/showrunner.js';
import { POWERED, planFault, LINES, MAX_ASKED, NEEDS, PICKS, ROLES, TOPICS, UNNAMED, AUDIENCES, cleanPlan, cleanTurn, lengthOf, openNeeds, offered, choicesOf, CHOICE_RULE } from '../../shared/wizard.js';

const key = (sid) => `setup:${sid}`;
const fresh = () => ({ turns: [turn('ai', LINES.premise, { kind: 'ask', topic: 'premise', line: 'premise' })], brief: {}, known: {}, settled: {}, picks: {}, decisions: [] });
const turn = (who, text, more = {}) => ({ id: uid(), who, text, ...more });
const say = (s, ...t) => { s.turns.push(turn(...t)); };
const opts = (type, k) => fieldOf(type, k).opts.join('|');

export const getSetup = (sid) => Settings.get(key(sid)) || fresh();
export function saveSetup(sid, fn) {
  if (!Series.get(sid)) throw Object.assign(new Error('This series was deleted'), { status: 404 });
  const s = getSetup(sid); fn(s); Settings.set(key(sid), s); return s;
}
const last = (s) => s.turns.at(-1);

// ok: checks a reply. One with a fault (why) is asked for once more, told what was wrong, and shown as it is only if that does no better.
export async function ask(sid, { system, user, ok, signal, maxTokens }) {
  let spare, why = '';
  for (let i = 0; i < 2 && !signal?.aborted; i++) {
    const r = await chat({ task: 'interview', system, messages: [{ role: 'user', content: why ? `${user}\n\nYour last reply was not used. ${why}` : user }], json: true, signal, maxTokens });
    const out = ok(safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')));
    if (out && !out.why) return out;
    if (out?.question || out?.cast || out?.name) spare = out;
    why = out?.why || '';
  }
  if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
  if (spare) return spare;
  throw Object.assign(new Error('The AI sent nothing usable. Try again, or pick another model in Settings.'), { status: 502 });
}
const settledText = (s) => NEEDS.filter((n) => s.settled?.[n.id]).map((n) => `- ${n.id}: ${s.settled[n.id]}`).join('\n');
const briefText = (s) => TOPICS.filter((t) => s.brief[t.id]).map((t) => `${t.label}: ${s.brief[t.id]}`).join('\n');
// Only the newest part of the talk is sent again; the brief carries the rest.
export const transcript = (turns, n) => turns.filter((t) => t.text).slice(-n).map((t, i, all) => (t.who === 'ai' ? `You: ${t.text}${offered(t.choices, all[i + 1]?.text)}` : `Author: ${t.text}`)).join('\n');
const talk = (s, n = 6) => transcript(s.turns, n);
export const decisionsText = (s) => (s.decisions?.length ? `Decided by the author: ${s.decisions.map((d) => `${d.q}${offered(d.choices, d.a)} ${d.a}`).join(' / ')}` : '');

// After the interview come two choices the app asks for itself, then the plan.
function nextPick(s) {
  const p = PICKS.find((x) => !s.picks[x.id]);
  if (p) say(s, 'ai', LINES[p.id], { kind: p.id, line: p.id });
  return p;
}

// act: 'say' (text), 'decide' (the AI answers for the author), 'enough' (stop asking), 'retry' (the last answer again).
// shown: choices the page offered on its own, for a question that came without any.
export async function interview(sid, { act = 'say', text = '', shown, signal } = {}) {
  text = String(text || '').trim().slice(0, 4000);
  let s = getSetup(sid);
  if (s.enough) return s;
  if (act === 'say' && !text) throw Object.assign(new Error('Write an answer first'), { status: 400 });
  if (act !== 'retry' || last(s).who === 'ai') {
    // An answer sent again after a failure takes the place of the one that got no reply.
    const mine = act === 'decide' ? 'You decide.' : act === 'enough' ? "That's enough. Build it." : text;
    if (mine) s = saveSetup(sid, (x) => { if (last(x).who === 'me') x.turns.pop(); if (!last(x).choices?.length && shown) last(x).choices = choicesOf(shown); say(x, 'me', mine); });
  }
  if (act === 'enough') return saveSetup(sid, (x) => { x.enough = true; nextPick(x); });
  const asked = s.turns.filter((t) => t.kind === 'ask').length;
  const open = openNeeds(s.settled);
  const system = `You are the head writer of an anime and manga studio, in the first meeting with an author. You are finding the story, not collecting trivia: every question settles something the first episode cannot be written without.

THE DECISIONS TO SETTLE
${NEEDS.map((n) => `- ${n.id}: ${n.ask}`).join('\n')}

HOW TO ASK
1. First read the author's last answer. In "settled", write every decision it makes, one concrete sentence each, including ones you did not ask about. Count only what the author said or accepted. A mood or a vague idea settles nothing: "she is brave" is no goal, "the kingdoms are at war" is no reason.
2. Then ask ONE question about a decision still open, normally the first in the list, or the one their answer has just made urgent. Put its id in "decides".
3. Build it on what they said: name their people, places and events, and follow the consequence. If the hero sells memories, do not ask "What is the cost of magic?", ask "When Iri sells a memory, who notices first that something is missing from her?"
4. Test it before you send it: would two different answers give two different first episodes? If not, ask something else.
5. Push on weak spots. If an answer is thin, contradicts an earlier one, or makes things easy for the hero, the next question goes there.
6. Never assume powers. When the premise is plainly about ordinary life, settle "power" yourself as none, without asking, and let "cost" be about what force, money or a secret costs people.
Never ask about names, colors, looks, clothes, food, weather, moods, themes, genre, music or "what should people feel". Never ask what the author already answered. Never ask two things at once. Never ask in the abstract ("What is the conflict?"). Under 30 words, plain, spoken language.

CHOICES: 3 or 4 answers of 4 to 18 words. Each is a real story decision with a consequence in it, leads somewhere different, and fits everything settled so far. At least one is a harder road than the author would expect. No jokes, no filler, no "something else".
${CHOICE_RULE}

If the author says to decide for them or has no idea, decide it yourself: the choice that costs the hero most. Say what you chose in "reply", write it in "settled", and move on. Names you make up are original, never from an existing work.

"brief": for each topic touched, all facts so far in under 90 words, rewritten, losing nothing the author said and adding nothing except what they asked you to decide.
You have asked ${asked} of at most ${MAX_ASKED} questions and ${open.length} decisions are open. Aim to be done after about 10: choose questions whose answer settles two decisions at once where that comes naturally. When all are settled, leave "question" empty. Write in the author's language.

In "reply" and "question" only: ${CUE_RULE}

Reply with JSON only. Shape: {"reply":"one short sentence on what their answer means for the story, specific, no praise","settled":{"${open[0]?.id || 'hook'}":"only decisions that are new or changed"},"question":"","decides":"${open.map((n) => n.id).join('|')}","choices":["",""],"brief":{${TOPICS.map((t) => `"${t.id}":""`).join(',')}}}
In "brief", give only the topics that changed.`;
  const user = `${briefText(s) ? `BRIEF SO FAR:\n${briefText(s)}\n\n` : ''}${settledText(s) ? `ALREADY SETTLED:\n${settledText(s)}\n\n` : ''}STILL OPEN: ${open.map((n) => n.id).join(', ')}\n\nTHE TALK:\n${talk(s)}`;
  const past = s.turns.filter((t) => t.kind === 'ask').map((t) => t.text);
  const t = await ask(sid, { system, user, signal, maxTokens: 2500, ok: (o) => cleanTurn(o, { known: s.known, settled: s.settled, asked: past }) });
  if (signal?.aborted) throw new Error('Stopped');
  return saveSetup(sid, (x) => {
    Object.assign(x.brief, t.brief); x.known = t.known; x.settled = t.settled;
    if (t.enough || asked >= MAX_ASKED) { x.enough = true; if (t.reply) say(x, 'ai', t.reply, { kind: 'note', cues: { text: t.cues.reply } }); nextPick(x); }
    else say(x, 'ai', t.question, { kind: 'ask', topic: t.topic, decides: t.decides, reply: t.reply, choices: t.choices, cues: t.cues });
  });
}

// ---------- The look ----------
// Words for a style, read from sample pictures, from the author's own description, or from both. null: nobody could.
async function readStyle(own, files, signal) {
  const rt = files.length ? await eyes('image', 'interview').catch(() => null) : undefined;
  if (files.length && !rt && !own) return null;
  const see = rt ? files : [];
  const system = `You are the art director of an anime and manga studio. Turn what the author ${see.length ? 'shows' : 'describes'} into a style guide an image model can follow for every picture of the series.
Describe only HOW things are drawn, never what: no people, places, objects or story from the pictures, and no artist, studio or title names. Be concrete about line weight and texture, shapes and proportions, how eyes and faces are drawn, shading, light, level of detail and finish.${see.length > 1 ? ' With several pictures, describe what they have in common.' : ''}${own ? ' What the author says in words wins over the pictures.' : ''}
Reply with JSON only. Shape: {"name":"2-3 words for this look","artStyle":"2-4 sentences: lines, shapes, proportions, faces, backgrounds","coloring":"the palette in under 15 words","mangaStyle":"1 sentence: inking, shading and texture of its manga pages; say black and white only if the samples or the author are","animeStyle":"1 sentence: shading, light and finish in color"}`;
  try {
    const r = await chat({ task: 'interview', ...(rt ? { provider: rt.provider, model: rt.model } : {}), system, json: true, signal, maxTokens: 900,
      messages: [{ role: 'user', content: own ? `The author says: ${own}` : 'These pictures show the look the author wants.', ...(see.length ? { images: see.map((f) => `data:${f.mime};base64,${f.b64}`) } : {}) }] });
    const o = safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')), out = {};
    for (const k of [...STYLE_KEYS, 'name']) if (typeof o?.[k] === 'string') out[k] = o[k].trim().slice(0, 700);
    return out.artStyle ? out : null;
  } catch (err) { if (signal?.aborted) throw err; return null; } // the author's words and pictures are used as they are
}
const READS = /^image\/(png|jpeg|webp)$/;

// One of the app's own questions, answered: the art style (a preset, words, sample pictures) or the medium.
export async function choose(sid, { pick, value, label = '', assets = [], signal } = {}) {
  if (!PICKS.some((p) => p.id === pick)) throw Object.assign(new Error('Unknown choice'), { status: 400 });
  if (pick === 'medium' && !['chapter', 'episode'].includes(value)) throw Object.assign(new Error('Choose manga or anime'), { status: 400 });
  const style = pick === 'look' && PRESETS.find((p) => p.id === value), own = String(value || '').trim().slice(0, 1500);
  let name = style?.name || String(label).slice(0, 60) || own, pics = [];
  if (pick === 'look') {
    pics = (Array.isArray(assets) ? assets : []).slice(0, 4).map((id) => Assets.get(id)).filter((a) => a && a.series_id === sid && READS.test(a.mime)).map((a) => ({ id: a.id, mime: a.mime, b64: Assets.b64(a.id) })).filter((a) => a.b64);
    if (!own && !pics.length) throw Object.assign(new Error('Choose a style'), { status: 400 });
    const read = style ? null : await readStyle(own, pics, signal);
    if (read?.name && !own) name = read.name;
    const cur = Series.get(sid); if (!cur) throw new Error('This series was deleted');
    const words = style ? presetFields(style) : read ? Object.fromEntries(STYLE_KEYS.map((k) => [k, read[k] || ''])) : { artStyle: own || 'Drawn exactly like the attached art style sample.', coloring: '', mangaStyle: '', animeStyle: '' };
    const data = { ...cur.data, ...words, styleArt: {} };
    // The author's own pictures are the sample every later picture is matched to, in color and in ink.
    for (const slot of ['anime', 'manga']) for (const f of [...pics].reverse()) data.styleArt = addTake(data.styleArt, slot, { asset: f.id, of: styleSig(data, slot), own: true });
    Series.update(sid, { data });
  }
  return saveSetup(sid, (s) => {
    s.picks[pick] = own || name || 'sample';
    if (last(s).kind === pick) { say(s, 'me', name || 'Like this', pics.length ? { pics: pics.map((f) => f.id) } : {}); if (!s.plan) nextPick(s); }
  });
}

// ---------- The plan ----------
export async function makePlan(sid, { change = '', signal } = {}) {
  change = String(change || '').trim().slice(0, 2000);
  let s = getSetup(sid);
  if (s.build && s.build.state !== 'done') throw new Error('The build has already started');
  if (!s.picks.medium) throw new Error('Answer the questions first');
  if (s.plan && !change) return s;
  if (change) s = saveSetup(sid, (x) => { if (last(x).who === 'me') x.turns.pop(); say(x, 'me', change); });
  const type = s.picks.medium, unit = type === 'episode' ? 'anime episode' : 'manga chapter', series = Series.get(sid), old = s.plan;
  const system = `You are the showrunner of an anime and manga studio. From the interview, plan everything the FIRST ${unit} of the series needs, and the people who will carry the ones after it: a firm foundation, not an encyclopedia.
${PRODUCER_RULE}
${POWER_RULE}
Keep everything the author said, and make every settled decision matter in the story. Decide what they left open, boldly and specifically; avoid stock names and stock plots. Every name is original, never from an existing work, and names fit the setting.
- nations: 2 to 4, the ones this story stands on, each with 1 or 2 places. At least one place is where the first ${unit} happens. x and y are map positions from 0 to 1, spread out.
- powered: decide this first, from the premise and what the author settled. none: an ordinary world, so powers, gift, change and special all stay empty. rare: a few people or things. common: part of everyday life.
- groups: 1 to 3 clans, guilds, families, workplaces or crews the cast belongs to. powers: 0 to 3, only if the world has them. items: 0 to 4 real objects a scene turns on, and none is a fine answer; never a skill, habit or place. creatures: 0 to 2, only if the world has them. lore: 1 to 3 things people in this world know or believe.
- cast: only the leads, 3 to 6: the ones the series is about, and an antagonist only if one is already at work. Everyone has a job in the story. "gift" is what they can do that others cannot, "change" a second form they take; both stay empty unless the story fails without them.
- recurring: 6 to 12 named people around the leads, of different ages, jobs and standing. ${FACE_ROLES[0]}: returns, and has a small story of their own that moves when the leads are not looking. ${FACE_ROLES[1]}: matters once or twice, then leaves, moves on or dies. Two or more are in the first ${unit}; the others come in later, spread out, when "enters" says. Include somebody the lead goes home to or depends on, somebody who would lose everything if the wrong side wins, and somebody the audience will miss.
- extras: 6 to 12 nameless people who fill the places of the first ${unit}, named by what they are, such as "gate guard" or "boy with a kite". No powers, no secrets.
- first: the plan of the first ${unit}, using only these people and places. Something goes wrong, the lead makes a choice they cannot take back, it costs them, and the last moment makes the next one necessary. Each moment is caused by the one before it.
Reply with JSON only. Shape: {"title":"series title, 1-4 words","logline":"one gripping sentence","genre":["2-4"],"tone":"2-5 words","audience":"${AUDIENCES.join('|')}",
"world":{"name":"","summary":"2-3 sentences","era":"1-4 words","powerSystem":"1-3 sentences, or empty"},"powered":"${POWERED.join('|')}","map":${WORLD_KINDS},
"nations":[{"name":"","kind":"Nation|Realm|Region|Wilderness","color":"#rrggbb","summary":"1-2 sentences","climate":"","government":"","culture":"1 sentence","x":0.3,"y":0.4,"places":[{"name":"","kind":"City|Town|Village|Landmark|Building|Wilderness","summary":"1 sentence","x":0.3,"y":0.4}]}],
"groups":[{"name":"","kind":"${opts('faction', 'kind')}","nation":"","leader":"cast name, or empty when it is nobody in the cast","summary":"1-2 sentences"}],"powers":[{"name":"","kind":"${opts('power', 'kind')}","group":"","summary":"1 sentence"}],"items":[{"name":"","kind":"${opts('item', 'kind')}","owner":"cast name or empty","summary":"1 sentence","special":"what it does that an ordinary one cannot, or empty"}],"creatures":[{"name":"","kind":"${opts('creature', 'kind')}","summary":"1 sentence"}],"lore":[{"name":"","category":"${opts('lore', 'category')}","summary":"1-2 sentences"}],
"cast":[{"name":"","role":"${ROLES.join('|')}","gender":"${opts('character', 'gender')}","age":"number","nation":"","group":"","concept":"1-2 sentences: who they are, what they want, what sets them apart","gift":"","change":""}],"recurring":[{"name":"","role":"${FACE_ROLES.join('|')}","gender":"${opts('character', 'gender')}","age":"number","nation":"","group":"","concept":"1 sentence: their job, what they want, who they are tied to","thread":"1 sentence: their own small story and how it ends or how they leave","enters":1}],"extras":["gate guard"],
"story":{"opening":"1-2 sentences","turn":"1-2 sentences: what changes everything","ending":"1-2 sentences"},
"first":{"title":"2-6 words","summary":"4-6 sentences: what happens, start to finish","moments":["4-6 key moments in order, one sentence each"],"hook":"the last image or line","cast":["names, leads and recurring"]}}`;
  const left = openNeeds(s.settled);
  const user = [`INTERVIEW:\n${briefText(s) || talk(s, 12)}`, settledText(s) && `SETTLED BY THE AUTHOR:\n${settledText(s)}`, left.length && `LEFT TO YOU, decide each before planning:\n${left.map((n) => `- ${n.ask}`).join('\n')}`, decisionsText(s), series.name !== UNNAMED && `The author already named the series "${series.name}". Use that title.`,
    old && `CURRENT PLAN:\n${JSON.stringify(old)}`, change && `The author wants this changed, and everything else kept as it is: ${change}`].filter(Boolean).join('\n\n');
  // A thin plan is sent back once. What the author asked to change is theirs to decide.
  const { why, ...plan } = await ask(sid, { system, user, signal, maxTokens: 12000, ok: (o) => { const p = cleanPlan(o), fault = p && !change && planFault(p); return fault ? { ...p, why: fault } : p; } });
  return saveSetup(sid, (x) => { x.plan = plan; x.size = lengthOf(type, x.size); if (!old) say(x, 'ai', LINES.plan, { kind: 'plan', line: 'plan' }); else say(x, 'ai', 'Changed. Look it over.', { kind: 'plan' }); });
}

// Small corrections made on the plan itself: a name, or somebody or something left out.
export function editPlan(sid, { title, size, drop } = {}) {
  return saveSetup(sid, (s) => {
    if (!s.plan) throw new Error('There is no plan yet');
    if (typeof title === 'string' && title.trim()) s.plan.title = title.trim().slice(0, 60);
    if (size) s.size = lengthOf(s.picks.medium, size);
    if (drop && Array.isArray(s.plan[drop.part]) && !(drop.part === 'cast' && s.plan.cast.length < 2)) s.plan[drop.part] = s.plan[drop.part].filter((x) => (x?.name ?? x) !== drop.name);
  });
}

// What drawing all of it costs, before anything is drawn. null: the price is not known. No pictures without an image service.
export async function quote(sid) {
  const s = getSetup(sid), p = s.plan, rate = async (task) => { const r = await route(task); return r && { ...r, each: imageRate(r), four: imageRate(r, '2K') }; };
  const [who, thing, place, page] = await Promise.all(['imageChar', 'imageItem', 'imageWorld', s.picks.medium === 'chapter' ? 'imageBulk' : 'imageShot'].map(rate));
  if (!p || !who) return { pictures: !!who };
  const places = p.nations.reduce((a, n) => a + 1 + n.places.length, 0), size = lengthOf(s.picks.medium, s.size);
  // Drawings in the first story: about 4.5 panels a page, or a new drawing every 4.5 seconds, four to a sheet where the model can.
  const frames = Math.round(s.picks.medium === 'chapter' ? size * 4.5 : (size * 60) / 4.5), one = page && (s.picks.medium === 'chapter' || page.four == null || page.each == null ? page.each : Math.min(page.each, page.four / 4 + page.each / 12));
  const parts = [[p.cast.length + 1, who.each], [p.items.length + p.groups.length + 1, thing?.each], [places + 1 + p.powers.length + p.creatures.length, place?.each], [frames, one]];
  return { pictures: true, count: parts.reduce((a, [n]) => a + n, 0), cost: parts.some(([n, x]) => n && x == null) ? null : parts.reduce((a, [n, x]) => a + n * (x || 0), 0) };
}
