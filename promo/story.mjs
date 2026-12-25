// What the demo studio "thinks up" that is not already in the example series: the two interviews, the plan, the small
// parts, the follow-up chapters. The first answer to every question is the one that leads to Thirteenth Bell.

export const PREMISE = 'In a country where ninja are only strong while their own bell rings, a courier named Suzu was born without an hour.';

// One turn: [decides, reply, question, choices, settled by the answer before it, brief].
export const TALK = [
  ['wrong', 'So everyone is unbeatable for one hour a day, and she never is.', 'Twelve Houses, twelve bells, one great clock. Who keeps it honest, and who would love to stop it?',
    ['The Keepers ring it for everybody, and the House of Midnight wants its bell to be the last', 'The richest House pays the Keepers to run an hour long', 'Nobody keeps it, and the clock is slowly breaking'],
    { power: 'A ninja House is born to one hour. While its bell rings, its people are stronger and can use the art of their House.' }, { premise: 'Suzu, a courier, was born without an hour in a country where ninja are only strong while their own bell rings.', rules: 'Every House has one hour. Its art works only until the next bell.' }],
  ['want', 'Then midnight only has to win ~slam~ once.', 'Suzu has no hour, so nobody fears her and every House trusts her. What does she have to deliver tonight?',
    ['A sealed letter to the Great Clock, before the bell of Dusk', 'The striker of a bell, hidden in a bread basket', 'A child who is wanted by three Houses'],
    { wrong: 'Peace hangs on one clock. The Keepers ring it for everybody, and those born without a bell carry the letters.', conflict: 'The House of Midnight wants its bell to be the last one, and the other eleven die out if it is.' }, { world: 'Twelve provinces live by one Great Clock, kept by people who belong to no House.', nations: 'The House of Midnight wants to stop the clock at its own hour. The other Houses need it to keep turning.' }],
  ['hook', 'A courier who has never been late, with one letter and no sender.', 'Suzu reaches the bell of Dusk with the letter on her back. What is waiting that leaves her no way back?',
    ['A bell with no striker, and a guard who takes her for the thief', 'The Head Keeper, dead in his chair', 'Her own name, carved into the bell'],
    { want: 'Suzu wants to deliver one sealed letter to the Great Clock before the bell of Dusk. She has never been late.' }, { lead: 'Suzu, 15, is the fastest courier of the Swallow Post. She counts her own heartbeat to know the time.' }],
  ['ally', 'So the one honest courier is caught beside an empty bell.', 'The guard is Ritsu, and every cut he makes lands twice. Why would he ever stand beside her?',
    ['She saves his life that night, and he can’t bear the debt', 'He stole the striker himself', 'He has heard about her bell before, in a dream'],
    { hook: 'Suzu is found under a bell with no striker, and its guard hunts her as the thief.' }, { circle: 'Ritsu, 17, guards the bell of Dusk. His cuts land twice, and he would rather arrest the wrong person than admit his mistake.' }],
  ['foe', 'He owes his life to somebody he meant to arrest.', 'Somebody else climbed the Clock tonight. Why does Oboro of Midnight push its hands to twelve?',
    ['To find out whether an old rhyme about a thirteenth bell is true', 'To kill the Keeper who refused his House', 'To make Dusk lose a duel it had already won'],
    { ally: 'Ritsu, the bell guard, stands with Suzu because she saved him. He thinks rules keep people safe, and she thinks they make people late.' }, { circle: 'Ritsu, 17, guards the bell of Dusk. Suzu saves his life, and he can’t bear owing her.' }],
  ['cost', 'He would break the peace to test a ~whisper~ nursery rhyme.', 'Midnight strikes twelve. Suzu hears thirteen, and the world stops for everyone but her. What does it take from her?',
    ['Her heart stops for as long as the world did, and she has it twelve times', 'One day off the end of her life', 'She forgets a person she loves'],
    { foe: 'Oboro serves the Keeper of Midnight, who lost her daughter just before dawn. If the day never ends, nobody is lost again.' }, { foe: 'Oboro of the House of Midnight turns the hands of the Clock to twelve to test an old rhyme. He believes a day that never ends can hurt nobody.' }],
  ['flaw', 'Twelve marks. Twelve breaths. Then ~blackout~ nothing.', 'Twelve times, and never again. What is it in Suzu that will make her spend them badly?',
    ['She can’t leave anything undelivered, not even a person', 'She has to win every race she is offered', 'She lies about how many are left'],
    { cost: 'Each time Suzu uses the thirteenth hour, her heart stops for as long as the world did. She has it twelve times in her life.', stakes: 'If she runs out, or walks away, Midnight stops the clock and Ritsu dies with his hour.' }, { rules: 'A thirteenth hour belongs to no House. Only Suzu moves in it, twelve times in a life, and her heart pays for it.' }],
  ['last', 'So she will spend them on people. That is how she loses.', 'When it is over, the tube cracks and the letter falls open. Who wrote it?',
    ['She did. It is her own handwriting', 'Oboro, long before they met', 'Somebody who has not been born yet'],
    { flaw: 'Suzu can’t leave anything undelivered, not even a person. She was left at a post office herself, without an address.', trouble: 'Oboro turns the Clock to midnight. Suzu can escape with her letter, or stay and pull Ritsu out from under the spear.' }, { opening: 'Suzu delivers a letter to the Great Clock, is hunted as a thief and hears a thirteenth bell. She uses it to save the guard who hunted her.' }],
  [null, 'Then the bell was never the Clock’s. It was ~zoom~ hers.', '', [],
    { last: 'The letter is in Suzu’s own handwriting. It says she has eleven left, and that she must not save him again.', question: 'What did the girl who wrote those letters lose, and can Suzu change it?' }, { opening: 'Suzu saves Ritsu in an hour that belongs to nobody. Then her letter opens, and it is from herself: eleven left, and don’t save him again.' }],
];

