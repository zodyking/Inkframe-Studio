// What the demo studio replies to each request of the app. It reads the request the way a model would: what kind of
// work it is, whom it is about and which fields it asks for. The content comes from the example series and story.mjs.
import * as S from './story.mjs';
import { extraLabel, isExtra } from '../shared/filler.js';

const low = (s) => String(s ?? '').trim().toLowerCase();
const has = (v) => v != null && v !== '' && !(Array.isArray(v) && !v.length);
const MEDIA = new Set(['id', 'of', 'asset', 'image', 'images', 'video', 'audio', 'views', 'crest', 'takes', 'plate', 'spoken', 'final', 'drawn', 'unlock', 'stages', 'growth']);

// exists(type, name): whether the open project already has that record. It changes as the project grows.
export function makeAnswers(sample, { exists = () => true } = {}) {
  const g = Object.fromEntries(sample.all.map((e) => [e.id, e])), of = (t) => sample.all.filter((e) => e.type === t);
  const rec = (name, type) => sample.all.find((e) => low(e.name) === low(name) && (!type || e.type === type));
  const chapter = of('chapter')[0], episode = of('episode')[0], stats = of('param').sort((a, b) => a.data.order - b.data.order), d = sample.series.data;
  const nameOf = (v) => (isExtra(v) ? extraLabel(v) : g[v]?.name || v);
  // Records by name instead of by id, and nothing that only the app keeps.
  const words = (v) => {
    if (typeof v === 'string') return nameOf(v);
    if (Array.isArray(v)) return v.map(words);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).filter(([k]) => !MEDIA.has(k)).map(([k, x]) => [g[k]?.name || k, k === 'cast' && Array.isArray(x) ? x.map((c) => (c?.id ? { name: nameOf(c.id), ...(c.outfit ? { outfit: c.outfit } : {}), ...(c.holds ? { holds: c.holds } : {}) } : nameOf(c))) : words(x)]));
  };
  // Until somebody makes Kohaku, he is only a boy with a wrench.
  const known = (x) => (exists('character', 'Kohaku Inaba') ? x : JSON.parse(JSON.stringify(x).replaceAll('Kohaku Inaba', 'Boy with a wrench').replaceAll('Kohaku', 'The boy with a wrench')));
  const keysOf = (sys) => [...sys.split('Shape:').at(-1).matchAll(/^\s*\{?"(\w+)": (.*?),?\}?$/gm)].map(([, k, spec]) => [k, spec]);
  const faceOf = (name) => S.FACES.find((f) => low(f.name) === low(name));
  const COLORS = ['Hair', 'Eyes', 'Skin'];
  const faceFields = (f) => { const { outfit, palette, ...rest } = f.look; return { ...rest, palette: palette.map((hex, i) => ({ part: COLORS[i], hex, name: ['hair', 'eyes', 'skin'].map((k) => low(rest[k]).split(/[ ,]/)[0])[i] })), outfits: [{ name: outfit[0], description: outfit[1] }] }; };

  // Fields of one record. Somebody the demo has never heard of gets plain, true-for-anybody answers.
  const PLAIN = { summary: 'Known by everybody on this street, and by nobody beyond it.', concept: 'Somebody with a job to do and an hour to do it in.', hair: 'Dark brown, tied back', eyes: 'Brown', skin: 'Light tan', build: 'Lean', face: 'Open, tired', height: '168 cm', species: 'Human', status: 'Alive', age: '28', occupation: 'Lamp trimmer', epithet: 'The Late Shift', goals: 'A quiet night', fears: 'A stopped clock', speech: 'Plain, unhurried', backstory: 'Born under the bell of the Hare, and never far from it since.', fighting: 'Keeps a distance and waits for the hour to turn.', voiceDesc: 'Low and even, with a small pause before anything important', climate: 'Windy, mild', culture: 'People greet each other with the hour.', history: 'Older than the Clock, and proud of it.', appearance: 'Dark timber, worn brass and lantern light', description: 'Used every day and mended often.', effect: 'It works for one hour.', limits: 'Useless outside its hour', visual: 'A thin ring of warm light', body: 'People tell it differently on every terrace.' };
  const fields = (name, type, sys) => {
    const e = rec(name, type) || (type && sample.all.find((x) => x.type === type && low(name).includes(low(x.name)))), face = faceOf(name), from = e ? words(e.data) : face ? { ...PLAIN, ...faceFields(face) } : null, out = {};
    for (const [k, spec] of keysOf(sys)) {
      if (from && has(from[k])) { out[k] = from[k]; continue; }
      if (e) { out[k] = /^\[/.test(spec) ? [] : ''; continue; }
      if (/"part"/.test(spec)) out[k] = [['Hair', '#4a3428', 'brown'], ['Eyes', '#6b4a35', 'brown'], ['Skin', '#e0b48f', 'light tan']].map(([part, hex, n]) => ({ part, hex, name: n }));
      else if (/"hex"/.test(spec)) out[k] = [{ hex: '#b0803a', name: 'brass' }, { hex: '#2f3f73', name: 'indigo' }];
      else if (/^\[\{/.test(spec)) out[k] = k === 'outfits' ? [{ name: 'Work clothes', description: 'Dark indigo jacket, grey trousers, a brass lamp at the belt' }] : [];
      else if (/^\[/.test(spec)) out[k] = k === 'traits' ? ['Patient', 'Curious'] : k === 'likes' ? ['Warm tea'] : [];
      else if (/^one of /.test(spec)) out[k] = PLAIN[k] || spec.slice(7).split('|')[0].replace(/\W+$/, '');
      else out[k] = /^name of/.test(spec) ? '' : PLAIN[k] || '';
    }
    return out;
  };

  // ---------- The plan of the first chapter ----------
  const plan = () => {
    const c = chapter.data, lead = (name, gift = '') => { const e = rec(name, 'character'), x = e.data; return { name, role: x.role, gender: x.gender, age: x.age, nation: nameOf(x.origin), group: nameOf(x.affiliation[0]), concept: `${x.concept}. ${x.summary}`, gift, change: '' }; };
    const place = (name, more = {}) => { const e = rec(name, 'location'); return { name, kind: e.data.kind, summary: e.data.summary, x: e.data.pin.x, y: e.data.pin.y, ...more }; };
    const thing = (type, name, more = {}) => { const e = rec(name, type); return { name, kind: e.data.kind, summary: e.data.summary, ...more }; };
    const land = (name, color, places = [], kind = 'Region') => ({ ...place(name), kind, color, climate: rec(name).data.climate, government: rec(name).data.government, culture: rec(name).data.culture || '', places });
    return {
      title: sample.series.name, logline: d.logline, genre: d.genre, tone: 'Fast, warm and wry', audience: 'Shonen', powered: 'common',
      world: { name: 'The Twelve Provinces', ...Object.fromEntries(['summary', 'era', 'powerSystem'].map((k) => [k, of('world')[0].data[k]])) }, map: { shape: 'continent', climate: 'temperate', style: 'parchment' },
      nations: [land('Tokinoma', '#e8a33d', [place('Tokiwa'), place('The Great Clock')], 'Nation'), land('Akane Ridge', '#c8553d'), land('Yoiyama', '#5b3f8c'), land('Hibari Valley', '#5f9b6a')],
      groups: [['The Keepers', 'Tokinoma', 'Gaku Tendo'], ['Swallow Post', 'Hibari Valley', ''], ['House of Dusk', 'Akane Ridge', ''], ['House of Midnight', 'Yoiyama', '']].map(([n, nation, leader]) => thing('faction', n, { nation, leader })),
      powers: [['Hour arts', ''], ['Echo Cut', 'House of Dusk'], ['Hush', 'House of Midnight'], ['The Thirteenth Hour', '']].map(([n, group]) => thing('power', n, { group })),
      items: [['The Red Tube', 'Suzu Amagiri'], ['Braid Bell', 'Suzu Amagiri'], ['Yunagi', 'Ritsu Kagura'], ['The Minute Hand', 'Oboro Tsukuda'], ['Dusk Clapper', '']].map(([n, owner]) => thing('item', n, { owner, special: '' })),
      creatures: of('creature').map((e) => thing('creature', e.name)), lore: ['The Round', 'The Counting Rhyme', 'Telling the Hour'].map((n) => ({ name: n, category: rec(n).data.category, summary: rec(n).data.summary })),
      cast: [lead('Suzu Amagiri', 'She moves in a thirteenth hour that belongs to nobody.'), lead('Ritsu Kagura', 'Every cut lands again one heartbeat later.'), lead('Oboro Tsukuda', 'He takes the sound out of a room.'), lead('Gaku Tendo')],
      recurring: S.FACES.map(({ look, ...f }) => f), extras: S.EXTRAS,
      story: { opening: 'Suzu carries a sealed letter into the Great Clock and is hunted as a thief.', turn: 'Midnight strikes thirteen, and only she can move. The letter is in her own handwriting.', ending: 'With one mark left she lets the morning come, and writes to the girl she used to be.' },
      first: { title: chapter.name, summary: c.synopsis, moments: c.moments, hook: c.hook, cast: ['Suzu Amagiri', 'Ritsu Kagura', 'Oboro Tsukuda', 'Gaku Tendo', 'Jinbei Hoshina', 'Tamaki Orihara'] },
    };
  };
  const talk = (list, sys) => {
    const at = +(sys.match(/You have asked (\d+)/)?.[1] || 1) - 1, [decides, reply, question, choices, settled, brief] = list[Math.min(at, list.length - 1)];
    // Answers in another order, or a question skipped, still end the talk with everything settled.
    const all = Object.assign({}, ...list.slice(0, at + 1).map((t) => t[4]));
    return { decides, reply, question, choices, settled: at >= list.length - 1 ? all : { ...all, ...settled }, brief };
  };
  const person = () => {
    const e = rec('Shiori Nagatsuka'), x = words(e.data);
    return { name: e.name, names: ['Yukari Nagatsuka', 'Mizuho Kurosawa'], role: x.role, gender: x.gender, age: x.age, affiliation: x.affiliation[0], origin: x.origin, rank: 'Keeper of Midnight', concept: `${x.concept}. ${x.summary}`, want: 'To stop the Great Clock at midnight, so that nobody is ever lost again.', flaw: 'She never asks what other people would lose.', past: x.backstory, height: '168 cm', build: x.build, face: x.face, hair: x.hair, eyes: x.eyes, skin: x.skin, marks: x.marks, look: 'Two gold clock hands in silver hair, stopped at five to twelve.', wear: x.outfits[0].description, way: 'She stays seated and lets the silence do the work. Slow to rise if somebody gets close.', abilities: x.abilities.map(({ rank, ...a }) => a), gear: [], stats: x.stats, gifts: [{ name: 'Hush', state: 'awake', stage: 'Full Hush', how: 'The morning her daughter died' }], exceptions: [], relations: [{ target: 'Oboro Tsukuda', is: x.relations[0]?.is || 'Guardian' }] };
  };

  // ---------- Script, pages, shots ----------
  const unit = (usr, type) => (/^(Chapter|Episode) 1:/m.test(usr) ? (type === 'episode' ? episode : chapter) : null);
  const PAGES = [[0, 2], [2, 4], [4, 10], [10, 14], [14, 17], [17, 20]];
  const script = (e, i) => words(e.data.script.scenes[i]);
  const castIn = (s) => [...new Set((s.beats || []).map((b) => b.speaker).filter((n) => rec(n, 'character')))];
  const sceneNo = (sys) => +(sys.match(/This is scene (\d+) of/)?.[1] || 1) - 1;
  const typed = (sys, usr) => (/an? anime (series|director)|anime series director|ANIME/i.test(sys) || /^Episode \d/m.test(usr) ? 'episode' : 'chapter');
  // A new scene nobody prepared: short, harmless and true to the brief.
  const loose = (usr) => { const who = of('character').filter((c) => usr.includes(c.name) && exists('character', c.name)).slice(0, 2).map((c) => c.name); return { heading: 'Under the clock', location: 'Tokiwa', time: 'Night', summary: 'A short talk before the next bell.', cast: who, pages: 2, minutes: 1, beats: [{ kind: 'action', text: `${who[0] || 'Somebody'} waits below the Great Clock and listens to it.` }, ...(who[0] ? [{ kind: 'line', speaker: who[0], text: 'We have until the next bell.' }] : [])] }; };

  // Scenes as code: everybody in a loose row, every camera on whoever the shot is about.
  const blocking = (usr) => {
    const people = [...(usr.match(/^PEOPLE: (.*)$/m)?.[1] || '').matchAll(/"([^"]+)"/g)].map((m) => m[1]), set = usr.match(/stage around them:\n([\s\S]*?)\n\n/)?.[1], out = [set || 'platform "Floor" at 0 0 size 24 0.2 24 up -0.2\nwall "Far wall" at 0 -9 size 18 6 0.3\nbox "Gear housing" at 6 -5 size 2 2.4 2'];
    const still = /^PANELS:/m.test(usr), rows = [...usr.matchAll(/^(shot|panel) (\S+)(?: \(([^)]*)\))?: (.*)$/gm)], at = (i) => (i - (people.length - 1) / 2) * 1.8;
    people.forEach((n, i) => out.push(`\nperson "${n}"\n  0 at ${at(i).toFixed(2)} ${(i % 2 ? -0.6 : 0).toFixed(1)} faces ${people.length > 1 ? `"${people[i ? i - 1 : 1]}"` : 'ahead'}`));
    rows.forEach(([, word, label, , text], i) => {
      const seen = (text.match(/In frame: ([^.]*)/)?.[1] || '').split(', ').filter((n) => people.includes(n)), who = seen[0], n = who ? people.indexOf(who) : 0, side = i % 2 ? 1 : -1, tight = /^(Extreme close|Close|Insert)/i.test(text), wide = /^(Extreme wide|Wide|Full)/i.test(text) || seen.length > 1, far = tight ? 1 : wide ? 6 : 2.4;
      const x = seen.length ? seen.reduce((a, s) => a + at(people.indexOf(s)), 0) / seen.length : 0, z = far * 0.9, dx = side * far * 0.45;
      out.push(`\n${word} ${label}${i || !still ? '' : ' from 0'} lens ${tight ? 50 : wide ? 28 : 40}\n  0 at ${(x + dx).toFixed(2)} ${(z + (n % 2 ? -0.6 : 0)).toFixed(2)} up ${/Low angle/.test(text) ? 0.6 : /High angle/.test(text) ? 2.8 : 1.45} look ${who && seen.length === 1 ? `"${who}"${tight ? '' : ' chest'}` : `${x.toFixed(2)} 0 up 1.1`}`);
    });
    return out.join('\n');
  };

  const near = (usr) => usr.match(/^## (.+?)(?: "[^"]*")? \(([^)]+)\)$/m);
  const TYPE = { Character: 'character', Faction: 'faction', Affiliation: 'faction', Group: 'faction', Power: 'power', Item: 'item', Creature: 'creature', Lore: 'lore', Location: 'location', World: 'world', Uniform: 'uniform' };

  // [what the request is, how to know it, the reply]
  const RULES = [
    ['talk', /first meeting with an author/, (sys) => talk(S.TALK, sys)],
    ['person talk', /helping the author invent ONE/, (sys) => { const t = talk(S.MEET.map((m) => [...m, {}]), sys), wear = /^- wear:/m.test(sys); if (!wear) delete t.settled.wear; delete t.brief; return { ...t, group: 'House of Midnight', rank: 'Keeper of Midnight', age: '46' }; }],
    ['clothes', /you settle ONE thing: what they wear/, () => ({ wears: 'own', uniform: '', how: S.MEET.at(-1)[4].wear, ideas: [] })],
    ['person page', /put ONE new character on a page/, person],
    ['plan', /plan everything the FIRST/, plan],
    ['consult', /one open choice/, (_, usr) => ({ question: /^Next part: the full profiles/.test(usr) ? S.CONSULT : null })],
    ['recap', /Tell it back to them/, () => S.RECAP],
    ['style', /You are the art director of an anime and manga studio/, () => ({ ...S.LOOK, artStyle: d.artStyle, coloring: d.coloring, mangaStyle: d.mangaStyle, animeStyle: d.animeStyle })],
    ['lettering', (sys, usr) => /^Read the lettering/.test(usr), () => ({ text: 'THIRTEENTH BELL' })],
    ['title', /logo designer of a manga publisher/, () => ({ idea: 'The letters are brass clockwork, and a bell hangs where the I would be.' })],
    ['cover', /art director of a manga publisher/, () => ({ idea: 'Suzu leaps across the glowing clock face while everything around her hangs still.', logo: 'bottom' })],
    ['story', /Write the story script|Revise the story script/, () => ({ logline: d.logline, genre: d.genre, tone: d.tone, story: d.story, arcs: d.arcs.map((a, i) => ({ name: a.name, summary: a.summary, cast: [['Suzu Amagiri', 'Ritsu Kagura', 'Oboro Tsukuda', 'Gaku Tendo'], ['Suzu Amagiri', 'Ritsu Kagura', 'Nao Kagura', 'Hayate Mizuno'], ['Suzu Amagiri', 'Oboro Tsukuda', 'Sen Kuroda']][i] })) })],
    ['units', /head writer planning the/, (sys) => {
      const nums = (sys.match(/numbered ([\d, ]+)/)?.[1] || '2').split(',').map(Number);
      return { list: nums.map((number) => { const [title, summary, moments, hook, cast, arc] = S.NEXT[(Math.max(2, number) - 2) % S.NEXT.length]; return { number, title, summary, moments, hook, cast, arc, changes: [], newcomers: [], adapts: [] }; }) };
    }],
    ['summary', /You are the head writer of a series\./, (sys, usr) => { const e = unit(usr, /^Episode/m.test(usr) || /episode 1/i.test(sys) ? 'episode' : 'chapter') || chapter, x = words(e.data); return known({ title: e.name, summary: x.synopsis, moments: x.moments, hook: x.hook, cast: x.cast, changes: x.changes.map((c) => ({ name: c.who, now: c.text, event: c.event || '' })) }); }],
    ['outline', /plan the scenes only/, (sys, usr) => { const e = unit(usr, typed(sys, usr)); if (!e) return { scenes: [loose(usr)] }; const long = e.type === 'chapter' ? PAGES.map(([a, b]) => b - a) : e.data.scenes.map((s) => Math.max(0.2, s.shots.reduce((n, f) => n + f.duration, 0) / 60)); return known({ scenes: e.data.script.scenes.map((_, i) => { const { beats, ...s } = script(e, i); return { ...s, cast: castIn({ beats }), [e.type === 'chapter' ? 'pages' : 'minutes']: +long[i].toFixed(1) }; }) }); }],
    ['scene', /Write ONLY scene|Rewrite ONLY scene/, (sys, usr) => { const e = unit(usr, typed(sys, usr)), nums = sys.match(/(?:Write|Rewrite) ONLY scenes? ([\d, ]+)/)[1].split(',').map((n) => +n - 1); return known({ scenes: nums.map((i) => (e?.data.script.scenes[i] ? script(e, i) : loose(usr))) }); }],
    ['script', /You are the head writer of an? (manga|anime) series/, (sys, usr) => { const e = unit(usr, typed(sys, usr)); return known({ scenes: e ? e.data.script.scenes.map((_, i) => script(e, i)) : [loose(usr)] }); }],
    ['pages', /manga storyboard artist/, (sys, usr) => {
      const one = sys.match(/Redo ONLY page (\d+)/), [a, b] = one ? [+one[1] - 1, +one[1]] : /This is scene/.test(sys) ? PAGES[sceneNo(sys)] || [0, 1] : [0, 20];
      return known({ pages: (unit(usr, 'chapter') ? chapter.data.pages.slice(a, b) : [{ layout: '2h', panels: [{ shot: 'Wide', action: 'The Great Clock over the roofs of Tokiwa', location: 'Tokiwa', time: 'Night', cast: [], dialogue: [] }, { shot: 'Medium', action: 'Somebody waits below it', location: 'Tokiwa', time: 'Night', cast: [], dialogue: [] }] }]).map(words) });
    }],
    ['shots', /anime series director/, (sys, usr) => { const one = sys.match(/Redo ONLY scene (\d+)/), list = episode.data.scenes.map((s) => { const { cues, ...x } = words(s); return x; }), i = one ? +one[1] - 1 : /This is scene/.test(sys) ? sceneNo(sys) : -1; return known({ scenes: i < 0 ? list : [list[i] || list[0]] }); }],
    ['staging', /You stage scenes for an anime studio/, (_, usr) => blocking(usr)],
    ['sound', /sound director and music supervisor/, (_, usr) => { const rows = [...usr.matchAll(/^(s\d+\.f\d+) @[\d.]+s [\d.]+s \| (.*)$/gm)], shots = episode.data.scenes.flatMap((s) => s.shots); return { cues: episode.data.cues.map((c) => { const f = shots.find((x) => x.id === c.at); return { kind: c.kind, label: c.label, at: rows.find((r) => f && r[2].includes(f.action))?.[1] || rows[0]?.[1], offset: 0, duration: c.duration, prompt: c.prompt, volume: c.volume }; }), key: [] }; }],
    ['places', /Write up the places/, (_, usr) => ({ places: [...usr.split('WRITE THESE:').at(-1).matchAll(/^- (.+?) \(/gm)].map(([, name]) => {
      const x = rec(name, 'location') ? words(rec(name, 'location').data) : { summary: PLAIN.summary, climate: PLAIN.climate, culture: PLAIN.culture, history: PLAIN.history, architecture: PLAIN.appearance };
      return { name, population: { 'Akane Ridge': '180,000', Yoiyama: '95,000', 'The Great Clock': '140 Keepers' }[name] || '12,000', ...PLACES[name], ...x, ties: TIES[name] || [], scenes: x.scenes?.length ? x.scenes.map((s) => ({ name: s.name, view: s.view, time: s.time, look: s.look, hook: s.hook })) : SPOTS[name] || [] };
    }) })],
    ['stat sheet', /design the character stat sheet/, () => ({ stats: stats.map((p) => ({ name: p.name, meaning: p.data.meaning })) })],
    ['ratings', /You rate the characters/, (_, usr) => ({ characters: [...usr.split('RATE:').at(-1).matchAll(/^(\S[^:\n]*): /gm)].map(([, name], i) => ({ name, stats: rec(name, 'character') ? words(rec(name, 'character').data.stats) : Object.fromEntries(stats.map((p, k) => [p.name, p.name === 'Hour art' && !/Kagura|Kuroda/.test(name) ? 5 : 25 + ((name.length * 7 + k * 13 + i * 11) % 45)])) })) })],
    ['small parts', /^You write characters for/, (_, usr) => ({ characters: [...usr.matchAll(/^- (.+?):/gm)].map(([, name]) => ({ name, ...(faceOf(name) ? faceFields(faceOf(name)) : { ...PLAIN, outfits: [{ name: 'Work clothes', description: 'Dark indigo jacket and grey trousers' }] }) })) })],
    ['extras of a person', /Complete this character with only/, (sys, usr) => { const x = rec(near(usr)?.[1], 'character'), standing = {}; for (const [f, r] of Object.entries(x?.data.standing || {})) { const rank = g[f]?.data.ranks?.find((y) => y.id === r)?.name; if (rank) standing[g[f].name] = rank; } return { gear: [], change: '', awakened: (x?.data.gifts || []).map(words).filter((y) => y.power !== 'The Thirteenth Hour').map((y) => ({ ability: y.power, stage: y.stage || '', how: y.detail || 'In their first winter of training' })), params: {}, standing }; }],
    ['voices', /You cast voices/, (_, usr) => ({ voices: of('character').filter((c) => usr.includes(c.name)).map((c) => ({ name: c.name, ...Object.fromEntries(Object.entries(c.data).filter(([k]) => /^voice/.test(k))) })) })],
    ['names', /^You name /, (sys) => ({ names: (/^You name characters/.test(sys) ? S.NAMES.character : S.NAMES.other).map((name) => ({ name, meaning: '' })) })],
    ['saying', /how a fictional character name is pronounced/, () => ({ text: '', ipa: '' })],
    ['life', /You keep the records of/, () => ({ events: [] })],
    ['shorten', /Shorten each text/, (_, usr) => { try { return Object.fromEntries(Object.entries(JSON.parse(usr.match(/\{[\s\S]*\}/)[0])).map(([k, v]) => [k, String(v?.text ?? v).split(/(?<=[.!?]) /)[0]])); } catch { return {}; } }],
    ['checks', /continuity editor|You check the records|proofread/i, () => ({ findings: [], flags: [], problems: [], keep: [] })],
    ['one field', /Write one field:/, (sys, usr) => { const label = sys.match(/Write one field: "([^"]+)"/)[1], now = usr.match(/CURRENT TEXT:\n([\s\S]*?)\n\n/)?.[1], arc = d.arcs.find((a) => usr.includes(`"${a.name}"`)), key = { 'Art style': 'artStyle', Coloring: 'coloring', Logline: 'logline', Tone: 'tone' }[label] || low(label).replace(/ (\w)/g, (_, c) => c.toUpperCase()); const v = (/arc/i.test(label) && arc?.summary) || d[key] || now || d.logline; return { value: /"value":\["item"\]/.test(sys) ? [].concat(v) : v }; }],
    ['fields', /Fill the ".*" section for this|Fill the "/, (sys, usr) => { const [, name, kind] = near(usr) || []; return known(fields(name || '', TYPE[kind?.split(/[,;:]/)[0]] || low(sys.match(/section for this ([\w ]+)\./)?.[1]), sys)); }],
  ];
  const PLACES = { Yoiyama: { culture: 'They speak softly, because in their own hour they hear nothing.', economy: 'Lacquer, ink and silence bought by the hour.', history: 'The mountain closed nine years ago and has not opened since.' }, 'Akane Ridge': { culture: 'They eat late and settle arguments with one cut each.', economy: 'Swords, persimmons and judges for hire.', history: 'It held the west for a century by attacking at sunset.', tensions: 'The House hides that its bell has gone quiet.' }, 'Hibari Valley': { history: 'Too poor to build a bell and too deep to hear one.', tensions: 'Every House wants the couriers to take its side.' }, 'The Great Clock': { government: 'The Keepers', culture: 'Keepers wake a minute before every bell.', economy: 'Paid for by all twelve Houses.', tensions: 'One bell has lost its clapper and nobody will say so.' }, Tokiwa: { history: 'It grew terrace by terrace, one for each hour.', tensions: 'Every terrace thinks the others get the better hour.' } };
  const TIES = { 'Akane Ridge': [{ target: 'Yoiyama', is: 'Rival', detail: 'Dusk ends where Midnight begins' }], Yoiyama: [{ target: 'Akane Ridge', is: 'Rival', detail: 'Neither trusts the other’s envoys' }] };
  const spot = (name, view, time, look, hook) => ({ name, view, time, look, hook });
  const SPOTS = {
    'Akane Ridge': [spot('The west hall', 'Establishing', 'Dusk', 'Red pillars open to a low sun', 'Ritsu’s place at the table is empty'), spot('Duel yard', 'Establishing', 'Dawn', 'Raked sand, two sets of footprints', 'One of them stops halfway')],
    Yoiyama: [spot('Covered bridge', 'Establishing', 'Night', 'Black lacquer over a white gorge', 'No lamp, no sound, somebody waiting'), spot('Shiori’s room', 'Establishing', 'Night', 'Paper toys on threads, nothing ticking', 'Three cups are already poured')],
    'Hibari Valley': [spot('Post office steps', 'Establishing', 'Dawn', 'Stilts over a white river, mail baskets in a row', 'One basket has no address'), spot('Rope line', 'Establishing', 'Day', 'A single rope across the gorge in the rain', 'A runner is late for the first time')],
    Tokinoma: [spot('The twelve milestones', 'Establishing', 'Day', 'Twelve stones, twelve small bells', 'One of them has stopped')],
  };

  // The assistant works with tools, so its answer depends on what it has already done.
  const assistant = (messages) => {
    const said = low([].concat(messages.findLast((m) => m.role === 'user')?.content).map((c) => c?.text ?? c).join(' ')), acted = messages.at(-1)?.role === 'tool';
    if (/thirteenth beam|empty beam/.test(said)) { const e = rec('The Thirteenth Beam'), x = words(e.data); return acted ? { text: 'Added The Thirteenth Beam to the Lore. Every Head Keeper has asked to take it out, and every one has changed their mind after a night underneath.' } : { text: '', calls: [{ name: 'create', args: { type: 'lore', name: e.name, data: { category: x.category, topic: x.topic, summary: x.summary, body: x.body } } }] }; }
    if (/kohaku/.test(said)) return { text: S.KOHAKU };
    return { text: S.OTHERWISE };
  };

  // → { kind, text, calls? }. kind '' means nobody prepared this one.
  return ({ system = '', user = '', messages = [], tools }) => {
    if (tools?.length || /built-in assistant of Inkframe Studio/.test(system)) return { kind: 'assistant', ...assistant(messages) };
    const hit = RULES.find(([, when]) => (typeof when === 'function' ? when(system, user) : when.test(system)));
    if (!hit) return { kind: '', text: '{}' };
    const out = hit[2](system, user);
    return { kind: hit[0], text: typeof out === 'string' ? out : JSON.stringify(out) };
  };
}
