// The first launch: a narrator without a brain or hands, a dark workspace, and two plugs that bring it to life.
// It is told for someone who has never heard of any of this: what the app is, what ChatGPT and OpenRouter do for it,
// and how to get an account. Every line ships recorded in web/public/guide, because nobody has a voice set up yet.
export const WELCOME = {
  'w-dark': "Hello? Is somebody there? I can't see a thing.",
  'w-cord': "Oh! A human! Quick, there's a string hanging right there. Give it a pull.",
  'w-hey': 'Hey there! Welcome to Inkframe Studio. This is where we make anime.',
  'w-writing': "Well... before we can get to the animating, we gotta do some writing. I know. It sucks.",
  'w-worse': "And I've got more bad news. Before the writing, we gotta set up the workspace. It's a little dark in here.",
  'w-plugs': "But, good news! It's only two plugs. Put them in, and this whole place wakes up.",
  'w-what': 'Never done this before? Perfect. Watch my screen. There will be no test.',
  'w-app': 'This app is your studio. It lives right here, on your computer, and so does everything you make.',
  'w-ai': 'But the talent works far away, in giant buildings full of computers. People call it A.I. A plug is how we reach it.',
  'w-gpt': 'Plug number one is ChatGPT. You tell it something, and it writes back. Like a friend who has read every book, and never sleeps.',
  'w-gpt-use': 'In here, it dreams up your story, writes the scripts, and keeps track of who is mad at who.',
  'w-gpt-ask': "That's the brain I'm missing. So, do you already have a ChatGPT account?",
  'w-gpt-yes': "Great! The door is opening on my screen. Sign in, say yes, and I'll do the rest.",
  'w-gpt-no': "No problem, making one is free. Find sign up on my screen, follow the steps, and I'll be right here.",
  'w-brain-wait': "Your browser just opened. Sign in over there. I'll wait here, thinking about nothing.",
  'w-brain-on': 'Whoa! I have thoughts! So many thoughts! Is this what a plot twist feels like?',
  'w-or': 'Plug number two is OpenRouter. Think of one phone line, with a whole crowd of A.I. artists on the other end.',
  'w-or-use': 'They draw your characters, paint your pages, and make the pictures move.',
  'w-or-pay': 'It works like a prepaid card. You put a little money on it, and every picture takes a bit off. No subscription.',
  'w-or-ask': "Those are the hands I'm missing. Do you have an OpenRouter account? Most people don't. No shame.",
  'w-or-yes': "Nice! It's on my screen. Sign in, say yes, and I get my hands.",
  'w-or-no': "Then let's make you one. Sign up on my screen, say yes, and I finally get hands.",
  'w-hands-wait': "Say yes in your browser. I'll stretch my fingers, as soon as I have some.",
  'w-hands-on': 'Boom! Lights! Colors! I can draw! Stand back, everybody.',
  'w-paint': 'One tiny thing. The card is empty, and artists need paint. Put some credit on it now, or do it later.',
  'w-paid': 'There it is! Look at all that paint!',
  'w-google': 'Uh oh. Google only trusts your own browser. Press the button, and we do it over there.',
  'w-fail': "Hmm. That one didn't click. Let's give it another wiggle.",
  'w-later': 'No rush. The plug will just hang here, looking sad.',
  'w-done': "Look at this place! Everything works, and nothing is on fire. Now, let's make something ridiculous.",
  'w-half': 'One plug out of two. That is enough to get started. The other one lives in Settings.',
  'w-none': "No plugs today? That's fine. Look around, and when you want me awake, you'll find them in Settings.",
};

// The talk before the plugs. It runs by itself, and a click moves on. At w-cord the person pulls the light on.
export const INTRO = ['w-dark', 'w-cord', 'w-hey', 'w-writing', 'w-worse', 'w-plugs', 'w-what', 'w-app', 'w-ai'];
// Lines with a cartoon on the narrator's screen.
export const SHOWS = ['w-what', 'w-app', 'w-ai', 'w-gpt', 'w-gpt-use', 'w-or', 'w-or-use', 'w-or-pay'];
// provider: what the plug connects. about: what it is, before the question. yes, no: said over the sign-in page inside
// the app, wait: when it opened in the browser instead. on: said when it works.
export const PLUGS = [
  { id: 'brain', provider: 'chatgpt', about: ['w-gpt', 'w-gpt-use'], line: 'w-gpt-ask', yes: 'w-gpt-yes', no: 'w-gpt-no', wait: 'w-brain-wait', on: 'w-brain-on', name: 'ChatGPT', note: 'Uses your ChatGPT plan' },
  { id: 'hands', provider: 'openrouter', about: ['w-or', 'w-or-use', 'w-or-pay'], line: 'w-or-ask', yes: 'w-or-yes', no: 'w-or-no', wait: 'w-hands-wait', on: 'w-hands-on', name: 'OpenRouter', note: 'Pay only for what you make' },
];
// Google turns away sign-ins from inside other apps and ends on one of these pages.
export const refused = (url) => /^https:\/\/accounts\.google\.com\/.*(rejected|disallowed_useragent)/.test(url || '');
// on: whether each plug that was offered is in.
export const lastLine = (on) => (on.every(Boolean) ? 'w-done' : on.some(Boolean) ? 'w-half' : 'w-none');

export const SAMPLE = 'Thirteenth Bell';
export const OLD_SAMPLE = 'Tidebound'; // came with the app before v1.78
const DEMOS = [SAMPLE, OLD_SAMPLE];
// Nothing here yet but a demo. Only then is it worth looking at the connections.
export const untouched = (list) => list.every((s) => DEMOS.includes(s.name));
export const firstTime = (list, settings) => untouched(list) && !!settings && !settings.prefs?.welcomed && !Object.values(settings.providers).some((p) => p.connected);
// Typed on the project picker to see the first launch again (web/src/lib/firstrun.js).
export const spelled = (typed) => typed.toLowerCase().endsWith('firstlaunch');
