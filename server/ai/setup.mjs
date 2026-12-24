// The new series interview: the AI asks one question at a time until it knows enough, then plans what the first
// episode or chapter needs. Kept under its own key, so saving the series elsewhere never touches the conversation.
import { Series, Settings, uid } from '../db.mjs';
import { chat, route, safeJSON } from './providers.mjs';
import { imageRate } from './costs.mjs';
import { fieldOf } from '../../shared/schema.js';
import { PRESETS, presetFields } from '../../shared/style.js';
import { WORLD_KINDS } from '../../shared/worldplan.js';
import { LINES, MAX_ASKED, PICKS, ROLES, TOPICS, UNNAMED, AUDIENCES, cleanPlan, cleanTurn, lengthOf } from '../../shared/wizard.js';

const key = (sid) => `setup:${sid}`;
const fresh = () => ({ turns: [turn('ai', LINES.premise, { kind: 'ask', topic: 'premise', line: 'premise' })], brief: {}, known: {}, picks: {}, decisions: [] });
const turn = (who, text, more = {}) => ({ id: uid(), who, text, ...more });
const say = (s, ...t) => { s.turns.push(turn(...t)); };
const opts = (type, k) => fieldOf(type, k).opts.join('|');

export const getSetup = (sid) => Settings.get(key(sid)) || fresh();
export function saveSetup(sid, fn) {
  if (!Series.get(sid)) throw Object.assign(new Error('This series was deleted'), { status: 404 });
  const s = getSetup(sid); fn(s); Settings.set(key(sid), s); return s;
}
const last = (s) => s.turns.at(-1);

