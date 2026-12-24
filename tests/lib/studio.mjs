// A stand-in for OpenRouter that can carry a whole new series, from the first question to the drawn first episode.
// It answers from the shape each request asks for, so it follows the prompts without copying them.
import { createServer } from 'node:http';
import { PNG } from 'pngjs';

// Six dark figures on white, as a sheet; anything else is a flat color with a horizon.
const sheet = () => { const p = new PNG({ width: 600, height: 200 }); p.data.fill(255); for (let f = 0; f < 6; f++) for (let y = 20; y < 180; y++) for (let x = f * 100 + 20; x < f * 100 + 40 + f * 5; x++) p.data.set([30, 30, 60, 255], (y * 600 + x) * 4); return p; };
const mark = () => { const p = new PNG({ width: 200, height: 200 }); p.data.fill(255); for (let y = 50; y < 150; y++) for (let x = 50; x < 150; x++) if (Math.hypot(x - 100, y - 100) < 46) p.data.set([200, 60, 40, 255], (y * 200 + x) * 4); return p; };
const scene = (n, w = 320, h = 180) => { const p = new PNG({ width: w, height: h }), c = [[31, 102, 204], [42, 161, 152], [201, 61, 37], [240, 170, 60]][n % 4]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.data.set([...(y < h * 0.6 ? c.map((v) => Math.min(255, v + y / 2)) : c.map((v) => v * 0.5)), 255], (y * w + x) * 4); return p; };

