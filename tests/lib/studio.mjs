// A stand-in for OpenRouter that can carry a whole new series, from the first question to the drawn first episode.
// It answers from the shape each request asks for, so it follows the prompts without copying them.
import { createServer } from 'node:http';
import { PNG } from 'pngjs';

// Six dark figures on white, as a sheet; anything else is a flat color with a horizon.
const sheet = () => { const p = new PNG({ width: 600, height: 200 }); p.data.fill(255); for (let f = 0; f < 6; f++) for (let y = 20; y < 180; y++) for (let x = f * 100 + 20; x < f * 100 + 40 + f * 5; x++) p.data.set([30, 30, 60, 255], (y * 600 + x) * 4); return p; };
const mark = () => { const p = new PNG({ width: 200, height: 200 }); p.data.fill(255); for (let y = 50; y < 150; y++) for (let x = 50; x < 150; x++) if (Math.hypot(x - 100, y - 100) < 46) p.data.set([200, 60, 40, 255], (y * 200 + x) * 4); return p; };
const scene = (n, w = 320, h = 180) => { const p = new PNG({ width: w, height: h }), c = [[31, 102, 204], [42, 161, 152], [201, 61, 37], [240, 170, 60]][n % 4]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.data.set([...(y < h * 0.6 ? c.map((v) => Math.min(255, v + y / 2)) : c.map((v) => v * 0.5)), 255], (y * w + x) * 4); return p; };