async function ask(sid, { system, user, ok, signal, maxTokens }) {
  for (let i = 0; i < 2 && !signal?.aborted; i++) {
    const r = await chat({ task: 'interview', system, messages: [{ role: 'user', content: user }], json: true, signal, maxTokens });
    const out = ok(safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')));
    if (out) return out;
  }
  if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
  throw Object.assign(new Error('The AI sent nothing usable. Try again, or pick another model in Settings.'), { status: 502 });
}
const briefText = (s) => TOPICS.filter((t) => s.brief[t.id]).map((t) => `${t.label}: ${s.brief[t.id]}`).join('\n');
// Only the newest part of the talk is sent again; the brief carries the rest.
const talk = (s, n = 6) => s.turns.filter((t) => t.text).slice(-n).map((t) => `${t.who === 'ai' ? 'You' : 'Author'}: ${t.text}`).join('\n');
export const decisionsText = (s) => (s.decisions?.length ? `Decided by the author: ${s.decisions.map((d) => `${d.q} ${d.a}`).join(' / ')}` : '');

// After the interview come two choices the app asks for itself, then the plan.
function nextPick(s) {
  const p = PICKS.find((x) => !s.picks[x.id]);
  if (p) say(s, 'ai', LINES[p.id], { kind: p.id, line: p.id });
  return p;
}

// act: 'say' (text), 'decide' (the AI answers for the author), 'enough' (stop asking), 'retry' (the last answer again).
export async function interview(sid, { act = 'say', text = '', signal } = {}) {
  text = String(text || '').trim().slice(0, 4000);
  let s = getSetup(sid);
  if (s.enough) return s;
  if (act === 'say' && !text) throw Object.assign(new Error('Write an answer first'), { status: 400 });
  if (act !== 'retry' || last(s).who === 'ai') {
    // An answer sent again after a failure takes the place of the one that got no reply.
    const mine = act === 'decide' ? 'You decide.' : act === 'enough' ? "That's enough. Build it." : text;
    if (mine) s = saveSetup(sid, (x) => { if (last(x).who === 'me') x.turns.pop(); say(x, 'me', mine); });
  }
  if (act === 'enough') return saveSetup(sid, (x) => { x.enough = true; nextPick(x); });
  const asked = s.turns.filter((t) => t.kind === 'ask').length;
  const system = `You are the showrunner of an anime and manga studio, interviewing an author about a new series. You are warm, quick and genuinely curious.
Learn these, in this order, skipping what the author already told you:
${TOPICS.map((t) => `- ${t.id}: ${t.ask}`).join('\n')}
Ask ONE question at a time, under 25 words, plain and concrete, built on what the author said before. Never ask for a list, never ask two things at once, never repeat a question. Offer 3 or 4 choices: possible answers of 2 to 14 words, very different from each other, each specific to THIS story, never generic. If the author says to decide for them or has no idea, decide it boldly yourself, say what you chose in "reply", put it in the brief and move on. Every name you make up is original, never from an existing work.
Keep a brief: for every topic touched, all facts so far in under 90 words, rewritten, losing nothing the author said and inventing nothing except what they asked you to decide. "known" says how settled each topic is, 0 to 1; 0.7 is enough to start writing. Set "enough" to true as soon as every topic is at 0.7. You have asked ${asked} questions; aim for 8 to 10 in all, and never go over ${MAX_ASKED}. Always write in the author's language.
Reply with JSON only. Shape: {"reply":"one short sentence reacting to what they just said, specific, no flattery","question":"","topic":"${TOPICS.map((t) => t.id).join('|')}","choices":["",""],"brief":{${TOPICS.map((t) => `"${t.id}":""`).join(',')}},"known":{${TOPICS.map((t) => `"${t.id}":0`).join(',')}},"enough":false}
In "brief", give only the topics that changed.`;
  const user = `${briefText(s) ? `BRIEF SO FAR:\n${briefText(s)}\nKNOWN: ${JSON.stringify(s.known)}\n\n` : ''}THE TALK:\n${talk(s)}`;
  const t = await ask(sid, { system, user, signal, maxTokens: 2500, ok: (o) => cleanTurn(o, { known: s.known }) });
  if (signal?.aborted) throw new Error('Stopped');
  return saveSetup(sid, (x) => {
    Object.assign(x.brief, t.brief); x.known = t.known;
    if (t.enough || asked >= MAX_ASKED) { x.enough = true; if (t.reply) say(x, 'ai', t.reply, { kind: 'note' }); nextPick(x); }
    else say(x, 'ai', t.question, { kind: 'ask', topic: t.topic, reply: t.reply, choices: t.choices });
  });
}

// One of the app's own questions, answered: the art style or the medium.
export function choose(sid, { pick, value, label = '' }) {
  if (!PICKS.some((p) => p.id === pick)) throw Object.assign(new Error('Unknown choice'), { status: 400 });
  if (pick === 'medium' && !['chapter', 'episode'].includes(value)) throw Object.assign(new Error('Choose manga or anime'), { status: 400 });
  const style = pick === 'look' && PRESETS.find((p) => p.id === value), own = String(value || '').trim().slice(0, 600);
  if (pick === 'look') {
    if (!own) throw Object.assign(new Error('Choose a style'), { status: 400 });
    const cur = Series.get(sid); if (!cur) throw new Error('This series was deleted');
    Series.update(sid, { data: { ...cur.data, ...(style ? presetFields(style) : { artStyle: own }) } });
  }
  return saveSetup(sid, (s) => {
    s.picks[pick] = own;
    if (last(s).kind === pick) { say(s, 'me', style?.name || String(label).slice(0, 60) || own); if (!s.plan) nextPick(s); }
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
  const system = `You are the showrunner of an anime and manga studio. From the interview, plan everything the FIRST ${unit} of the series needs, and nothing beyond it: a firm foundation, not an encyclopedia.
Keep everything the author said. Decide what they left open, boldly and specifically; avoid stock names and stock plots. Every name is original, never from an existing work, and names fit the setting.
- nations: 2 to 4, the ones this story stands on, each with 1 or 2 places. At least one place is where the first ${unit} happens. x and y are map positions from 0 to 1, spread out.
- groups: 1 to 3 clans, guilds, orders or crews the cast belongs to. powers: 0 to 3, only if the world has them. items: 0 to 4 real objects someone holds or uses; never a skill, habit or place. creatures: 0 to 2. lore: 1 to 3 things people in this world know or believe.
- cast: the named characters the first ${unit} needs, usually 4 to 7: the lead, the people around them, supporting roles, and an antagonist only if one is already at work. Everyone has a job in the story.
- extras: nameless background and filler people the first ${unit} shows, such as "gate guard".
- first: the plan of the first ${unit}, using only this cast and these places.
Reply with JSON only. Shape: {"title":"series title, 1-4 words","logline":"one gripping sentence","genre":["2-4"],"tone":"2-5 words","audience":"${AUDIENCES.join('|')}",
"world":{"name":"","summary":"2-3 sentences","era":"1-4 words","powerSystem":"1-3 sentences, or empty"},"map":${WORLD_KINDS},
"nations":[{"name":"","kind":"Nation|Realm|Region|Wilderness","color":"#rrggbb","summary":"1-2 sentences","climate":"","government":"","culture":"1 sentence","x":0.3,"y":0.4,"places":[{"name":"","kind":"City|Town|Village|Landmark|Building|Wilderness","summary":"1 sentence","x":0.3,"y":0.4}]}],
"groups":[{"name":"","kind":"${opts('faction', 'kind')}","nation":"","leader":"cast name, or empty when it is nobody in the cast","summary":"1-2 sentences"}],"powers":[{"name":"","kind":"${opts('power', 'kind')}","group":"","summary":"1 sentence"}],"items":[{"name":"","kind":"${opts('item', 'kind')}","owner":"cast name or empty","summary":"1 sentence"}],"creatures":[{"name":"","kind":"${opts('creature', 'kind')}","summary":"1 sentence"}],"lore":[{"name":"","category":"${opts('lore', 'category')}","summary":"1-2 sentences"}],
"cast":[{"name":"","role":"${ROLES.join('|')}","gender":"${opts('character', 'gender')}","age":"number","nation":"","group":"","concept":"1-2 sentences: who they are, what they want, what sets them apart"}],"extras":["gate guard"],
"story":{"opening":"1-2 sentences","turn":"1-2 sentences: what changes everything","ending":"1-2 sentences"},
"first":{"title":"2-6 words","summary":"4-6 sentences: what happens, start to finish","moments":["4-6 key moments in order, one sentence each"],"hook":"the last image or line","cast":["names"]}}`;
  const user = [`INTERVIEW:\n${briefText(s) || talk(s, 12)}`, decisionsText(s), series.name !== UNNAMED && `The author already named the series "${series.name}". Use that title.`,
    old && `CURRENT PLAN:\n${JSON.stringify(old)}`, change && `The author wants this changed, and everything else kept as it is: ${change}`].filter(Boolean).join('\n\n');
  const plan = await ask(sid, { system, user, signal, maxTokens: 9000, ok: cleanPlan });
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
  const s = getSetup(sid), p = s.plan, rate = async (task) => { const r = await route(task); return r && { ...r, each: imageRate(r.model), four: imageRate(r.model, '2K') }; };
  const [who, thing, place, page] = await Promise.all(['imageChar', 'imageItem', 'imageWorld', s.picks.medium === 'chapter' ? 'imageBulk' : 'imageShot'].map(rate));
  if (!p || !who) return { pictures: !!who };
  const places = p.nations.reduce((a, n) => a + 1 + n.places.length, 0), size = lengthOf(s.picks.medium, s.size);
  // Drawings in the first story: about 4.5 panels a page, or a new drawing every 4.5 seconds, four to a sheet where the model can.
  const frames = Math.round(s.picks.medium === 'chapter' ? size * 4.5 : (size * 60) / 4.5), one = page && (s.picks.medium === 'chapter' || page.four == null || page.each == null ? page.each : Math.min(page.each, page.four / 4 + page.each / 12));
  const parts = [[p.cast.length, who.each], [p.items.length + p.groups.length, thing?.each], [places + 1 + p.powers.length + p.creatures.length, place?.each], [frames, one]];
  return { pictures: true, count: parts.reduce((a, [n]) => a + n, 0), cost: parts.some(([n, x]) => n && x == null) ? null : parts.reduce((a, [n, x]) => a + n * (x || 0), 0) };
}