// Asked once in the middle of the build, before the characters are written.
export const CONSULT = { text: 'When Ritsu learns that Suzu saved him, what does he do with it?', choices: ['He can’t work out why, and it bothers him', 'He arrests her anyway', 'He pretends it never happened'] };

// The people around the leads.
const face = (name, role, gender, age, nation, group, concept, thread, enters, look) => ({ name, role, gender, age, nation, group, concept, thread, enters, look });
export const FACES = [
  face('Jinbei Hoshina', 'Supporting', 'Male', '67', 'Hibari Valley', 'Swallow Post', 'The postmaster who found Suzu in a mail basket and taught her to run.', 'He knows who left the basket, and tells her one letter too late.', 1,
    { occupation: 'Postmaster', summary: 'Runs the Swallow Post from a desk nobody else can find anything on. He raised Suzu on one rule: everything has an address.', build: 'Short, round', face: 'Broad, laugh lines', hair: 'White, tied up', eyes: 'Small, brown', skin: 'Tanned', height: '162 cm', traits: ['Warm', 'Evasive', 'Exact'], goals: 'Keep his runners alive', speech: 'Slow, teasing', backstory: 'He ran the long route for thirty years until a rockfall took his knee.', palette: ['#f2f0ea', '#5a3d28', '#c99872'], outfit: ['Postmaster coat', 'Faded indigo coat with a red cord on the sleeve, straw sandals, a pencil behind the ear'] }),
  face('Nao Kagura', 'Supporting', 'Female', '20', 'Akane Ridge', 'House of Dusk', 'Ritsu’s older sister, who lost the post of bell guard to him and thanked him for it.', 'She let him win, and has to say so when their House asks for his sword.', 2,
    { occupation: 'Sword teacher', summary: 'Teaches the children of Dusk to fall before she teaches them to cut. She lost one duel on purpose.', build: 'Tall, strong', face: 'Long, calm', hair: 'Ash-brown, cropped', eyes: 'Amber, narrow', skin: 'Light tan', height: '174 cm', traits: ['Calm', 'Wry', 'Loyal'], goals: 'Get him home', speech: 'Dry, brief', backstory: 'She was meant to guard the bell until her brother beat her at fourteen.', palette: ['#7b6152', '#d98a2b', '#d9ab86'], outfit: ['Training clothes', 'Plum training jacket with rolled sleeves, charcoal trousers, a wooden sword'] }),
  face('Tamaki Orihara', 'Supporting', 'Female', '38', 'Tokiwa', '', 'She sells noodles on the Ginkgo Stair and hears everything before the Keepers do.', 'Her stall is on the terrace that stops first when a bell goes quiet.', 1,
    { occupation: 'Noodle seller', summary: 'Her stall is open in all twelve hours, so everybody has eaten next to an enemy there. She keeps the list of who still owes her.', build: 'Sturdy', face: 'Round, flushed', hair: 'Dark brown bun', eyes: 'Brown, quick', skin: 'Light, warm', height: '158 cm', traits: ['Loud', 'Generous', 'Nosy'], goals: 'Pay off the stall', speech: 'Fast, bossy', backstory: 'She came up the Stair with one pot the winter her husband’s bell stopped.', palette: ['#3d2a20', '#6b4a35', '#ecc6a5'], outfit: ['Stall apron', 'Mustard apron over a checked kimono, sleeves tied back with a cord'] }),
  face('Hayate Mizuno', 'Minor', 'Male', '16', 'Hibari Valley', 'Swallow Post', 'A fledgling courier who wants Suzu’s route and is almost fast enough for it.', 'He opens a letter to beat her, and has to live with what it said.', 2,
    { occupation: 'Fledgling courier', summary: 'Second fastest in the Swallow Post and tired of hearing it. He is braver than he is careful.', build: 'Lanky', face: 'Pointed, freckles', hair: 'Rust red, spiky', eyes: 'Grey, wide', skin: 'Fair', height: '170 cm', traits: ['Eager', 'Jealous', 'Brave'], goals: 'Beat Suzu once', speech: 'Loud, boastful', backstory: 'He has six sisters who all ran for the Post before him.', palette: ['#a8482c', '#8a8f98', '#f0cfb4'], outfit: ['Fledgling coat', 'Plain-hemmed indigo coat a size too big, bandaged shins, light sandals'] }),
  face('Sen Kuroda', 'Supporting', 'Female', '26', 'Yoiyama', 'House of Midnight', 'One of the orphans Midnight took in. She carries Shiori’s orders down the mountain.', 'She starts to count the hours again, and leaves by the front gate.', 4,
    { occupation: 'Envoy', summary: 'Speaks for a woman nobody has seen in nine years. She has begun to miss the sound of roosters.', build: 'Slight', face: 'Narrow, still', hair: 'Ink black, long', eyes: 'Dark violet', skin: 'Pale', height: '165 cm', traits: ['Discreet', 'Doubting', 'Polite'], goals: 'See one more morning', speech: 'Quiet, formal', backstory: 'Oboro carried her up the mountain when she was five.', palette: ['#1d1a33', '#4a3570', '#efe3dc'], outfit: ['Envoy robe', 'Black robe with a violet lining, silver cord, a closed paper umbrella'] }),
  face('Granny Mitsu', 'Minor', 'Female', '81', 'Tokiwa', '', 'She teaches the counting rhyme to children, with the line the teachers leave out.', 'She remembers where the line comes from, and dies before she has told all of it.', 3,
    { occupation: 'Retired teacher', summary: 'Sits below the Clock every evening and corrects how children count. She has never once left out the last line.', build: 'Tiny, bent', face: 'Deeply wrinkled', hair: 'White, thin plait', eyes: 'Clouded brown', skin: 'Pale olive', height: '141 cm', traits: ['Sharp', 'Mischievous', 'Forgetful'], goals: 'Pass on the rhyme', speech: 'Sing-song', backstory: 'Her grandmother swept the bell frame at night and sang to keep awake.', palette: ['#ece9e2', '#6d5642', '#dcbc97'], outfit: ['Winter kimono', 'Moss-green padded kimono, grey shawl, a string of wooden counting beads'] }),
];
export const EXTRAS = ['boy with a wrench', 'festival crowd', 'lantern seller', 'gate guard', 'clock oiler', 'chain lift operator'];

