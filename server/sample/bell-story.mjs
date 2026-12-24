// The words of the example's first chapter and first episode. A line is [who or kind, text, delivery].

export const CHAPTER = {
  title: 'The Hour Nobody Has',
  hook: 'The letter is in Suzu\'s own handwriting, and it tells her not to save him again.',
  synopsis: 'Suzu carries a sealed tube into the Great Clock just before the bell of Dusk. Ritsu, the bell guard, takes her for the thief who stole his bell\'s clapper, and hunts her through the gears while his hour lasts. She beats him by counting. Then Oboro of the House of Midnight turns the hands forward and kills the light with twelve strokes. Suzu hears a thirteenth, the world stops, and she pulls Ritsu out from under the spear. When it starts again, the letter in the broken tube turns out to be from her.',
  moments: ['Suzu crosses the rooftops of Tokiwa, late for the first time in her life.', 'Ritsu finds her under a bell with no clapper and draws his sword.', 'She counts the beat between his cuts and lets the echo hit the works.', 'Oboro pushes the hands to midnight, and the whole Clock goes silent.', 'A thirteenth stroke. Everything stops but her.', 'Her heart stops, starts, and the letter opens.'],
  scenes: [
    { heading: 'Rooftops of Tokiwa', at: 'city', time: 'Dusk', summary: 'Suzu races the last light.', beats: [
      ['caption', 'Twelve Houses. Twelve hours. Everyone in this country is born to one of them.'], ['caption', 'Except us.'],
      ['action', 'Suzu runs across the tiled rooftops with a red tube on her back, counting under her breath. The Great Clock stands against a low sun.'], ['suzu', 'Four hundred and six. Four hundred and seven...', 'under her breath, in time with her steps'],
      ['action', 'Kohaku leans out of a workshop window below, waving a wrench.'], ['kohaku', 'Suzu! They shut the festival gate!', 'shouting up'], ['suzu', 'Then I\'m not using the gate!', 'grinning, not slowing down'], ['action', 'She leaps from the last roof and catches a chain lift going up.'] ] },
    { heading: 'Inside the Great Clock', at: 'clock', time: 'Dusk', summary: 'The Keeper\'s chair is empty and a bell is broken.', beats: [
      ['action', 'She climbs through a hatch into a hall of brass wheels as big as houses, lit orange through the glass face.'], ['suzu', 'Swallow Post! Letter for the Keeper!', 'calling out, echoing'],
      ['action', 'An empty stool. Tea, still steaming. Above it the Dusk bell hangs hollow: its clapper is gone.'], ['suzu', 'Still warm...', 'quiet'],
      ['ritsu', 'Put the tube down.', 'cold, from the dark'], ['action', 'Ritsu steps out between two wheels, hand on his sword.'], ['ritsu', 'Our clapper was stolen an hour ago. And here is a girl with no House, carrying something just that size.', 'level, accusing'],
      ['suzu', 'It\'s a letter.', 'flat'], ['ritsu', 'Then open it.', 'a dare'], ['suzu', 'Couriers don\'t open mail.', 'offended'] ] },
    { heading: 'The works', at: 'clock', time: 'Dusk', summary: 'A fight on moving wheels, one beat at a time.', beats: [
      ['action', 'Down in the city, hand bells pass the word: Dusk. An amber ring of light turns behind Ritsu.'], ['caption', 'The sixth bell. His hour.'], ['ritsu', 'Twice.', 'calm'],
      ['action', 'He cuts and she ducks. One heartbeat later the same cut lands again on empty air and takes a corner off her capelet.'], ['suzu', 'It cuts again?!', 'shocked'],
      ['action', 'She runs up a turning wheel. He follows, laying amber lines across every path. The cuts snap shut behind her.'], ['thought', 'Cut. One. Cut. One. He\'s not fast. He\'s regular.'],
      ['action', 'She lands on the swinging pendulum and waves at him. He jumps after her and cuts. She counts one and steps off. The echo shears the chain above him.'], ['suzu', 'One.', 'smiling'],
      ['action', 'The pendulum drops. Ritsu falls. Her hand closes on his wrist.'], ['ritsu', 'Why?', 'breathless'], ['suzu', 'Everything has an address. You\'re not delivered yet.', 'straining, dry'] ] },
    { heading: 'Behind the glass face', at: 'clock', time: 'Dusk', summary: 'Someone turns the hands.', beats: [
      ['action', 'Slow applause. Oboro strolls along the minute hand outside the glass, the stolen clapper in one glove.'], ['oboro', 'Forgive the hour. I\'m about to change it.', 'polite'],
      ['gaku', 'Get away from those hands!', 'roaring, tied up behind a wheel'], ['action', 'He sets his spear against the hand and pushes. Six. Nine. Twelve. The sun is still on the horizon.'], ['gaku', 'The bell decides. Not the sky.', 'horrified'],
      ['action', 'The midnight bell tolls. Ink runs across the floor and the color drains to violet. Every sound stops.'], ['action', 'Ritsu\'s amber light goes out. Oboro\'s spear moves on every stroke, and Ritsu can hear none of it coming.'], ['action', 'The twelfth stroke. The spear is a hand\'s width from Ritsu\'s chest.'] ] },
    { heading: 'The thirteenth hour', at: 'clock', time: 'Night', summary: 'One held breath.', beats: [
      ['sfx', 'A single clear bell.'], ['action', 'Everything stops. Glass, leaves and sparks hang in pale gold air. Suzu is the only thing moving.'], ['suzu', 'That was thirteen.', 'whisper'],
      ['action', 'She walks through the hanging glass, pushes Ritsu aside and turns the spear toward the bell frame. She kicks the pin out of the clock hands.'], ['thought', 'Hold your breath. Hold your breath.'], ['action', 'She breathes out. The spear strikes bronze, the hands spin back, and Oboro goes through the glass, delighted.'], ['oboro', 'So the rhyme is true.', 'falling, happy'] ] },
    { heading: 'What it costs', at: 'clock', time: 'Dusk', summary: 'A mark, a heartbeat and a letter.', beats: [
      ['action', 'Suzu\'s knees fold. Ritsu catches her and finds no pulse.'], ['ritsu', 'Courier. Courier! Suzu!', 'losing his composure'], ['action', 'Ten seconds. She gasps. One of the twelve dots on her wrist fades away.'], ['suzu', '...Am I late?', 'hoarse'],
      ['action', 'The red tube has cracked. The letter inside is addressed to Suzu Amagiri.'], ['suzu', 'This is my handwriting.', 'very quiet'], ['caption', 'You have eleven left. Don\'t save him again.'] ] },
  ],
  pages: [
    { layout: '1-full', at: 'city', time: 'Dusk', panels: [{ shot: 'Extreme wide', angle: 'High angle', action: 'A city of tiled roofs, brass pipes and ginkgo trees climbs a mountain in terraces under a huge low sun. At the top stands an enormous clock tower with a round glass face, leaves blowing across the sky', says: [['caption', 'Twelve Houses. Twelve hours. Everyone in this country is born to one of them.'], ['caption', 'Except us.']] }] },
    { layout: '4-zig', at: 'city', time: 'Dusk', panels: [
      { shot: 'Wide', angle: 'Low angle', action: 'Suzu sprints along the ridge of a tiled roof toward the viewer, coat and braid flying, the red tube on her back', cast: ['suzu'], says: [['suzu', 'Four hundred and six. Four hundred and seven...']] },
      { shot: 'Medium', angle: 'High angle', action: 'Kohaku leans out of a round workshop window far below and waves a big wrench, mouth wide open', cast: ['kohaku'], says: [['kohaku', 'Suzu! They shut the festival gate!']] },
      { shot: 'Close-up', action: 'Suzu grins over her shoulder while running, hair across her face, wind lines', cast: ['suzu'], says: [['suzu', 'Then I\'m not using the gate!']] },
      { shot: 'Full', angle: "Worm's eye", action: 'Suzu leaps across a gap between two roofs, seen from straight below against the sky, arms spread, leaves around her', cast: ['suzu'], says: [] }] },
    { layout: '3-hero', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Extreme wide', action: 'The inside of a giant clock tower: brass gears as big as houses, chains and plank walkways, bars of sunlight through a huge glass clock face. Suzu stands tiny on a walkway', cast: ['suzu'], says: [['suzu', 'Swallow Post! Letter for the Keeper!']] },
      { shot: 'Insert', action: 'A steaming cup of tea on a wooden stool beside an oil can and a long brass key, nobody there', says: [] },
      { shot: 'Medium', angle: 'Low angle', action: 'Suzu looks up into a huge hollow bronze bell that has no clapper inside, small pale moths circling it', cast: ['suzu'], says: [['suzu', 'Still warm...']] }] },
    { layout: '3-spine', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Full', angle: 'Low angle', action: 'Ritsu steps out of deep shadow between two giant gears, hand on the hilt of his long sword, stern, half his face in the dark', cast: ['ritsu'], says: [['ritsu', 'Put the tube down.']] },
      { shot: 'Close-up', action: 'Ritsu narrows his eyes, cold and accusing', cast: ['ritsu'], says: [['ritsu', 'Our clapper was stolen an hour ago. And here\'s a girl with no House, carrying something just that size.']] },
      { shot: 'Medium', action: 'Suzu holds the red tube tight against her chest with both arms, offended', cast: ['suzu'], says: [['suzu', 'It\'s a letter.'], ['ritsu', 'Then open it.'], ['suzu', 'Couriers don\'t open mail.']] }] },
    { layout: '3-wedge', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Insert', action: 'A line of small hand bells on a rope ringing hard, motion lines', says: [['sfx', 'DING DING'], ['caption', 'The sixth bell. His hour.']] },
      { shot: 'Extreme close-up', action: 'Ritsu\'s narrow eyes light up from inside, a thin glowing ring reflected in them', cast: ['ritsu'], says: [] },
      { shot: 'Full', angle: 'Low angle', action: 'Ritsu draws his long sword in one sweep, haori flaring, a thin ring of light like a clock dial turning behind him', cast: ['ritsu'], says: [['ritsu', 'Twice.']] }] },
    { layout: '4-shard', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Medium', action: 'Suzu drops low under a sword slash that passes just above her hair, strong speed lines', cast: ['suzu'], says: [] },
      { shot: 'Insert', action: 'A thin bright line of light hangs in empty air exactly where the sword passed, dust floating around it', says: [] },
      { shot: 'Medium', angle: 'Dutch', action: 'The line of light snaps shut and slices the corner off Suzu\'s short capelet as she twists away', cast: ['suzu'], says: [] },
      { shot: 'Close-up', action: 'Suzu stares wide-eyed at the cut cloth in her hand, one drop of sweat', cast: ['suzu'], says: [['suzu', 'It cuts again?!']] }] },
    { layout: '3-stair', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Wide', angle: 'Low angle', action: 'Suzu runs straight up the teeth of a gigantic turning gear', cast: ['suzu'], says: [] },
      { shot: 'Full', angle: 'High angle', action: 'Ritsu leaps from gear to gear after her, sword trailing a long curve of light', cast: ['ritsu'], says: [] },
      { shot: 'Wide', action: 'Suzu dives between a web of glowing slash lines that cross the whole hall, splinters and sparks bursting behind her', cast: ['suzu'], says: [] }] },
    { layout: '4-slices', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Extreme close-up', action: 'Suzu\'s eye, calm and focused, a tiny clock hand of light in the pupil', cast: ['suzu'], says: [['thought', 'Cut.']] },
      { shot: 'Medium', action: 'Ritsu mid-swing, teeth clenched, impatient, hair whipping', cast: ['ritsu'], says: [['thought', 'One.']] },
      { shot: 'Insert', action: 'Suzu\'s laced boots push off a wooden plank just as a line of light splits it', says: [['thought', 'Cut. One.']] },
      { shot: 'Close-up', action: 'Suzu smiles very slightly, hair floating, eyes on her opponent', cast: ['suzu'], says: [['thought', 'He isn\'t fast. He\'s regular.']] }] },
    { layout: '3-peak', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Full', action: 'Suzu stands on top of a huge brass pendulum disc in mid-swing and beckons with one hand, coat flying', cast: ['suzu'], says: [] },
      { shot: 'Medium', angle: 'Low angle', action: 'Ritsu jumps through the air toward the viewer with his sword raised over his head', cast: ['ritsu'], says: [['ritsu', 'Again!']] },
      { shot: 'Wide', action: 'Suzu steps backward off the pendulum with a calm smile as a glowing slash line shears through the thick chain above Ritsu, links exploding', cast: ['suzu', 'ritsu'], says: [['sfx', 'KRAKK'], ['suzu', 'One.']] }] },
    { layout: '3-tide', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Wide', angle: "Bird's eye", action: 'Ritsu falls into the dark depth of the clock tower with broken chain and splinters around him, reaching up', cast: ['ritsu'], says: [] },
      { shot: 'Insert', action: 'A small hand grips a larger wrist tightly, a ring of twelve small black dots tattooed around the smaller wrist', says: [] },
      { shot: 'Medium', angle: 'High angle', action: 'Suzu lies on a walkway edge holding Ritsu by the wrist as he dangles and stares up at her', cast: ['suzu', 'ritsu'], says: [['ritsu', 'Why?'], ['suzu', 'Everything has an address. You\'re not delivered yet.']] }] },
    { layout: '3-notes', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Insert', action: 'Two white-gloved hands clapping slowly, one holding a heavy bronze bell clapper', says: [] },
      { shot: 'Full', angle: 'Low angle', action: 'Oboro strolls along the giant iron minute hand outside the glass clock face, a long black clock-hand spear over his shoulder, sun behind him', cast: ['oboro'], says: [['oboro', 'Forgive the hour.']] },
      { shot: 'Close-up', action: 'Oboro smiles politely with half-closed eyes, a silver earring catching the light', cast: ['oboro'], says: [['oboro', 'I\'m about to change it.']] }] },
    { layout: '4-crack', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Medium', action: 'Gaku, tied to a post with rope behind a gear, shouts with all his strength', cast: ['gaku'], says: [['gaku', 'Get away from those hands!']] },
      { shot: 'Wide', action: 'Oboro leans his whole weight on the spear and pushes the enormous clock hands upward, iron screaming, sparks along the numerals', cast: ['oboro'], says: [['sfx', 'GRRRNK']] },
      { shot: 'Insert', action: 'Both clock hands meet pointing straight up at the top of the dial while the sun still sits on the horizon behind the glass', says: [] },
      { shot: 'Close-up', action: 'Gaku\'s horrified face, sweat on his brow', cast: ['gaku'], says: [['gaku', 'The bell decides. Not the sky.']] }] },
    { layout: '4-night', at: 'clock', time: 'Night', panels: [
      { shot: 'Wide', angle: 'High angle', action: 'A perfect circle of black ink spreads over the floor of the clock hall and swallows the light', says: [] },
      { shot: 'Close-up', action: 'Ritsu shouts but nothing is heard, the glow in his eyes dying', cast: ['ritsu'], says: [] },
      { shot: 'Full', angle: 'Low angle', action: 'Oboro glides forward with his spear level, coat like spilled ink, long black hair floating', cast: ['oboro'], says: [] },
      { shot: 'Insert', action: 'A single sword spins away through black empty space', says: [] }] },
    { layout: '3-eyes', at: 'clock', time: 'Night', panels: [
      { shot: 'Medium', action: 'Oboro thrusts his spear in a storm of twelve silver lines arranged like the marks of a clock dial', cast: ['oboro'], says: [] },
      { shot: 'Close-up', action: 'Ritsu on one knee, hair loose, looks up at the spear point coming at his chest', cast: ['ritsu'], says: [] },
      { shot: 'Extreme close-up', action: 'Suzu\'s wide eye with a small brass bell reflected in it', cast: ['suzu'], says: [['thought', '...eleven. Twelve.']] }] },
    { layout: '1-full', at: 'clock', time: 'Night', panels: [{ shot: 'Extreme wide', action: 'Time has stopped. Broken glass, ginkgo leaves, sparks and splinters hang motionless in glowing pale air. Oboro is frozen mid-thrust and Ritsu is frozen on his knees. Suzu alone stands upright between them, one white ring of light opening around her', cast: ['suzu', 'ritsu', 'oboro'], says: [['suzu', 'That was thirteen.']] }] },
    { layout: '4-drift', at: 'clock', time: 'Night', panels: [
      { shot: 'Medium', action: 'Suzu walks through hanging shards of glass with her cheeks puffed, holding her breath, and touches one shard with a fingertip', cast: ['suzu'], says: [['thought', 'Hold your breath.']] },
      { shot: 'Insert', action: 'Suzu\'s hands turn the black spear tip away from Ritsu\'s chest', says: [] },
      { shot: 'Full', action: 'Suzu kicks a big iron pin out of the shaft of the clock hands', cast: ['suzu'], says: [['thought', 'Hold your breath.']] },
      { shot: 'Close-up', action: 'Suzu breathes out at last, eyes shut, tears of effort at the corners', cast: ['suzu'], says: [] }] },
    { layout: '3-burst', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Wide', action: 'Everything moves at once: the giant clock hands whip around, the glass face explodes outward and Oboro is thrown through it into the sunset', cast: ['oboro'], says: [['sfx', 'KRASSSH']] },
      { shot: 'Insert', action: 'A black spear strikes a great bronze bell, rings of force bursting from it', says: [['sfx', 'GONNNG']] },
      { shot: 'Medium', angle: 'High angle', action: 'Oboro falls backward through the evening sky among glittering glass, arms open, smiling with delight', cast: ['oboro'], says: [['oboro', 'So the rhyme is true.']] }] },
    { layout: '4-hero', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Full', action: 'Suzu collapses and Ritsu catches her in his arms on a floor covered in broken glass, warm evening light', cast: ['suzu', 'ritsu'], says: [['ritsu', 'Courier. Courier!']] },
      { shot: 'Close-up', action: 'Ritsu presses two fingers to her neck, frightened', cast: ['ritsu'], says: [['ritsu', 'Suzu!']] },
      { shot: 'Insert', action: 'A girl\'s wrist with a ring of small black dots, one dot fading into smoke', says: [] },
      { shot: 'Close-up', action: 'Suzu\'s eyes half open, pale, a weak crooked smile', cast: ['suzu'], says: [['suzu', '...Am I late?']] }] },
    { layout: '3-fall', at: 'clock', time: 'Dusk', panels: [
      { shot: 'Insert', action: 'A cracked red lacquer tube among broken glass, a folded paper letter sliding out', says: [] },
      { shot: 'Medium', action: 'Suzu sits on the floor and unfolds the letter, Ritsu kneeling behind her and looking over her shoulder', cast: ['suzu', 'ritsu'], says: [['ritsu', 'Who is it for?'], ['suzu', 'Me.']] },
      { shot: 'Close-up', action: 'Suzu\'s shaken face over the top edge of the paper', cast: ['suzu'], says: [['suzu', 'This is my handwriting.']] }] },
    { layout: '1-full', at: 'clock', time: 'Dusk', panels: [{ shot: 'Wide', action: 'Seen from behind: Ritsu holds out his hand to help Suzu up in front of the shattered clock face, the whole city glowing at sunset below. Suzu looks at his hand and hides the letter behind her back', cast: ['suzu', 'ritsu'], says: [['caption', 'You have eleven left.'], ['caption', 'Don\'t save him again.']] }] },
  ],
};