// One turn: what the last answer settled, then the next question. [decides, reply, question, choices, settled, brief]
export const TALK = [
  ['question', 'So the end is already behind them, and nobody knows it.', 'The world ended a week ago, yet everyone is still here. What is Iri really holding?', ['A memory from a week that has not come yet', 'Proof that someone undid the end and hid it', 'Her own memory, sold before she knew what it was'],
    { hook: 'Iri, a salvager, brings up a memory of the end of the world that is only a week old.' }, { premise: 'Iri, a salvager, finds a memory of the end of the world. It is one week old.' }],
  ['wrong', 'Then she has seven days, and the only witness is a bead of glass.', 'People here sell their memories to eat. Who is being used up by that, and who lives well from it?', ['Divers sell to stay alive, and the Archive sells their lives to the rich', 'Parents sell their childhoods to feed their children', 'The city sells its dead, so nobody is ever mourned'],
    { question: 'Can Iri stop a day she has already seen happen?' }, { premise: 'Iri, a salvager, finds a memory of the end of the world. It comes from one week ahead.' }],
  ['conflict', 'So every diver is worth more empty than whole.', 'The Archive lives off the divers of Hollow Bay. What does each side hold that the other would die without?', ['The Archive holds the clean water, the Bay holds the only safe way down', 'The Archive owns the memory of how the sea walls work', 'The Bay hides a tower the Archive has hunted for years'],
    { wrong: 'Divers sell their memories to stay alive, and the Archive sells those lives on to the rich.' }, { world: 'Cities sleep under a warm sea, and people live on the roofs above them. Divers sell memories to eat.' }],
  ['power', 'Neither can win without drowning the other.', 'What can a person do with a bought memory that makes it worth killing for?', ['Live it and keep its skills, while the seller loses both for good', 'Wear another person’s face for as long as it lasts', 'See how someone died and collect the debt'],
    { conflict: 'The Archive holds the clean water and Hollow Bay the only safe way down, so neither can give way.' }, { nations: 'Hollow Bay knows the way down. The Archive owns the clean water and sets the price.' }],
  ['want', 'So a sold skill is a hole in somebody.', 'Iri has sold plenty and still dives every day. Which memory is she trying to buy back?', ['Her brother’s last day, which the Archive will burn within the week', 'The name of the person who taught her to dive', 'The day she agreed to work for the Archive'],
    { power: 'Anyone who wears a memory lives it and keeps its skills.', cost: 'The seller loses the memory and the skill for good.' }, { rules: 'A memory can be taken out, sold and worn. The buyer keeps its skills and the seller loses them for good.' }],
  ['flaw', 'She sold him, and now he has an expiry date.', 'Iri sold her brother’s last day herself. What has she told Oshen instead, and why can she not take it back?', ['That it was stolen, because Oshen loved him too', 'That she never had it, because she let him drown', 'That she sold it for Oshen’s medicine, which is half true'],
    { want: 'Iri wants to buy back her brother’s last day.', stakes: 'The Archive burns it within the week, and then he is gone from her for good.' }, { lead: 'Iri, 16, reckless, sold her brother’s last day and wants it back before it is burned.' }],
  ['ally', 'So the one person she trusts is the one she lies to.', 'Oshen sees what the new memory shows. What does he want to do with it that Iri refuses?', ['Ring the bells and warn the Bay, even if the Archive takes it', 'Destroy it, because knowing the day will cause it', 'Wear it himself, though it may kill him'],
    { flaw: 'Iri told Oshen the memory was stolen, and every lie since protects that one.' }, { lead: 'Iri, 16, reckless, sold her brother’s last day, told Oshen it was stolen, and wants it back.' }],
  ['foe', 'He would spend their only chance on strangers.', 'Mother Lune runs the Archive and already knows the day. Why has she decided to let it come?', ['The sea takes the city either way, and the Archive can save what people were', 'She stopped it once, and the price was her own daughter', 'She sold the warning years ago and cannot remember to whom'],
    { ally: 'Oshen, a bell diver, wants to warn the whole Bay, even if it costs Iri her brother.' }, { circle: 'Oshen, a careful bell diver who loved her brother too. Cael, a rival with better gear.' }],
  ['trouble', 'She is saving people by letting them drown.', 'Iri lays the memory on Lune’s counter to trade it for her brother. What goes wrong that she cannot undo?', ['Lune offers him at once, and Iri sees she already knew', 'Oshen walks in and learns who sold the last day', 'The bead breaks, and now it exists only in Iri'],
    { foe: 'Mother Lune will let the day come, because she believes only the memories can be saved.' }, { foe: 'Mother Lune knows the day and lets it come. She believes she can save what people were, not the people.' }],
  ['last', 'No one pays that much for a rumor.', 'Iri runs with the memory and leaves her brother behind. What does she see in it that night that changes everything?', ['Her own hands, opening the sea wall', 'Her brother, alive, on the last day', 'Oshen ringing a bell nobody answers'],
    { trouble: 'Lune offers the trade too quickly. Iri sees that she already knows, and has to choose between her brother and the warning.' }, { opening: 'Iri tries to sell the memory. Lune offers her brother at once, and Iri runs with it instead.' }],
];
export const PLAN = {
  title: 'Salt Memory', logline: 'A salvager girl finds a memory of the end of the world, dated one week from now.', genre: ['Adventure', 'Mystery'], tone: 'Wistful, tense', audience: 'Shonen',
  world: { name: 'The Drowned Reach', summary: 'Whole cities sleep under a warm, shallow sea, and people live on the roofs above them.', era: 'After the flood', powerSystem: 'A memory can be taken out and sold. The seller loses it for good.' }, map: { shape: 'archipelago', climate: 'tropical', style: 'anime' },
  nations: [{ name: 'Hollow Bay', kind: 'Nation', color: '#2aa198', summary: 'Divers and bells.', x: 0.3, y: 0.4, places: [{ name: 'Bell Market', kind: 'Town', summary: 'Roofs tied together with rope.', x: 0.32, y: 0.45 }] }, { name: 'The Archive', kind: 'Realm', color: '#c93d25', summary: 'It buys what others remember.', x: 0.7, y: 0.5, places: [{ name: 'Deep Tower', kind: 'Landmark', summary: 'The tower nobody opens.', x: 0.68, y: 0.55 }] }],
  groups: [{ name: 'Bell Divers', kind: 'Guild', nation: 'Hollow Bay', leader: 'Oshen Daur', summary: 'They dive by the bell and share what they find.' }], powers: [{ name: 'Memory Glass', kind: 'Technique', group: 'Bell Divers', summary: 'Pulls a memory into a bead of glass.' }], items: [{ name: 'The Low Bell', kind: 'Artifact', owner: 'Iri Vantell', summary: 'It rings before a wave.' }], creatures: [{ name: 'Lantern Eel', kind: 'Beast', summary: 'It eats lost memories.' }], lore: [{ name: 'The Week That Was Sold', category: 'Myth', summary: 'They say someone once sold a week that had not come.' }],
  cast: [['Iri Vantell', 'Protagonist', 'Female', 16, 'A reckless salvager who sells other people’s memories and has never kept one of her own.', 'Hollow Bay', 'Bell Divers'], ['Oshen Daur', 'Ally', 'Male', 17, 'A cautious bell diver who counts everything twice.', 'Hollow Bay', 'Bell Divers'], ['Cael Morrow', 'Rival', 'Male', 18, 'A rival with better gear and a debt he hides behind jokes.', 'Hollow Bay', ''], ['Mother Lune', 'Antagonist', 'Female', 61, 'Keeper of the Archive, who has read the last memory.', 'The Archive', '']].map(([name, role, gender, age, concept, nation, group]) => ({ name, role, gender, age, concept, nation, group })),
  powered: 'rare',
  recurring: [['Aunt Bibi', 'Supporting', 'Female', 58, 'Runs the soup boat where divers eat on credit, and raised Iri.', 'She is losing her sight and tells nobody.', 1], ['Tam Reed', 'Minor', 'Male', 9, 'Sells rope at the Bell Market and wants to dive.', 'He sells his first memory to buy a mask, and forgets his sister.', 1], ['Doctor Sel', 'Supporting', 'Female', 44, 'Treats people who sold too much.', 'She keeps a list of the ones she could not help.', 1], ['Ferro Vane', 'Minor', 'Male', 35, 'An Archive clerk with a conscience.', 'He leaks one page and is moved to the outer tower.', 3]].map(([name, role, gender, age, concept, thread, enters]) => ({ name, role, gender, age, concept, thread, enters, nation: 'Hollow Bay', group: '' })),
  extras: ['Gate guard', 'fish seller', 'crowd of divers'],
  story: { opening: 'Iri dives into a tower nobody has opened.', turn: 'The memory is her own.', ending: 'She gives it away, so the week can go differently.' },
  first: { title: 'One Week Old', summary: 'Iri breaks into the Deep Tower and comes back with a memory from a day that has not come. She tries to sell it at the Bell Market. Mother Lune offers far too much.', moments: ['Iri dives', 'The bead is dated next week', 'Mother Lune names a price'], hook: 'The low bell rings by itself.', cast: ['Iri Vantell', 'Oshen Daur', 'Mother Lune'] },
};
const words = { summary: 'A place and a people worth coming back to.', hair: 'Short black bob', eyes: 'Grey', build: 'Slim', face: 'Sharp', skin: 'Tan', height: '165 cm' };
// Fill a "Shape" with something of the right kind for every key it lists.
function filled(shape) {
  const out = {};
  for (const m of shape.matchAll(/^\{?"(\w+)": (.*?),?\}?$/gm)) {
    const [, k, v] = m;
    out[k] = /"part"/.test(v) ? [{ part: 'Hair', hex: '#222222', name: 'black' }, { part: 'Eyes', hex: '#777777', name: 'grey' }, { part: 'Skin', hex: '#c69a78', name: 'tan' }] : /"hex"/.test(v) ? [{ hex: '#2aa198', name: 'teal' }] : /^\[\{/.test(v) ? (k === 'outfits' ? [{ name: 'Harbor coat', description: 'A long blue coat over a diving suit.' }] : []) : /^\[/.test(v) ? ['steady', 'curious'] : /^one of ([^|]+)/.test(v) ? v.match(/^one of ([^|]+)/)[1] : /^name of/.test(v) ? '' : words[k] || 'Known by everyone here.';
  }
  return out;
}

export function studio({ lag = 0, port = 0, picture, consult, fail, answer } = {}) {
  const log = [], images = []; let n = 0;
  const reply = (sys, usr) => {
    const own = answer?.(sys, usr); if (own) return own;
    if (/first meeting with an author/.test(sys)) { const at = +(sys.match(/You have asked (\d+)/)?.[1] || 1) - 1, t = TALK[at]; return t ? { decides: t[0], reply: t[1], question: t[2], choices: t[3], settled: t[4], brief: t[5] } : { reply: 'Then she is not the witness. She is the cause.', settled: { last: 'In the memory Iri sees her own hands opening the sea wall.' }, brief: { opening: 'Iri runs with the memory, and sees her own hands open the sea wall.' } }; }
    if (/plan everything the FIRST/.test(sys)) return /wants this changed/.test(usr) ? { ...PLAN, title: 'Low Bell' } : PLAN;
    if (/one open choice/.test(sys)) return { question: consult?.(usr) || null };
    if (/^You are the head writer of an anime and manga series.*Write the story script/s.test(sys)) return { story: 'Iri sells memories.\n\nShe finds one that is a week old.\n\nIn the end she gives it away.', arcs: [{ name: 'The Sealed Tower', summary: 'Iri opens it.', cast: ['Iri Vantell'] }, { name: 'Low Bell', summary: 'It rings.', cast: ['Mother Lune'] }] };
    if (/Write up the places/.test(sys)) return { places: [...usr.matchAll(/^- (.+?) \(/gm)].map((m) => ({ name: m[1], summary: 'Worth a visit.', climate: 'Warm', population: '4,000', government: 'Council', culture: 'They sing before a dive.', economy: 'Salvage', history: 'It was a rooftop once.', tensions: 'Divers against the Archive.', architecture: 'Rope and tin', landmarks: [{ name: 'The bell', detail: 'Green with age.' }], ties: [], scenes: [{ name: 'The pier', view: 'Street', time: 'Dawn', look: 'Ropes in the mist', hook: 'Someone left in a hurry' }] })) };
    if (/design the character stat sheet/.test(sys)) return { stats: [['Diving', 'Depth and time under water'], ['Memory', 'What they can still sell'], ['Nerve', 'Calm when the water closes']].map(([name, meaning]) => ({ name, meaning })) };
    if (/You rate the characters/.test(sys)) return { characters: [...usr.split('RATE:').at(-1).matchAll(/^(\S[^:\n]*): /gm)].map((m, i) => ({ name: m[1], stats: { Diving: 40 + i * 7, Memory: 60 - i * 5, Nerve: 50 } })) };
    if (/^You write characters/.test(sys)) return { characters: [...usr.matchAll(/^- (.+?):/gm)].map((m) => ({ ...words, name: m[1], occupation: 'Trader', backstory: 'Born on the roofs.', traits: ['warm'], goals: 'Peace', outfits: [{ name: 'Work clothes', description: 'Plain and patched.' }] })) };
    if (/Complete this character/.test(sys)) return { gear: [{ name: 'Diving knife', kind: 'Weapon', summary: 'Short and rusty.' }] };
    if (/plan the scenes only/.test(sys)) return { scenes: [{ heading: 'The dive', location: 'Deep Tower', time: 'Dawn', summary: 'Iri goes down.', cast: ['Iri Vantell'], pages: 2, minutes: 2 }, { heading: 'The price', location: 'Bell Market', time: 'Day', summary: 'Mother Lune pays.', cast: ['Iri Vantell', 'Mother Lune'], pages: 2, minutes: 2 }] };
    if (/Write ONLY scene/.test(sys)) return { scenes: [{ heading: 'Scene', summary: 'It happens.', beats: [{ kind: 'action', text: 'Iri lets go of the rope.' }, { kind: 'line', speaker: 'Iri Vantell', text: 'One more. Then I stop.' }] }] };
    if (/anime series director/.test(sys)) return { scenes: [{ location: 'Deep Tower', time: 'Dawn', summary: 'It happens.', shots: ['Wide', 'Close-up', 'Medium'].map((shot) => ({ shot, action: `Iri, ${shot}`, duration: 3, cast: ['Iri Vantell'], dialogue: [] })) }] };
    if (/manga storyboard artist/.test(sys)) return { pages: [{ layout: '2h', panels: [{ shot: 'Wide', action: 'The tower', cast: ['Iri Vantell'], dialogue: [] }, { shot: 'Close-up', action: 'The bead', cast: ['Iri Vantell'], dialogue: [{ speaker: 'Iri Vantell', kind: 'speech', text: 'Next week?' }] }] }] };
    return filled(sys.split('Shape:').at(-1));
  };
  const srv = createServer((req, res) => { const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => setTimeout(() => {
    const send = (o, code = 200) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    if (req.url.includes('/models')) return send({ data: req.url.includes('/images/') ? [{ id: 'openai/gpt-image-2', supported_parameters: { input_references: { max: 8 } } }] : req.url.includes('/videos/') ? [] : [{ id: 'local', architecture: { output_modalities: ['text'], input_modalities: ['text'] } }] });
    const b = JSON.parse(Buffer.concat(parts).toString() || '{}'), bad = fail?.(b, req.url); if (bad) return send({ error: { message: bad[1] } }, bad[0]);
    if (req.url.endsWith('/images')) { images.push(b.prompt); const own = picture?.(b.prompt, images.length); return send({ data: [own || { b64_json: PNG.sync.write(/views|six|turnaround/i.test(b.prompt) ? sheet() : /emblem/i.test(b.prompt) ? mark() : scene(n++)).toString('base64') }], usage: { cost: 0.01 } }); }
    if (!req.url.endsWith('/chat/completions')) return send({ error: { message: `Not made here: ${req.url}` } }, 400);
    const text = (m) => (typeof m?.content === 'string' ? m.content : m?.content?.[0]?.text || ''), [sys, usr] = [text(b.messages.find((m) => m.role === 'system')), text(b.messages.findLast((m) => m.role === 'user'))];
    log.push({ sys, usr }); send({ choices: [{ message: { content: JSON.stringify(reply(sys, usr)) }, finish_reason: 'stop' }], usage: {} });
  }, lag)); });
  return new Promise((ok) => srv.listen(port, '127.0.0.1', () => ok({ base: `http://127.0.0.1:${srv.address().port}/v1`, log, images, close: () => srv.close(), srv })));
}