export const RECAP = 'Every hour in this country ~zoom~ belongs to somebody. Every hour except hers. Suzu Amagiri carries letters for twelve Houses of ninja who are only strong while their own bell rings. Tonight she climbs the Great Clock with one sealed letter, and Ritsu Kagura, whose sword ~slam~ cuts twice, takes her for a thief. She beats him by counting. Then Oboro of the House of Midnight turns the hands to twelve, and the light goes ~blackout~ out. Twelve strokes. Suzu hears thirteen. The world stops, and only she can move. She pulls Ritsu out from under the spear, and her own heart stops for it. When it beats again, the letter falls open. It is in her handwriting. You have eleven left, it says. Don’t save him again.';
export const LOOK = { name: 'Brass and lantern light' };

// The character guide: the Keeper of Midnight. Same shape as TALK, without the brief.
export const PERSON_IDEA = 'The Keeper of the House of Midnight. A gentle, grieving mother who wants to stop the clock, so there is never another morning.';
export const MEET = [
  ['past', 'She is not cruel. She is ~whisper~ finished with mornings.', 'She has not left her mountain in nine years. What happened to her daughter at five minutes to dawn?',
    ['She died just before the one bell that could have mended her', 'She walked out to see the sunrise and never came back', 'She was taken by the Keepers, for a debt'],
    { part: 'The head of the House of Midnight and the reason the bells go missing. She is the one Suzu has to face in the end.', want: 'To stop the Great Clock at midnight, so that no day ever ends and nobody is lost again.' }],
  ['tie', 'Five minutes. She has been trying to hold them back ever since.', 'Oboro steals and kills for her, and he knew the girl. What are they to each other?',
    ['He is the first orphan she took in, and taught her daughter to read a clock', 'He is the doctor who came too late', 'He is her brother, and hates what she became'],
    { past: 'Her daughter Toki was ill for a year and died at five minutes to dawn, just before the bell of the only House that could have mended her.', flaw: 'She is so sure of her grief that she never asks what other people would lose.' }],
  ['power', 'So he would do anything for her, and she lets him.', 'Midnight’s art takes the sound out of a room. What can Shiori do with it that Oboro can’t?',
    ['Silence a whole mountain, heartbeats included, and forget one sound each time', 'Hear a lie before it is spoken, and never sleep again', 'Send her own voice into another room, for a day of silence'],
    { tie: 'Oboro Tsukuda is the first orphan she took in. He taught her daughter to read a clock, and he does what she can’t ask for.' }],
  ['way', 'Every time she uses it, she loses a sound. One day it will be her daughter’s voice.', 'Suzu finally reaches her room. How does Shiori fight somebody who counts her own heartbeat?',
    ['She stays seated and takes away the heartbeat', 'She walks straight at her, sleeves trailing, and never blocks', 'She offers tea and waits for the hour to turn'],
    { power: 'Last Hush: she silences a whole mountain, heartbeats included. It costs her the memory of one sound each time.' }],
  ['edge', 'She has not needed to stand up in nine years.', 'Against Suzu, where is Shiori far ahead, and where does she lose?',
    ['Nobody has a stronger hour art, and she is slow on her feet', 'She reads timing better, and tires within a minute', 'She is stronger in every way and has no reason to win'],
    { way: 'She stays seated and lets the silence do the work. If somebody gets close, she is slow to rise.', arms: 'None. She has never carried a weapon.' }],
  ['look', 'So whoever reaches her has already done the hard part.', 'Suzu slides the last door open. What does she see first?',
    ['Silver hair to the floor, and two gold clock hands stopped at five to twelve', 'A short grey bob and ink-black fingertips', 'A white funeral veil with a child’s paper toy pinned to it'],
    { edge: 'Hour art is her greatest strength. Strength and speed are her weakest points.', body: '46 years old, 168 cm, slender, very still.' }],
  [null, 'Five minutes to twelve, for ~blackout~ nine years.', '', [],
    { look: 'Silver, straight, floor-length hair, pale grey-violet eyes, very pale skin, two gold clock-hand hairpins stopped at five to twelve.', wear: 'Layered midnight-blue kimono fading to black, with a scatter of silver stars and a wide violet obi.' }],
];