export const TALK = [
  ['world', 'A stolen week. I like that it is hers and she does not know it.', 'What is it like to live in a world where the sea has already won?', ['People live on tower roofs', 'Every town is a ship', 'Air is sold by the breath'], { premise: 'Iri, a salvager, finds a memory of the end of the world. It is one week old.', world: 'A drowned world.' }, { premise: 0.9, world: 0.4 }],
  ['nations', 'Rooftops, bells and rope bridges. Good.', 'Who rules the water between the towers?', ['Hollow Bay, a council of divers', 'The Archive, which buys memories', 'Nobody, and that is the problem'], { world: 'Cities sleep under a warm sea, and people live on the roofs above them.' }, { world: 0.9, nations: 0.3 }],
  ['rules', 'So memories are money.', 'What does it cost to sell a memory?', ['It is gone for good', 'You dream it every night', 'Someone else becomes a little like you'], { nations: 'Hollow Bay dives. The Archive buys what they find and keeps the prices low.' }, { nations: 0.8, rules: 0.4 }],
  ['lead', 'Gone for good. That will hurt.', 'What does Iri want so badly that she keeps diving?', ['Her brother’s last day back', 'To buy a boat and leave', 'To be remembered by anyone'], { rules: 'A memory can be taken out, sold and worn. The seller loses it.' }, { rules: 0.8, lead: 0.5 }],
  ['foe', 'Then she would sell almost anything but that.', 'Who would let the world end, and call it mercy?', ['Mother Lune, keeper of the Archive', 'A rival who already sold everything', 'Iri herself, a week from now'], { lead: 'Iri, 16, reckless, wants her brother’s last day back.', circle: 'Oshen, a careful bell diver. Cael, a rival with better gear.' }, { lead: 0.9, circle: 0.8, foe: 0.4 }],
  ['opening', 'She has read it, and she has made her peace.', 'What should people feel when the first episode ends?', ['Dread, with one bell ringing', 'Hope they do not trust', 'That they have seen this before'], { foe: 'Mother Lune has read the last memory and plans to let it happen.' }, { foe: 0.9, opening: 0.3 }],
];
export const PLAN = {
  title: 'Salt Memory', logline: 'A salvager girl finds a memory of the end of the world, dated one week from now.', genre: ['Adventure', 'Mystery'], tone: 'Wistful, tense', audience: 'Shonen',
  world: { name: 'The Drowned Reach', summary: 'Whole cities sleep under a warm, shallow sea, and people live on the roofs above them.', era: 'After the flood', powerSystem: 'A memory can be taken out and sold. The seller loses it for good.' }, map: { shape: 'archipelago', climate: 'tropical', style: 'anime' },
  nations: [{ name: 'Hollow Bay', kind: 'Nation', color: '#2aa198', summary: 'Divers and bells.', x: 0.3, y: 0.4, places: [{ name: 'Bell Market', kind: 'Town', summary: 'Roofs tied together with rope.', x: 0.32, y: 0.45 }] }, { name: 'The Archive', kind: 'Realm', color: '#c93d25', summary: 'It buys what others remember.', x: 0.7, y: 0.5, places: [{ name: 'Deep Tower', kind: 'Landmark', summary: 'The tower nobody opens.', x: 0.68, y: 0.55 }] }],
  groups: [{ name: 'Bell Divers', kind: 'Guild', nation: 'Hollow Bay', leader: 'Oshen Daur', summary: 'They dive by the bell and share what they find.' }], powers: [{ name: 'Memory Glass', kind: 'Technique', group: 'Bell Divers', summary: 'Pulls a memory into a bead of glass.' }], items: [{ name: 'The Low Bell', kind: 'Artifact', owner: 'Iri Vantell', summary: 'It rings before a wave.' }], creatures: [{ name: 'Lantern Eel', kind: 'Beast', summary: 'It eats lost memories.' }], lore: [{ name: 'The Week That Was Sold', category: 'Myth', summary: 'They say someone once sold a week that had not come.' }],
  cast: [['Iri Vantell', 'Protagonist', 'Female', 16, 'A reckless salvager who sells other people’s memories and has never kept one of her own.', 'Hollow Bay', 'Bell Divers'], ['Oshen Daur', 'Ally', 'Male', 17, 'A cautious bell diver who counts everything twice.', 'Hollow Bay', 'Bell Divers'], ['Cael Morrow', 'Rival', 'Male', 18, 'A rival with better gear and a debt he hides behind jokes.', 'Hollow Bay', ''], ['Mother Lune', 'Antagonist', 'Female', 61, 'Keeper of the Archive, who has read the last memory.', 'The Archive', '']].map(([name, role, gender, age, concept, nation, group]) => ({ name, role, gender, age, concept, nation, group })),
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

export function studio({ lag = 0, port = 0, picture, consult, fail } = {}) {
  const log = [], images = []; let n = 0;
  const reply = (sys, usr) => {
    if (/interviewing an author/.test(sys)) { const at = +(sys.match(/You have asked (\d+)/)?.[1] || 1) - 1, t = TALK[at]; return t ? { topic: t[0], reply: t[1], question: t[2], choices: t[3], brief: t[4], known: t[5] } : { reply: 'A bell that rings by itself. That is the last shot.', enough: true, brief: { opening: 'It ends on a bell that rings by itself.' }, known: { opening: 1 } }; }
    if (/plan everything the FIRST/.test(sys)) return /wants this changed/.test(usr) ? { ...PLAN, title: 'Low Bell' } : PLAN;
    if (/one open choice/.test(sys)) return { question: consult?.(usr) || null };
    if (/^You are the head writer of an anime and manga series.*Write the story script/s.test(sys)) return { story: 'Iri sells memories.\n\nShe finds one that is a week old.\n\nIn the end she gives it away.', arcs: [{ name: 'The Sealed Tower', summary: 'Iri opens it.', cast: ['Iri Vantell'] }, { name: 'Low Bell', summary: 'It rings.', cast: ['Mother Lune'] }] };
    if (/Write up the places/.test(sys)) return { places: [...usr.matchAll(/^- (.+?) \(/gm)].map((m) => ({ name: m[1], summary: 'Worth a visit.', climate: 'Warm', population: '4,000', government: 'Council', culture: 'They sing before a dive.', economy: 'Salvage', history: 'It was a rooftop once.', tensions: 'Divers against the Archive.', architecture: 'Rope and tin', landmarks: [{ name: 'The bell', detail: 'Green with age.' }], ties: [], scenes: [{ name: 'The pier', view: 'Street', time: 'Dawn', look: 'Ropes in the mist', hook: 'Someone left in a hurry' }] })) };
    if (/design the character stat sheet/.test(sys)) return { stats: [['Diving', 'Depth and time under water'], ['Memory', 'What they can still sell'], ['Nerve', 'Calm when the water closes']].map(([name, meaning]) => ({ name, meaning })) };
    if (/You rate the characters/.test(sys)) return { characters: [...usr.split('RATE:').at(-1).matchAll(/^(\S[^:\n]*): /gm)].map((m, i) => ({ name: m[1], stats: { Diving: 40 + i * 7, Memory: 60 - i * 5, Nerve: 50 } })) };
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
