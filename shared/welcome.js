// The first launch: a narrator without a brain or hands, a dark workspace, and two plugs that bring it to life.
// Every line ships recorded in web/public/guide, because nobody has a voice set up yet at this point.
export const WELCOME = {
  'w-hey': 'Hey there! Welcome to Inkframe Studio. This is where we make anime.',
  'w-writing': "Well... before we can get to the animating, we gotta do some writing. I know. It sucks.",
  'w-worse': "And I've got more bad news. Before the writing, we gotta set up the workspace. It's a little dark in here.",
  'w-plugs': "But, good news! It's only two plugs. Put them in, and this whole place wakes up.",
  'w-brain': 'First, I need a brain. Plug in ChatGPT, and I can write your stories with you.',
  'w-brain-wait': "Your browser just opened. Sign in over there. I'll wait here, thinking about nothing.",
  'w-brain-on': 'Whoa! I have thoughts! So many thoughts! Is this what a plot twist feels like?',
  'w-hands': 'Now I need hands. Plug in OpenRouter, and I can draw your pictures and shoot your scenes.',
  'w-hands-wait': "Say yes in your browser. I'll stretch my fingers, as soon as I have some.",
  'w-hands-on': 'Boom! Lights! Colors! I can draw! Stand back, everybody.',
  'w-fail': "Hmm. That one didn't click. Let's give it another wiggle.",
  'w-later': 'No rush. The plug will just hang here, looking sad.',
  'w-done': "Look at this place! Everything works, and nothing is on fire. Now, let's make something ridiculous.",
  'w-half': 'One plug out of two. That is enough to get started. The other one lives in Settings.',
  'w-none': "No plugs today? That's fine. Look around, and when you want me awake, you'll find them in Settings.",
};

// The talk before the plugs. It runs by itself, and a click moves on.
export const INTRO = ['w-hey', 'w-writing', 'w-worse', 'w-plugs'];
// provider: what the plug connects. on: said when it works, wait: while the browser is open.
export const PLUGS = [
  { id: 'brain', provider: 'chatgpt', line: 'w-brain', wait: 'w-brain-wait', on: 'w-brain-on', name: 'ChatGPT', note: 'Uses your ChatGPT plan' },
  { id: 'hands', provider: 'openrouter', line: 'w-hands', wait: 'w-hands-wait', on: 'w-hands-on', name: 'OpenRouter', note: 'Pay only for what you make' },
];
// on: whether each plug that was offered is in.
export const lastLine = (on) => (on.every(Boolean) ? 'w-done' : on.some(Boolean) ? 'w-half' : 'w-none');

export const SAMPLE = 'Thirteenth Bell';
const DEMOS = [SAMPLE, 'Tidebound']; // the second came with the app before v1.77
// Nothing here yet but a demo. Only then is it worth looking at the connections.
export const untouched = (list) => list.every((s) => DEMOS.includes(s.name));
export const firstTime = (list, settings) => untouched(list) && !!settings && !settings.prefs?.welcomed && !Object.values(settings.providers).some((p) => p.connected);