// Chapters after the first one, planned from the story.
export const NEXT = [
  ['Eleven Left', 'Suzu wakes in the Keepers’ sickroom with eleven marks and a letter she can’t have written. Ritsu’s House gives him three days to bring back the clapper, and he needs somebody who can cross any border. Hayate takes her route while she is gone. The second letter arrives before the first theft does.', ['Suzu counts her marks.', 'Nao comes to take her brother’s sword.', 'Hayate leaves with Suzu’s mail.', 'A second letter is already in the tube.'], 'The letter names the next bell, and the hour it will be stolen.', ['Suzu Amagiri', 'Ritsu Kagura', 'Nao Kagura', 'Hayate Mizuno'], 'Eleven Marks'],
  ['The Line They Leave Out', 'Granny Mitsu knows a rhyme with one line too many. Suzu wants the end of it, and Ritsu wants to be gone before the bell of the Ox. Somebody has followed them to the old school. Mitsu sings the last line, and a moth lands on the clock.', ['Children count to twelve in a yard.', 'Mitsu sings the line that is left out.', 'Every clock in the street stops.', 'Suzu spends a mark on a stranger.'], 'Mitsu has seen the girl with the bell in her braid before, sixty years ago.', ['Suzu Amagiri', 'Ritsu Kagura', 'Granny Mitsu'], 'Eleven Marks'],
  ['An Invitation to Yoiyama', 'An envoy with a closed umbrella brings Suzu an invitation from a woman nobody has seen in nine years. Ritsu says no. Suzu has never refused a delivery. On the covered bridges of Midnight there are no lamps, and no sound.', ['Sen Kuroda bows in the rain.', 'Ritsu refuses, and comes anyway.', 'The bridges go silent.', 'A door opens on a room where nothing ticks.'], 'Shiori pours three cups of tea, and one of them is for Suzu’s mother.', ['Suzu Amagiri', 'Ritsu Kagura', 'Sen Kuroda', 'Oboro Tsukuda'], 'Eleven Marks'],
  ['Weight of the Ox', 'The oxen that wind the provincial clock have stopped walking. Suzu and Ritsu have one night to turn it by hand, while Oboro waits for them to be tired. Gaku finally says what the thirteenth beam is for.', ['The oxen will not move.', 'Ritsu pulls a chain meant for six.', 'Gaku shows his empty sleeve.', 'Oboro keeps his appointment.'], 'The beam was built for a bell, and Suzu has been wearing it in her hair.', ['Suzu Amagiri', 'Ritsu Kagura', 'Gaku Tendo', 'Oboro Tsukuda'], 'Eleven Marks'],
  ['Five Minutes to Dawn', 'Shiori tells Suzu about her daughter, and for a moment Suzu wants her to win. Ritsu stands outside a door he can’t hear through. The last letter is only one line long.', ['Paper toys hang from a ceiling.', 'Shiori forgets the sound of rain.', 'Ritsu cuts a door, twice.', 'One mark is left.'], 'The last letter says: he was worth it.', ['Suzu Amagiri', 'Ritsu Kagura', 'Oboro Tsukuda'], 'Endless Midnight'],
];
export const NAMES = { character: ['Haruka Minase', 'Tomoe Arisugawa', 'Shun Kisaragi', 'Yayoi Tachibana', 'Genzo Hayami', 'Rin Asakura'], other: ['Hour of the Heron', 'Lantern Stair', 'The Quiet Works', 'Ginkgo Gate', 'Second Dusk', 'The Late Bell'] };

// The two requests the assistant is ready for, and what it says to anything else.
export const ASKS = {
  beam: 'Add a lore page about the empty thirteenth beam in the bell frame.',
  kohaku: 'How could Kohaku matter in chapter 2?',
};
export const OTHERWISE = `This demo has two requests prepared: “${ASKS.beam}” and “${ASKS.kohaku}”`;
export const KOHAKU = 'He is the only one who can mend what broke since dawn, and Ritsu’s bell went silent at dusk. So Kohaku has the right gift at the wrong hour. In chapter 2 he could ask Suzu for one of her marks, to buy him that one night. She would have to choose between her own time and Ritsu’s bell.';
