import { readFileSync } from 'node:fs';
import { approve, builtFrom } from '../shared/director.js';
import { Series, Entities, Assets, Settings, uid } from './db.mjs';

const SAMPLE = new URL('./sample/', import.meta.url);
// Reference sheet plus its split, transparent views, stored as the series' own assets.
function sheetViews(sid, key, name) {
  const add = (file, label) => Assets.add(sid, { kind: 'image', mime: 'image/webp', buf: readFileSync(new URL(file, SAMPLE)), name: `${name} · ${label}` }).id;
  return [['Sheet', 'sheet'], ['Front', 'front'], ['Left', 'left'], ['Right', 'right'], ['Back', 'back']]
    .map(([slot, f]) => ({ slot, asset: add(`${key}-${f}.webp`, slot) }));
}

// The Akabanes (Sir's sample cast): a crew faction plus two characters with split reference sheets.
function addCrew(id, { harbor, nami }) {
  const E = (t, n, d) => Entities.create(id, t, n, d);
  const crew = E('faction', 'The Spiral Crew', { kind: 'Salvage crew', summary: 'Lanternwake\'s loudest salvage crew. Swords for sea-raiders, ropes for everything else.', base: harbor?.id, goals: 'Keep the crew fed and the Synod out of their nets.', emblem: 'A red spiral, painted on every back and sail' });
  const goro = E('character', 'Goro Akabane', {
    epithet: 'The Laughing Blade', role: 'Mentor', species: 'Human', gender: 'Male', age: '52', status: 'Alive', origin: harbor?.id, affiliation: [crew.id], occupation: 'Salvage captain',
    summary: 'Captain of the Spiral Crew and the man who raised Nami. Laughs through storms, and through sword fights.',
    concept: 'A giant, round, crimson-maned swordsman who is always grinning',
    height: '188 cm', build: 'Huge and round-bellied, heavily muscled arms and shoulders', hair: 'Wild spiky crimson hair swept back into a long ponytail, a white streak above the forehead', face: 'Broad, ruddy, permanent ear-to-ear grin', eyes: 'Always squeezed shut in a grin', skin: 'Weathered tan', marks: 'Thick crimson eyebrows, short crimson goatee and sideburns',
    palette: [{ part: 'Hair', hex: '#b3262c', name: 'Crimson' }, { part: 'Skin', hex: '#d9a47c', name: 'Weathered tan' }, { part: 'Hair streaks', hex: '#f4f2ee', name: 'White' }],
    outfits: [{ id: uid(), name: 'Crew vest', description: 'Sleeveless tan wrap vest over a short-sleeved dark slate shirt, wide red sash, baggy slate trousers, black wristbands, bandaged shins, black sandals, katana at his left hip, red spiral on the back', colors: [{ hex: '#d4b48c', name: 'tan' }, { hex: '#2c3e44', name: 'slate' }, { hex: '#a8323a', name: 'red' }] }],
    abilities: [{ id: uid(), name: 'Breaker Draw', type: 'Offensive', rank: 'A', description: 'One quick-draw cut strong enough to split an incoming wave.', visual: 'A single white arc, then the sea parts in a long trench', limits: 'He has to stop laughing first', chant: 'Hold still, sea!' },
      { id: uid(), name: 'Iron Belly', type: 'Passive', rank: 'B', description: 'Shrugs off blows and cold water that would drop anyone else.', visual: 'Impacts ripple off him like a drum' }],
    traits: ['Jolly', 'Loud', 'Fiercely protective', 'Terrible singer'], goals: 'See Nami grow up free of the Synod.', fears: 'Losing another crewmate to the sea', speech: 'Booming, hearty, laughs mid-sentence, calls everyone "kid"', catchphrases: ['Ha! Is that all?'],
    backstory: 'Pulled a nine-year-old Nami out of a wreck the night her mother vanished and never let her go back to the orphan docks.',
    voiceDesc: 'Deep, booming baritone with a rolling laugh', voiceSample: 'Ha! Is that all? Kid, grab the rope, I\'ll handle the warden.',
    views: sheetViews(id, 'goro', 'Goro Akabane'),
  });
  const kaede = E('character', 'Kaede Akabane', {
    epithet: 'Twin Current', role: 'Deuteragonist', species: 'Human', gender: 'Female', age: '22', status: 'Alive', origin: harbor?.id, affiliation: [crew.id], occupation: 'Crew swordswoman',
    summary: 'Goro\'s daughter and the Spiral Crew\'s best blade. Calm where her father is loud, and twice as fast.',
    concept: 'A cool twin-sword fighter with knee-length crimson hair and a sly smile',
    height: '170 cm', build: 'Athletic, strong legs', hair: 'Very long straight crimson hair down to her knees, loose bangs', face: 'Sharp, confident half-smile', eyes: 'Green, half-lidded and amused', skin: 'Fair', marks: 'Red spiral crest on her left chest',
    palette: [{ part: 'Hair', hex: '#b3262c', name: 'Crimson' }, { part: 'Eyes', hex: '#4f9a6e', name: 'Green' }, { part: 'Skin', hex: '#f6dcc8', name: 'Fair' }],
    outfits: [{ id: uid(), name: 'Crew wrap', description: 'Sleeveless tan wrap top with red trim over a high-collared slate undershirt, red obi sash, slate shorts, black arm guards, bandaged shins, black sandals, a katana sheathed at each hip', colors: [{ hex: '#d4b48c', name: 'tan' }, { hex: '#a8323a', name: 'red' }, { hex: '#2c3e44', name: 'slate' }] }],
    abilities: [{ id: uid(), name: 'Twin Current', type: 'Offensive', rank: 'A', description: 'Two-sword style that moves like a riptide: one blade pulls, the other cuts.', visual: 'Crossing red-white streaks that spiral around her', limits: 'Tires fast on land' },
      { id: uid(), name: 'Riptide Step', type: 'Movement', rank: 'B', description: 'Crosses a deck in a blink by riding the roll of the waves.', visual: 'Her hair trails a long crimson ribbon behind her' }],
    traits: ['Cool-headed', 'Teasing', 'Loyal', 'Competitive'], goals: 'Beat her father in a real duel.', fears: 'Being the one who couldn\'t protect Nami', speech: 'Dry, teasing, short sentences', catchphrases: ['Too slow.'],
    voiceDesc: 'Smooth low alto, unhurried, a smile in every line', voiceSample: 'Too slow. Step back, warden, she\'s with us.',
    views: sheetViews(id, 'kaede', 'Kaede Akabane'),
  });
  Entities.update(goro.id, { data: { ...goro.data, relations: [{ id: uid(), target: kaede.id, is: 'Father', detail: 'Taught her the blade' }, ...(nami ? [{ id: uid(), target: nami.id, is: 'Adoptive father', detail: 'Raised her as his own' }] : [])] } });
  Entities.update(kaede.id, { data: { ...kaede.data, relations: [{ id: uid(), target: goro.id, is: 'Daughter', detail: 'Sparring partner and rival' }, ...(nami ? [{ id: uid(), target: nami.id, is: 'Adoptive sister', detail: 'Sisters in all but blood' }] : [])] } });
  return { goro, kaede };
}