const S = (key, secs, shot, move, action, x) => ({ key, secs, shot, move, action, ...x });
export const EPISODE = {
  synopsis: 'Suzu races the sunset to the Great Clock with a sealed letter. Ritsu takes her for a thief and they fight across the moving works, until Oboro turns the hands to midnight and Suzu hears a thirteenth stroke.',
  script: CHAPTER.scenes,
  scenes: [
    { at: 'city', time: 'Dusk', mood: 'Hopeful', light: 'Golden hour', summary: 'Rooftop run', set: 'rooftops', shots: [
      S('a01', 5, 'Extreme wide', 'Crane down', 'The clock city climbs its mountain at sunset, leaves blowing past the giant glass clock face', { angle: 'High angle', says: [['suzu', 'Twelve Houses. Twelve hours. Everyone here is born to one. Except me.', { direction: 'dry, a little out of breath, off screen', at: 0.05, seconds: 4.7 }]] }),
      S('a02', 5, 'Full', 'Tracking', 'Suzu sprints along a tiled roof ridge toward the camera and leaps a gap, braid and coat streaming', { angle: 'Low angle', cast: ['suzu'] }),
    ] },
    { at: 'clock', time: 'Dusk', mood: 'Tense', light: 'God rays', summary: 'The accusation', set: 'clock-inside', shots: [
      S('a03', 5, 'Wide', 'Push in', 'Suzu walks in under brass gears as big as houses, orange light sliding across her', { cast: ['suzu'] }),
      S('a04', 5, 'Medium', 'Push in', 'Ritsu steps out between two gears, hand on his sword', { cast: ['ritsu'], says: [['ritsu', 'Put the tube down, thief.', { direction: 'cold', at: 2.8, seconds: 1.9 }]] }),
      S('a05', 5, 'Medium close-up', 'Static', 'Suzu hugs the red tube, offended, then sets her feet to run', { cast: ['suzu'], says: [['suzu', 'Couriers don\'t open mail.', { direction: 'flat, stubborn', at: 1.1, seconds: 2.3 }]] }),
    ] },
    { at: 'clock', time: 'Dusk', mood: 'Furious', light: 'Golden hour', summary: 'Duel in the works', set: 'clock-inside', shots: [
      S('a06', 5, 'Full', 'Orbit', 'A ring of amber light turns behind Ritsu as he draws his sword', { angle: 'Low angle', cast: ['ritsu'], says: [['ritsu', 'Twice.', { direction: 'calm', at: 2.6, seconds: 1.6 }]] }),
      S('a07', 5, 'Wide', 'Whip pan', 'Ritsu slashes, Suzu slides under the blade, and an amber line left in the air snaps shut behind her', { cast: ['suzu', 'ritsu'] }),
      S('a08', 5, 'Wide', 'Tracking', 'Suzu runs up the teeth of a huge turning gear while Ritsu bounds after her', { angle: 'Low angle', cast: ['suzu', 'ritsu'] }),
      S('a09', 5, 'Medium', 'Handheld', 'Ritsu lays down a storm of cuts, amber lines crossing the whole frame', { cast: ['ritsu'] }),
      S('a10', 5, 'Full', 'Orbit', 'Suzu twists in mid-air through the web of amber lines as they snap shut one after another', { cast: ['suzu'] }),
      S('a11', 5, 'Close-up', 'Push in', 'Suzu\'s eyes follow the rhythm of the cuts, and she begins to smile', { cast: ['suzu'], says: [['suzu', 'He\'s not fast. He\'s regular.', { direction: 'whisper', at: 2.75, seconds: 2.15 }]] }),
      S('a12', 4.3, 'Wide', 'Tracking', 'On the swinging pendulum Suzu steps off backward just as the echo of Ritsu\'s cut shears the chain above him', { cast: ['suzu', 'ritsu'] }),
      S('a13', 3, 'Medium', 'Crash zoom', 'Ritsu falls into the dark and Suzu\'s hand locks around his wrist', { angle: 'High angle', cast: ['suzu', 'ritsu'] }),
    ] },
    { at: 'clock', time: 'Dusk', mood: 'Dread', light: 'Silhouette', summary: 'False midnight', set: 'clock-face', shots: [
      S('a14', 5, 'Full', 'Push in', 'Oboro strolls along the giant minute hand outside the glass against the sun', { angle: 'Low angle', cast: ['oboro'], says: [['oboro', 'Forgive the hour. I am about to change it.', { direction: 'polite, amused', at: 2.1, seconds: 2.8 }]] }),
      S('a15', 5, 'Wide', 'Tilt up', 'Oboro drives the huge clock hands up to twelve with his spear, sparks raining', { cast: ['oboro'] }),
      S('a16', 5, 'Wide', 'Crane up', 'Ink floods across the floor in a perfect circle and the amber light dies to violet', { angle: 'High angle', cast: ['ritsu'] }),
      S('a17', 6, 'Full', 'Orbit', 'Oboro\'s spear strikes in silver arcs as Ritsu blocks blind, driven back step by step', { cast: ['oboro', 'ritsu'] }),
      S('a18', 4, 'Close-up', 'Crash zoom', 'Ritsu on one knee as the spear tip comes for his chest', { cast: ['ritsu'] }),
    ] },
    { at: 'clock', time: 'Night', mood: 'Awe', light: 'God rays', summary: 'The thirteenth hour', set: 'clock-face', shots: [
      S('a19', 6, 'Extreme wide', 'Orbit', 'Everything hangs motionless in pale gold air: glass, leaves, sparks, both fighters. Only Suzu turns her head', { cast: ['suzu', 'ritsu', 'oboro'] }),
      S('a20', 5, 'Medium', 'Tracking', 'Suzu walks through hanging glass, holding her breath, shards turning at her touch', { cast: ['suzu'] }),
      S('a21', 2.6, 'Full', 'Static', 'She turns the spear aside and kicks the iron pin from the clock shaft', { cast: ['suzu'] }),
      S('a22', 6, 'Wide', 'Pull out', 'Time slams back: the hands whip around, the glass face bursts and Oboro is flung out into the sunset, smiling', { cast: ['oboro'] }),
    ] },
    { at: 'clock', time: 'Dusk', mood: 'Hushed', light: 'Golden hour', summary: 'The letter', set: 'clock-face', shots: [
      S('a23', 6, 'Medium', 'Push in', 'Suzu wakes with a gasp in Ritsu\'s arms among broken glass', { cast: ['suzu', 'ritsu'], says: [['suzu', 'Am I late?', { direction: 'hoarse', at: 4.3, seconds: 1.5 }]] }),
      S('a24', 7, 'Medium close-up', 'Push in', 'Suzu reads the letter from the broken tube and her face changes', { cast: ['suzu'], says: [['suzu', 'You have eleven left. Don\'t save him again.', { direction: 'reading aloud, voice fading', at: 0.1, seconds: 3.9 }]] }),
    ] },
  ],
  cues: [
    { on: 'a01', key: 'music', kind: 'music', label: 'Thirteenth Bell theme', offset: 0, duration: 119.9, prompt: 'Taiko, shamisen and strings over a ticking clock, rising into a fast battle theme, sudden silence, then one bell and solo piano', volume: 0.55 },
    { on: 'a19', key: 'sfx-bell', kind: 'sfx', label: 'Thirteenth stroke', offset: 0, duration: 6, prompt: 'One clear bronze bell in total silence, long tail', volume: 1 },
  ],
  titles: [{ on: 'a02', text: 'THIRTEENTH BELL', style: 'title', offset: 2.4, duration: 2.4 }],
};
