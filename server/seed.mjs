import { approve, builtFrom } from '../shared/director.js';
import { Series, Entities, uid } from './db.mjs';

// An original sample series so a new user sees a living studio, not an empty form.
export function seed() {
  const s = Series.create('Tidebound', {
    logline: 'In a drowned archipelago where memories wash ashore as glass, a salvager girl finds one that remembers the end of the world.',
    genre: ['Fantasy', 'Adventure', 'Mystery'], tone: 'Wistful, bright, with sudden dread', audience: 'Shonen / young adult',
    artStyle: 'soft cel shading, sea-glass color accents, expressive eyes, clean confident lineart',
    mangaStyle: 'black and white manga, fine screentones, heavy blacks for night scenes',
    animeStyle: 'anime key visual, cinematic backlight, watercolor backgrounds', coloring: 'teal, coral and pearl palette',
    negative: 'text, watermark, extra fingers, deformed hands',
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
  const synod = E('faction', 'The Tide Synod', { kind: 'Order', summary: 'Priest-wardens who control the tideglass trade and keep the leviathans asleep.', base: reach.id, goals: 'Keep every memory of the Drowning sealed.', emblem: 'A closed eye over waves, silver on deep blue' });
  const nami = E('character', 'Nami Okora', {
    epithet: 'The Glass Diver', role: 'Protagonist', species: 'Human', gender: 'Female', age: '16', status: 'Alive', origin: harbor.id, occupation: 'Salvage diver',
    summary: 'A fearless salvage diver who hears tideglass sing. She hides that she can borrow memories without a glasswright\'s tools.',
    height: '152 cm', build: 'Wiry, swimmer\'s shoulders', hair: 'Choppy shoulder-length teal hair, one braid with a glass bead', eyes: 'Large amber eyes', skin: 'Sun-browned', marks: 'Faint glass-like freckles on her left cheek that glow when she borrows a memory',
    palette: [{ hex: '#2bb3b1', name: 'teal hair' }, { hex: '#f2a541', name: 'amber eyes' }, { hex: '#e86f51', name: 'coral scarf' }],
    outfits: [{ id: uid(), name: 'Diving gear', description: 'Patched sleeveless wetsuit, coral scarf, brass goggles on forehead, net satchel', colors: [{ hex: '#24323f', name: 'navy' }, { hex: '#e86f51', name: 'coral' }] }, { id: uid(), name: 'Festival yukata', description: 'Pearl-white yukata with wave patterns and a teal obi', unlock: { manga: 3 } }],
    abilities: [{ id: uid(), name: 'Echo Borrow', type: 'Skill', rank: 'B', description: 'Touches tideglass to borrow a dead person\'s skill for one minute.', visual: 'Her freckles glow aquamarine; ghostly afterimages of the memory\'s owner overlap her movements', limits: 'Costs one of her own memories', chant: 'Lend me your tide.' },
      { id: uid(), name: 'Undertow Sense', type: 'Sensory', rank: 'C', description: 'Hears the song of tideglass through water and stone.', visual: 'Rippling sound rings in the water around her ears' }],
    forms: [{ id: uid(), name: 'Drowned Choir', trigger: 'Holding the Last Memory', appearance: 'Hair turns translucent like sea-glass, eyes become white rings, water floats around her in slow spheres', effects: 'Borrows many memories at once', cost: 'Loses a year of memories', unlock: { manga: 12, anime: 10 } }],
    traits: ['Reckless', 'Warm', 'Curious', 'Stubborn'], goals: 'Find out why her mother\'s tideglass is blank.', fears: 'Forgetting her mother\'s voice', speech: 'Fast, casual, sailor slang; laughs at danger', catchphrases: ['Tide\'s turning!'],
    backstory: 'Raised by the salvage crews after her mother vanished at sea. She found a blank tideglass at nine and has carried it ever since.',
    voiceDesc: 'Bright, slightly husky teen voice, quick delivery, warm laugh', voiceSample: 'Tide\'s turning! Everybody grab a rope!',
  });
  const kai = E('character', 'Kaito Venn', {
    epithet: 'Synod Warden', role: 'Rival', species: 'Human', gender: 'Male', age: '18', status: 'Alive', origin: reach.id, affiliation: [synod.id], occupation: 'Junior warden',
    summary: 'A disciplined warden sent to retrieve the memory Nami found. Secretly doubts the Synod.',
    height: '178 cm', build: 'Lean, upright posture', hair: 'Neat silver-black undercut', eyes: 'Grey-blue, narrow', marks: 'Synod eye tattoo on the back of his right hand',
    palette: [{ hex: '#1c2541', name: 'synod blue' }, { hex: '#c0c5ce', name: 'silver' }],
    outfits: [{ id: uid(), name: 'Warden coat', description: 'Long deep-blue coat with silver wave embroidery, high collar, sealed glass vials on a bandolier' }],
    abilities: [{ id: uid(), name: 'Seal Script', type: 'Defensive', rank: 'A', description: 'Writes glowing glyphs in the air that freeze tideglass and the people using it.', visual: 'Silver calligraphy strokes hang in the air and lock into a circle', limits: 'Needs line of sight' }],
    traits: ['Disciplined', 'Proud', 'Secretly kind'], speech: 'Formal, clipped, never uses contractions', goals: 'Earn the rank of High Warden', fears: 'That the Synod is lying',
    voiceDesc: 'Calm low tenor, precise diction',
  });
  Entities.update(nami.id, { data: { ...nami.data, relations: [{ id: uid(), target: kai.id, kind: 'Rival', detail: 'He wants her glass; she thinks he is a stuck-up bell-ringer' }] } });
  Entities.update(kai.id, { data: { ...kai.data, relations: [{ id: uid(), target: nami.id, kind: 'Rival', detail: 'Ordered to take the Last Memory from her' }] } });
  E('item', 'The Last Memory', { kind: 'Relic', owner: nami.id, summary: 'A tideglass shard that holds the memory of the Drowning, the day the old world sank.', appearance: 'Thumb-sized shard of clouded glass that turns clear and black when warm', powers: 'Shows the Drowning to whoever holds it' });
  E('map', 'Maremond', { world: world.id, procedural: { seed: 7, sea: 0.56, style: 'parchment' } });
  const cast = (c, extra = {}) => ({ id: c.id, ...extra });
  const script = { scenes: [
    { id: uid(), heading: 'Lanternwake harbor', location: harbor.id, time: 'Dawn', summary: 'The city wakes; Nami dives.', beats: [
      { id: uid(), kind: 'caption', text: 'Everyone who dies at sea leaves something behind.' },
      { id: uid(), kind: 'action', text: 'Lanternwake at dawn on the back of a colossal sleeping leviathan. Fishing boats slip out of the harbor.' },
      { id: uid(), kind: 'line', speaker: nami.id, text: 'Tide\'s turning! I\'m going in!', direction: 'excited, shouting over wind' },
    ] },
    { id: uid(), heading: 'The wreck', time: 'Day', summary: 'She finds a shard that sings.', beats: [
      { id: uid(), kind: 'action', text: 'Underwater, Nami swims toward a sunken galleon lit by drifting glowing glass.' },
      { id: uid(), kind: 'sfx', text: 'fwoosh' },
      { id: uid(), kind: 'thought', speaker: nami.id, text: 'It\'s… singing?' },
    ] },
    { id: uid(), heading: 'Salvage boat deck', location: harbor.id, time: 'Day', summary: 'Kaito demands the glass.', beats: [
      { id: uid(), kind: 'action', text: 'A tall warden in a blue coat waits on deck with his hand out.' },
      { id: uid(), kind: 'line', speaker: kai.id, text: 'By order of the Synod, that glass belongs to us.', direction: 'cold, formal' },
    ] },
  ] };
  const ch1 = E('chapter', 'The Glass That Sang', {
    number: 1, status: 'Thumbnails', format: 'studio', script, stages: {}, synopsis: 'Nami dives a wreck and finds a singing tideglass. Kaito arrives to confiscate it; she borrows a dead sailor\'s skill to escape.',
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
  const ep1 = E('episode', 'The Glass That Sang', { number: 1, status: 'Script', format: 'limited', script, adapts: [ch1.id], synopsis: 'Adapts chapter 1 with an extended cold open of Lanternwake waking up.', scenes: [
    { id: uid(), location: harbor.id, time: 'Dawn', mood: 'Hopeful', summary: 'Cold open on the harbor', shots: [
      { id: uid(), shot: 'Extreme wide', angle: "Bird's eye", move: 'Crane', duration: 6, action: 'Camera descends over the leviathan city as lanterns go out one by one', cast: [], dialogue: [] },
      { id: uid(), shot: 'Medium', angle: 'Eye level', move: 'Push in', duration: 3, action: 'Nami snaps her goggles down and dives', cast: [cast(nami, { outfit: 'Diving gear' })], dialogue: [{ id: uid(), speaker: nami.id, text: 'Tide\'s turning! I\'m going in!', direction: 'excited, shouting over wind' }] },
    ] },
  ] });
  // Script and storyboard approved, so the sample opens at production.
  for (const e of [ch1, ep1]) {
    let cur = Entities.get(e.id);
    cur = { ...cur, data: { ...cur.data, stages: approve(cur, 'script') } };
    cur = { ...cur, data: { ...cur.data, stages: builtFrom(cur) } };
    const shots = cur.data.scenes?.[0]?.shots || [];
    const cues = shots.length ? [
      { id: uid(), kind: 'music', label: 'Lanternwake theme', at: shots[0].id, offset: 0, duration: 9, prompt: 'Gentle orchestral dawn theme, celesta and strings, 72 bpm, hopeful swell', volume: 0.6 },
      { id: uid(), kind: 'ambience', label: 'Harbor morning', at: shots[0].id, offset: 0, duration: 9, prompt: 'Harbor at dawn, gulls, creaking wood, soft waves', volume: 0.5 },
      { id: uid(), kind: 'sfx', label: 'Dive splash', at: shots[1].id, offset: 2.4, duration: 1.5, prompt: 'Body diving into calm sea water, close splash', volume: 0.9 },
    ] : undefined;
    cur = { ...cur, data: { ...cur.data, ...(cues ? { cues } : {}) } };
    Entities.update(e.id, { data: { ...cur.data, stages: approve(cur, 'board') } }, { source: 'seed' });
  }
  return Series.get(id);
}