// Sample series made before the Akabanes existed get them once (deleting them later sticks).
export function upgradeSamples() {
  for (const s of Series.list()) {
    const key = `sample.crew.${s.id}`;
    if (s.name !== 'Tidebound' || Settings.get(key)) continue;
    const chars = Entities.byType(s.id, 'character');
    if (!chars.some((c) => c.name === 'Nami Okora')) continue;
    if (!chars.some((c) => c.name === 'Goro Akabane')) {
      addCrew(s.id, { harbor: Entities.byType(s.id, 'location').find((l) => l.name === 'Lanternwake'), nami: chars.find((c) => c.name === 'Nami Okora') });
    }
    Settings.set(key, true);
  }
}

// An original sample series so a new user sees a living studio, not an empty form.
export function seed() {
  const arcs = [
    { id: uid(), name: 'The Singing Glass', summary: 'Nami finds the Last Memory and refuses to hand it over. She loses her home port and gains a hunter.' },
    { id: uid(), name: 'Across the Reach', summary: 'The crew follows her mother\'s trail from city to city while borrowing eats away at Nami. Kaito starts to help them.' },
    { id: uid(), name: 'The Drowning', summary: 'The Last Memory opens and the Synod moves to wake Lanternwake\'s leviathan. Nami gives up what she wanted most to stop it.' },
  ];
  const s = Series.create('Tidebound', {
    logline: 'In a drowned archipelago where memories wash ashore as glass, a salvager girl finds one that remembers the end of the world.',
    genre: ['Fantasy', 'Adventure', 'Mystery'], tone: 'Wistful, bright, with sudden dread', audience: 'Shonen / young adult',
    artStyle: 'soft cel shading, sea-glass color accents, expressive eyes, clean confident lineart',
    mangaStyle: 'black and white manga, fine screentones, heavy blacks for night scenes',
    animeStyle: 'anime key visual, cinematic backlight, watercolor backgrounds', coloring: 'teal, coral and pearl palette',
    negative: 'text, watermark, extra fingers, deformed hands',
    story: [
      'Lanternwake lives off the dead. When people drown, their memories harden into tideglass, and salvage divers like Nami Okora haul it up for the Tide Synod to buy and lock away. Nami dives with Goro and Kaede, and carries one blank shard: all that is left of her mother.',
      'In a wreck she finds a glass that sings. It is the Last Memory, a record of the day the old world sank, and Kaito Venn, a young warden, has orders to take it. Nami escapes by borrowing a dead sailor\'s skill with her bare hands, something only a trained glasswright should be able to do.',
      'On the run across the Pearl Reach, she learns the price: each borrowed memory costs one of her own. She keeps paying, because every shard brings her closer to her mother. Kaito follows, and what he sees in the Synod\'s vaults makes him doubt his orders.',
      'The Last Memory finally opens. The Drowning was no disaster. The Synod\'s founders woke a leviathan to win a war, then sealed every memory of it. Nami\'s mother found out, and emptied her own glass so nobody could read it.',
      'To stop the truth spreading, the Synod prepares to wake the leviathan beneath Lanternwake. Nami sings the city\'s dead back to sleep with it, giving up the memory of her mother\'s voice to do so. The Synod falls, the glass goes home to its families, and Kaito tells her the one thing she can no longer remember.',
    ].join('\n\n'),
    arcs,
  });
  const id = s.id, E = (t, n, d) => Entities.create(id, t, n, d);
  const world = E('world', 'Maremond', {
    summary: 'A planet-wide ocean dotted with island-cities built on the shells of sleeping leviathans. Memories crystallize into "tideglass" when people die at sea.',
    genre: ['High fantasy'], tone: 'Sunlit melancholy', era: 'Age of sail with clockwork and tideglass engines',
    powerSystem: 'Glasswrights tune tideglass to replay the memories inside it, borrowing the skills and emotions of the dead. Overuse erodes the user\'s own memories.',
    laws: [{ id: uid(), rule: 'Every borrowed memory costs one of your own', detail: 'The lost memory is random and permanent.' }, { id: uid(), rule: 'Leviathans must never wake', detail: 'A waking leviathan sinks its city.' }],
    palette: [{ hex: '#1f7a8c', name: 'deep teal' }, { hex: '#f4a582', name: 'coral' }, { hex: '#f6f1e9', name: 'pearl' }],
  });
  const reach = E('location', 'The Pearl Reach', { kind: 'Nation', world: world.id, summary: 'A league of twelve shell-cities ruled by the Tide Synod.', climate: 'Warm, monsoon storms', government: 'Theocratic council', pin: { x: 0.42, y: 0.4 } });
  const harbor = E('location', 'Lanternwake', { kind: 'City', world: world.id, parent: reach.id, summary: 'A salvage port on the back of a sleeping leviathan. Lantern-lit stilt streets climb the ridges of its shell.', climate: 'Humid, foggy mornings', architecture: 'Stilt houses of bleached driftwood, coral mortar, paper lanterns strung between masts', population: '40,000', pin: { x: 0.56, y: 0.58 } });
  const synod = E('faction', 'The Tide Synod', { kind: 'Order', summary: 'Priest-wardens who control the tideglass trade and keep the leviathans asleep.', base: reach.id, goals: 'Keep every memory of the Drowning sealed.', emblem: 'A closed eye over waves, silver on deep blue', palette: [{ hex: '#1c2541', name: 'synod blue' }, { hex: '#c0c5ce', name: 'silver' }],
    ranks: [{ id: 'highwarden1', name: 'High Warden', insignia: 'Three silver wave bars on the collar', duties: 'Commands the Synod and holds the sealed memories.' }, { id: 'warden00001', name: 'Warden', insignia: 'Two silver wave bars on the collar', duties: 'Seizes unlicensed tideglass.' }, { id: 'juniorward1', name: 'Junior Warden', insignia: 'One silver wave bar on the collar', duties: 'Serves under a warden.' }] });
  const coat = E('uniform', 'Warden coat', { occasion: 'On duty', factions: [synod.id], summary: 'Worn by every warden outside the temple.', description: 'Long deep-blue coat with silver wave embroidery along the hem, high collar, straight dark trousers, black boots', accessories: 'Bandolier of sealed glass vials', insignia: 'Silver closed eye over waves on the back', materials: 'Waxed wool, silver thread', palette: [{ hex: '#1c2541', name: 'deep blue' }, { hex: '#c0c5ce', name: 'silver' }] });
  E('uniform', 'High Warden regalia', { occasion: 'Ceremony', factions: [synod.id], ranks: ['highwarden1'], description: 'Floor-length white robe under a deep-blue mantle clasped with silver', accessories: 'Silver circlet with a closed eye', insignia: 'Closed eye over waves across the mantle', palette: [{ hex: '#f2f4f7', name: 'white' }, { hex: '#1c2541', name: 'deep blue' }] });
  const nami = E('character', 'Nami Okora', {
    epithet: 'The Glass Diver', role: 'Protagonist', species: 'Human', gender: 'Female', age: '16', status: 'Alive', origin: harbor.id, occupation: 'Salvage diver',
    summary: 'A fearless salvage diver who hears tideglass sing. She hides that she can borrow memories without a glasswright\'s tools.',
    height: '152 cm', build: 'Wiry, swimmer\'s shoulders', hair: 'Choppy shoulder-length teal hair, one braid with a glass bead', eyes: 'Large amber eyes', skin: 'Sun-browned', marks: 'Faint glass-like freckles on her left cheek that glow when she borrows a memory',
    palette: [{ part: 'Hair', hex: '#2bb3b1', name: 'Teal' }, { part: 'Eyes', hex: '#f2a541', name: 'Amber' }, { part: 'Skin', hex: '#c68f65', name: 'Sun-browned' }],
    outfits: [{ id: uid(), name: 'Diving gear', description: 'Patched sleeveless wetsuit, coral scarf, brass goggles on forehead, net satchel', colors: [{ hex: '#24323f', name: 'navy' }, { hex: '#e86f51', name: 'coral' }] }, { id: uid(), name: 'Festival yukata', description: 'Pearl-white yukata with wave patterns and a teal obi', unlock: { manga: 3 } }],
    abilities: [{ id: uid(), name: 'Echo Borrow', type: 'Skill', rank: 'B', description: 'Touches tideglass to borrow a dead person\'s skill for one minute.', visual: 'Her freckles glow aquamarine; ghostly afterimages of the memory\'s owner overlap her movements', limits: 'Costs one of her own memories', chant: 'Lend me your tide.' },
      { id: uid(), name: 'Undertow Sense', type: 'Sensory', rank: 'C', description: 'Hears the song of tideglass through water and stone.', visual: 'Rippling sound rings in the water around her ears' }],
    forms: [{ id: uid(), name: 'Drowned Choir', trigger: 'Holding the Last Memory', appearance: 'Hair turns translucent like sea-glass, eyes become white rings, water floats around her in slow spheres', effects: 'Borrows many memories at once', cost: 'Loses a year of memories', unlock: { manga: 12, anime: 10 } }],
    traits: ['Reckless', 'Warm', 'Curious', 'Stubborn'], goals: 'Find out why her mother\'s tideglass is blank.', fears: 'Forgetting her mother\'s voice', speech: 'Fast, casual, sailor slang; laughs at danger', catchphrases: ['Tide\'s turning!'],
    backstory: 'Raised by the salvage crews after her mother vanished at sea. She found a blank tideglass at nine and has carried it ever since.',
    voiceDesc: 'Bright, slightly husky teen voice, quick delivery, warm laugh', voiceSample: 'Tide\'s turning! Everybody grab a rope!',
  });
  const kai = E('character', 'Kaito Venn', {
    epithet: 'Synod Warden', role: 'Rival', species: 'Human', gender: 'Male', age: '18', status: 'Alive', origin: reach.id, affiliation: [synod.id], standing: { [synod.id]: 'juniorward1' }, uniforms: [coat.id], dress: coat.id, occupation: 'Junior warden',
    summary: 'A disciplined warden sent to retrieve the memory Nami found. Secretly doubts the Synod.',
    height: '178 cm', build: 'Lean, upright posture', hair: 'Neat silver-black undercut', eyes: 'Grey-blue, narrow', marks: 'Synod eye tattoo on the back of his right hand',
    palette: [{ part: 'Hair', hex: '#c0c5ce', name: 'Silver' }, { part: 'Eyes', hex: '#6f8aa6', name: 'Grey-blue' }, { part: 'Skin', hex: '#f6dcc8', name: 'Fair' }],
    abilities: [{ id: uid(), name: 'Seal Script', type: 'Defensive', rank: 'A', description: 'Writes glowing glyphs in the air that freeze tideglass and the people using it.', visual: 'Silver calligraphy strokes hang in the air and lock into a circle', limits: 'Needs line of sight' }],
    traits: ['Disciplined', 'Proud', 'Secretly kind'], speech: 'Formal, clipped, never uses contractions', goals: 'Earn the rank of High Warden', fears: 'That the Synod is lying',
    voiceDesc: 'Calm low tenor, precise diction',
  });
  const { goro, kaede } = addCrew(id, { harbor, nami });
  const namiNow = Entities.get(nami.id).data; // already holds the crew's linked relationships
  Entities.update(nami.id, { data: { ...namiNow, relations: [...(namiNow.relations || []), { id: uid(), target: kai.id, is: 'Rival', detail: 'He wants her glass; she thinks he is a stuck-up bell-ringer' }] } });
  Entities.update(kai.id, { data: { ...kai.data, relations: [{ id: uid(), target: nami.id, is: 'Rival', detail: 'Ordered to take the Last Memory from her' }] } });
  E('item', 'The Last Memory', { kind: 'Relic', owner: nami.id, summary: 'A tideglass shard that holds the memory of the Drowning, the day the old world sank.', appearance: 'Thumb-sized shard of clouded glass that turns clear and black when warm', powers: 'Shows the Drowning to whoever holds it' });
  E('map', 'Maremond', { world: world.id, procedural: { seed: 7, sea: 0.56, style: 'parchment' } });
  const cast = (c, extra = {}) => ({ id: c.id, ...extra });
  const script = { scenes: [
    { id: uid(), heading: 'Lanternwake harbor', location: harbor.id, time: 'Dawn', summary: 'The city wakes; Nami dives.', beats: [
      { id: uid(), kind: 'caption', text: 'Everyone who dies at sea leaves something behind.' },
      { id: uid(), kind: 'action', text: 'Lanternwake at dawn on the back of a colossal sleeping leviathan. Fishing boats slip out of the harbor.' },
      { id: uid(), kind: 'line', speaker: nami.id, text: 'Tide\'s turning! I\'m going in!', direction: 'excited, shouting over wind' },
      { id: uid(), kind: 'line', speaker: goro.id, text: 'Ha! Bring me back something shiny, kid!', direction: 'booming, from the wheel' },
    ] },
    { id: uid(), heading: 'The wreck', time: 'Day', summary: 'She finds a shard that sings.', beats: [
      { id: uid(), kind: 'action', text: 'Underwater, Nami swims toward a sunken galleon lit by drifting glowing glass.' },
      { id: uid(), kind: 'sfx', text: 'fwoosh' },
      { id: uid(), kind: 'thought', speaker: nami.id, text: 'It\'s… singing?' },
    ] },
    { id: uid(), heading: 'Salvage boat deck', location: harbor.id, time: 'Day', summary: 'Kaito demands the glass.', beats: [
      { id: uid(), kind: 'action', text: 'A tall warden in a blue coat waits on deck with his hand out.' },
      { id: uid(), kind: 'line', speaker: kai.id, text: 'By order of the Synod, that glass belongs to us.', direction: 'cold, formal' },
      { id: uid(), kind: 'action', text: 'Kaede steps between them, both hands resting on her swords.' },
      { id: uid(), kind: 'line', speaker: kaede.id, text: 'Too slow. She\'s with us.', direction: 'dry, amused' },
      { id: uid(), kind: 'line', speaker: goro.id, text: 'Ha! Is that all?', direction: 'laughing' },
    ] },
  ] };
  const ch1 = E('chapter', 'The Glass That Sang', {
    number: 1, status: 'Thumbnails', format: 'studio', script, stages: {}, synopsis: 'Nami dives a wreck and finds a singing tideglass. Kaito arrives to confiscate it; she borrows a dead sailor\'s skill to escape.', arc: arcs[0].id, hook: 'The glass sings again, in her mother\'s voice.', cast: [nami.id, kai.id, goro.id, kaede.id],
    moments: ['Lanternwake wakes on the leviathan\'s back and Nami dives.', 'Inside the wreck, a shard of tideglass sings to her.', 'Kaito demands the glass on deck, and the crew steps in.', 'Nami borrows a dead sailor\'s skill and gets away.'],
    pages: [
      { id: uid(), layout: 'splash', panels: [{ id: uid(), shot: 'Extreme wide', angle: "Bird's eye", action: 'Lanternwake at dawn on the back of a colossal sleeping leviathan, fishing boats leaving the harbor', location: harbor.id, time: 'Dawn', dialogue: [{ id: uid(), kind: 'caption', text: 'Everyone who dies at sea leaves something behind.' }], cast: [] }] },
      { id: uid(), layout: '4', panels: [
        { id: uid(), shot: 'Medium', angle: 'Eye level', action: 'Nami pulls her goggles down at the edge of a salvage boat, grinning', cast: [cast(nami, { outfit: 'Diving gear' })], location: harbor.id, dialogue: [{ id: uid(), speaker: nami.id, kind: 'speech', text: 'Tide\'s turning! I\'m going in!' }] },
        { id: uid(), shot: 'Wide', angle: 'Low angle', action: 'Underwater, Nami swims toward a sunken galleon lit by drifting glowing glass', cast: [cast(nami, { outfit: 'Diving gear' })], dialogue: [{ id: uid(), kind: 'sfx', text: 'fwoosh' }] },
        { id: uid(), shot: 'Close-up', angle: 'Eye level', action: 'Her hand touches a shard of clouded tideglass that begins to sing', cast: [cast(nami, { abilities: ['Undertow Sense'] })], dialogue: [{ id: uid(), speaker: nami.id, kind: 'thought', text: 'It\'s… singing?' }] },
        { id: uid(), shot: 'Full', angle: 'High angle', action: 'Back on deck, a tall warden in a blue coat waits with his hand out', cast: [cast(kai, { outfit: 'Warden coat' }), cast(nami)], location: harbor.id, dialogue: [{ id: uid(), speaker: kai.id, kind: 'speech', text: 'By order of the Synod, that glass belongs to us.' }] },
      ] },
    ],
  });
  const ep1 = E('episode', 'The Glass That Sang', { number: 1, status: 'Script', format: 'limited', script, adapts: [ch1.id], synopsis: 'Adapts chapter 1 with an extended cold open of Lanternwake waking up.', arc: arcs[0].id, hook: 'The glass sings again, in her mother\'s voice.', cast: [nami.id, kai.id, goro.id, kaede.id], scenes: [
    { id: uid(), location: harbor.id, time: 'Dawn', mood: 'Hopeful', summary: 'Cold open on the harbor', shots: [
      { id: uid(), shot: 'Extreme wide', angle: "Bird's eye", move: 'Crane', duration: 6, action: 'Camera descends over the leviathan city as lanterns go out one by one', cast: [], dialogue: [] },
      { id: uid(), shot: 'Medium', angle: 'Eye level', move: 'Push in', duration: 3, action: 'Nami snaps her goggles down and dives', cast: [cast(nami, { outfit: 'Diving gear' })], dialogue: [{ id: uid(), speaker: nami.id, text: 'Tide\'s turning! I\'m going in!', direction: 'excited, shouting over wind' }] },
      { id: uid(), shot: 'Medium', angle: 'Low angle', move: 'Static', duration: 3, action: 'Goro roars with laughter at the wheel, ponytail whipping in the wind', cast: [cast(goro, { outfit: 'Crew vest' })], dialogue: [{ id: uid(), speaker: goro.id, text: 'Ha! Bring me back something shiny, kid!', direction: 'booming' }] },
    ] },
    { id: uid(), location: harbor.id, time: 'Day', mood: 'Tense', summary: 'Standoff on deck', shots: [
      { id: uid(), shot: 'Full', angle: 'High angle', move: 'Pan', duration: 4, action: 'Kaito waits on deck with his hand out', cast: [cast(kai, { outfit: 'Warden coat' }), cast(nami)], dialogue: [{ id: uid(), speaker: kai.id, text: 'By order of the Synod, that glass belongs to us.', direction: 'cold, formal' }] },
      { id: uid(), shot: 'Medium', angle: 'Eye level', move: 'Push in', duration: 3, action: 'Kaede steps between them, hands on both swords', cast: [cast(kaede, { outfit: 'Crew wrap' }), cast(kai)], dialogue: [{ id: uid(), speaker: kaede.id, text: 'Too slow. She\'s with us.', direction: 'dry, amused' }] },
      { id: uid(), shot: 'Wide', angle: 'Low angle', move: 'Static', duration: 3, action: 'Goro lands on deck behind Kaito, grinning, hand on his sword', cast: [cast(goro, { outfit: 'Crew vest' }), cast(kai)], dialogue: [{ id: uid(), speaker: goro.id, text: 'Ha! Is that all?', direction: 'laughing' }] },
    ] },
  ] });
  // Script and storyboard approved, so the sample opens at production.
  for (const e of [ch1, ep1]) {
    let cur = Entities.get(e.id);
    cur = { ...cur, data: { ...cur.data, stages: approve(cur, 'script') } };
    cur = { ...cur, data: { ...cur.data, stages: builtFrom(cur) } };
    const shots = cur.data.scenes?.[0]?.shots || [];
    const cues = shots.length ? [
      { id: uid(), kind: 'music', label: 'Lanternwake theme', at: shots[0].id, offset: 0, duration: 12, prompt: 'Gentle orchestral dawn theme, celesta and strings, 72 bpm, hopeful swell', volume: 0.6 },
      { id: uid(), kind: 'ambience', label: 'Harbor morning', at: shots[0].id, offset: 0, duration: 9, prompt: 'Harbor at dawn, gulls, creaking wood, soft waves', volume: 0.5 },
      { id: uid(), kind: 'sfx', label: 'Dive splash', at: shots[1].id, offset: 2.4, duration: 1.5, prompt: 'Body diving into calm sea water, close splash', volume: 0.9 },
    ] : undefined;
    cur = { ...cur, data: { ...cur.data, ...(cues ? { cues } : {}) } };
    Entities.update(e.id, { data: { ...cur.data, stages: approve(cur, 'board') } }, { source: 'seed' });
  }
  Settings.set(`sample.crew.${id}`, true);
  return Series.get(id);
}
