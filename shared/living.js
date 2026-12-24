// Words that act out what they mean, and when each of them is said. Used by every place where the app talks.

// Each feeling and the words that bring it on. A star stands for any ending. The first feeling that fits wins.
const FEELINGS = {
  burn: 'fire fires fiery flame* burn* blaze* blazing hell inferno ash ashes bad worst hot furnace torch* lava volcano* dragon* scorch* ember*',
  zap: 'lightning thunder* storm* shock* electric* spark* robot* machine* mecha engine* brain* genius idea ideas power powers powerful energy',
  slam: 'war wars crush* smash* giant* massive huge heavy epic boom explo* punch* collapse* army armies king empire god gods doom* destroy* slam* demon* titan* end ends ended stop strong* epic',
  cut: 'sword* blade* slash* cut cuts knife knives betray* broke* break breaks split* sever* torn rip rips scar scars weapon*',
  bleed: 'blood* bleed* kill* death* die dies died dead dying murder* wound* poison* corpse*',
  freeze: 'ice icy cold frozen freez* winter* snow* frost* chill* numb',
  shake: 'fear* afraid scare* scary terrif* terror horror* horrif* shiver* nervous danger* panic* threat* trembl* quake* sucks suck trouble* chaos monster* nightmare* risk* ridiculous*',
  rage: 'angry anger hate hates hated hatred rage fury furious reveng* veng* enemy enemies fight* battle* rival* attack* villain* rebel*',
  ghost: 'ghost* spirit* vanish* disappear* secret* hidden hide hides hiding shadow* forget* forgot* silen* myster* invisible haunt* erase* dark darkness memory memories remember* dream* lie lies lying',
  love: 'love* heart hearts friend* family mother* father* sister* brother* daughter* son sons kiss* beloved trust trusts',
  droop: 'sad sadly sadness cry cries crying tear tears sorrow* lonely alone grief griev* lose loses losing loss lost regret* sorry tired weak mourn* sucker*',
  glow: 'magic* spell* light lights star stars hope* destiny hero* save saves saved truth legend* miracle* shin* perfect amazing beautiful wonderful brilliant glow* sun sunrise dawn moon',
  coin: 'money gold golden treasure* rich coin* jewel* fortune sell sells selling sold pay pays price cost costs',
  wave: 'sea seas ocean* water* wave waves river* flood* rain* drown* tide* island*',
  drift: 'fly flies flying flight wind winds sky skies float* wing wings cloud* soar* feather*',
  dash: 'run runs running fast faster quick* rush* race races racing hurry speed* chase* chasing escape* sprint*',
  hop: 'happy fun funny laugh* joy* party yay draw draws drawing build builds building smile* nice cool hello hey play plays win wins victory yes ready great awesome wakes wake jump* begin welcome',
  twist: 'twist* strange weird crazy spin spins dizzy curse* chang* turn turns transform* chaos',
  grow: 'big bigger biggest world worlds planet* grow grows growing rise rises rising entire everything',
  tiny: 'small smaller child children baby tiny little quiet* whisper* shrink*',
};
export const FEELS = Object.keys(FEELINGS);
const exact = new Map(), starts = [];
for (const [feel, words] of Object.entries(FEELINGS)) for (const w of words.split(' ')) { if (w.endsWith('*')) starts.push([w.slice(0, -1), feel]); else if (!exact.has(w)) exact.set(w, feel); }
starts.sort((a, b) => b[0].length - a[0].length);
const bare = (w) => w.toLowerCase().replace(/[’]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/'s$/, '');
const NOT = /^(not|no|never|without|nothing|isn't|aren't|don't|doesn't|won't|can't|wasn't|ain't)$/;

export function feelOf(word) {
  const w = bare(word); if (!w) return '';
  return exact.get(w) || starts.find(([s]) => w.startsWith(s))?.[1] || (/[\p{L}]!+["'”’)]*$/u.test(word) ? 'hop' : '');
}

// What the whole screen can do.
export const SCREENS = ['quake', 'flash', 'blackout', 'zoom', 'tilt', 'glitch', 'rain', 'party', 'pulse'];
// Formatting marks out: chats show plain text. Take them out before cued(), or the places of the cues move.
export const plain = (t) => String(t || '').replace(/\r/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,4} /gm, '').replace(/`([^`\n]+)`/g, '$1').trim();

// The AI directs its own voice with cues such as ~quake~ in front of a word. They are taken out before anything is shown,
// said or kept: { text, cues: [[letter, name]] }.
export function cued(raw) {
  const cues = []; let text = '', at = 0;
  const s = String(raw ?? '');
  for (const m of s.matchAll(/ ?~\s?([a-z]{3,9})\s?~ ?/gi)) {
    text += s.slice(at, m.index); at = m.index + m[0].length;
    const name = m[1].toLowerCase(), lead = /^ | $/.test(m[0]) && text && !/\s$/.test(text) && /^[\p{L}\p{N}"'“‘([]/u.test(s.slice(at)) ? ' ' : '';
    text += lead; if ((FEELS.includes(name) || SCREENS.includes(name)) && cues.length < 24) cues.push([text.length, name]);
  }
  return { text: text + s.slice(at), cues };
}
export const CUE_RULE = `You are heard and seen: what you write is spoken aloud and performed on screen. Direct it yourself with cues written as ~name~ right before the word they belong to, as in "and then the ~quake~ tower ~slam~ falls".
On one word: ${FEELS.join(', ')}. On the whole screen: ${SCREENS.join(', ')}.
Use them like a storyteller, where the meaning earns it: one or two word cues in a sentence that has something to act out, a screen cue only for a real blow, turn or joke, and none in a plain sentence. Never mention the cues, and never use ~ for anything else.`;

// text -> [{ t, from, to, feel, screen }], one per word. Few enough feelings that each one lands: never two side by side,
// never the same one over and over, and none for what is said not to be.
export function wordsOf(text, cues = []) {
  const out = [...String(text ?? '').matchAll(/\S+/g)].map((m) => ({ t: m[0], from: m.index, to: m.index + m[0].length, feel: '' }));
  for (const [at, name] of cues) { const w = out.find((x) => x.to > at); if (w) { if (SCREENS.includes(name)) w.screen = name; else w.feel = name; w.cued = true; } }
  const most = Math.min(14, Math.max(2, Math.ceil(out.length / 5))), used = {}; let last = -9, n = 0;
  out.forEach((w, i) => {
    if (w.cued) { last = i; return; }
    const feel = feelOf(w.t); if (!feel || n >= most || (i - last < 3 && !/!/.test(w.t)) || i - last < 2 || (used[feel] || 0) >= 2) return;
    if (out.slice(Math.max(0, i - 2), i).some((x) => NOT.test(bare(x.t)) && !/[.!?,;:]$/.test(x.t))) return;
    w.feel = feel; last = i; n++; used[feel] = (used[feel] || 0) + 1;
  });
  return out;
}

// ---------- When each word is said ----------
// How long a word takes to say, next to the others.
export function weightOf(word) {
  const w = bare(word), digits = (w.match(/\d/g) || []).length;
  return Math.max(1, (w.replace(/e$/, '').match(/[aeiouy]+/g) || []).length) + w.length * 0.12 + digits * 1.4;
}
const STOP = /[.,;:!?…—–-]["'”’)\]]*$/;

// data: the sound of `text`. Returns [{ at, from, to }] in seconds. Only the time in which there is a voice counts, so a
// pause moves the words after it, and a word after a comma or a full stop starts where the voice comes back.
export function clockOf(data, rate, text) {
  const words = [...String(text ?? '').matchAll(/\S+/g)].map((m) => ({ t: m[0], from: m.index, to: m.index + m[0].length })), size = Math.max(1, Math.round(rate / 100)), n = Math.floor(data.length / size);
  if (!words.length || !n) return words.map(({ from, to }) => ({ at: 0, from, to }));
  const loud = new Float32Array(n); let top = 0;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * size; j < (i + 1) * size; j++) s += data[j] * data[j]; loud[i] = Math.sqrt(s / size); top = Math.max(top, loud[i]); }
  const heard = loud.map((x) => (x > top * 0.05 ? 1 : 0)), back = []; let quiet = 0, all = 0;
  // Gaps shorter than a tenth of a second belong to the word itself.
  for (let i = 0; i < n; i++) { if (heard[i]) { if (all && quiet > 0 && quiet < 10) for (let j = i - quiet; j < i; j++) { heard[j] = 1; all++; } if (quiet >= 10 && all) back.push(i); quiet = 0; all++; } else quiet++; }
  if (!all) return words.map(({ from, to }) => ({ at: 0, from, to }));
  const weights = words.map((w) => weightOf(w.t)), sum = weights.reduce((a, b) => a + b, 0), out = [], spent = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) spent[i + 1] = spent[i] + heard[i]; // voiced time so far: a long pause is no distance at all
  // Pauses the writing asks for are pinned to pauses that are heard; between two pins the words share the voiced time.
  const pins = [[0, heard.indexOf(1)]]; let b = 0, before = 0;
  words.forEach((w, k) => {
    const guess = (before / sum) * all; before += weights[k];
    if (!k || !STOP.test(words[k - 1].t)) return;
    const near = back.map((x, j) => [Math.abs(spent[x] - guess), x, j]).filter(([d, , j]) => j >= b && d < 60).sort((p, q) => p[0] - q[0])[0];
    if (near) { pins.push([k, near[1]]); b = near[2] + 1; }
  });
  pins.push([words.length, n]);
  for (let p = 0; p < pins.length - 1; p++) {
    const [k0, f0] = pins[p], [k1, f1] = pins[p + 1]; let voiced = 0, w = 0; for (let f = f0; f < f1; f++) voiced += heard[f];
    const total = weights.slice(k0, k1).reduce((x, y) => x + y, 0) || 1; let f = f0, v = 0;
    for (let k = k0; k < k1; k++) { const goal = (w / total) * voiced; while (f < f1 - 1 && v + heard[f] <= goal) v += heard[f++]; out.push({ at: (k === k0 ? f0 : f) / 100, from: words[k].from, to: words[k].to }); w += weights[k]; }
  }
  return out;
}
// How far into the text the voice is after so many seconds, in letters.
export function lettersAt(clock, seconds) { let n = 0; for (const w of clock) { if (w.at > seconds + 0.05) break; n = w.from + 1; } return n; }

// Without a voice: how long to wait before the word after this one, in milliseconds.
export const beatOf = (word) => (/[.!?…]["'”’)\]]*$/.test(word) ? 300 : STOP.test(word) ? 150 : 34 + weightOf(word) * 17);
