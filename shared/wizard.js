// The new series wizard: its steps, what the narrator says, and the ideas that prefill each step.
// series.data.wizard = { step, done, idea, pitch, world, cast, beats }. Everything lands in the normal series fields as it goes.
import { fieldOf } from './schema.js';

export const STEPS = [
  { id: 'hello', label: 'Welcome' }, { id: 'idea', label: 'Idea' }, { id: 'title', label: 'Title' }, { id: 'look', label: 'Style' },
  { id: 'world', label: 'World' }, { id: 'cast', label: 'Characters' }, { id: 'story', label: 'Story' }, { id: 'ready', label: 'Begin' },
];
export const UNNAMED = 'Untitled series';
export const stepAt = (id) => Math.max(0, STEPS.findIndex((s) => s.id === id));

// Recorded once in the default narrator's voice, so a first series is guided before any voice is downloaded.
// After changing a line, run the Narrator workflow with part "guide": it saves them to web/public/guide.
export const LINES = {
  hello: "Welcome. I'm your narrator. Answer a few questions, and together we'll build a series: its story, its look, its world, and the people in it.",
  idea: "Every series starts with one idea. What's yours? One sentence is enough.",
  title: 'Now give it a name.',
  'title-ai': 'I like where this is going. Here are a few names for it. Pick one, or write your own.',
  look: 'What should it look like? The style you choose here guides every picture we draw.',
  world: 'Now, where does it happen? Give the place a name, and shape the land.',
  'world-made': 'There it is. Your world.',
  cast: "Who is this story about? Start with the people it can't happen without.",
  story: 'Time to tell it. How does it begin, what changes everything, and how does it end?',
  'story-made': "And there's your story, from the first page to the last.",
  ready: 'Your series is ready. Where do we begin: the manga, or the anime?',
};

export const GENRES = ['Action', 'Adventure', 'Fantasy', 'Sci-fi', 'Mystery', 'Romance', 'Comedy', 'Drama', 'Horror', 'Slice of life', 'Sports', 'Mecha', 'Supernatural', 'Historical'];
export const MOODS = ['Hopeful', 'Dark', 'Funny', 'Wistful', 'Tense', 'Epic', 'Cozy', 'Strange'];
export const AUDIENCES = ['Shonen', 'Shojo', 'Seinen', 'Josei', 'All ages'];
export const IDEAS = [
  'A salvager girl finds a memory of the end of the world, and it is only a week old.',
  'The last lamplighter in a city without sunrise learns that the dark is hiding someone.',
  'A retired demon king runs a failing noodle shop next door to the hero who beat him.',
  'Every eclipse, a school basketball team wakes up a hundred years in the past.',
  'A boy who cannot dream is hired to guard a town whose nightmares are real.',
  'Two rival mapmakers are lost inside the map they both drew.',
  'A mecha pilot discovers that her machine remembers its last pilot, and misses him.',
  'A ghost has one summer to win the cooking contest she died before entering.',
];
export const WORLD_SHAPES = ['continents', 'twin', 'pangaea', 'archipelago', 'ring'];
export const WORLD_CLIMATES = ['temperate', 'tropical', 'arid', 'frozen'];
export const MAX_CAST = 6;
export const BEATS = [['opening', 'The beginning'], ['turn', 'What changes everything'], ['ending', 'The end']];
export const FIRST_ROLES = ['Protagonist', 'Ally', 'Rival', 'Antagonist'];

const str = (v, n = 400) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, n) : '');
const list = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\n]/) : []);
const words = (v, n) => [...new Set(list(v).map((x) => str(x, 40)).filter(Boolean))].slice(0, n);
const pick = (v, opts, d = '') => opts.find((o) => o.toLowerCase() === str(v).toLowerCase()) || d;

// What the AI proposes for the coming steps, made safe to show. Parts it left out are left out here too.
export function cleanPitch(raw) {
  const o = raw && typeof raw === 'object' ? raw : {}, out = {};
  const titles = words(o.titles, 6).map((t) => t.replace(/^["“]|["”]$/g, '')), genre = words(o.genre, 4), logline = str(o.logline);
  if (titles.length) out.titles = titles;
  if (logline) out.logline = logline;
  if (genre.length) out.genre = genre;
  if (str(o.tone)) out.tone = str(o.tone, 80);
  if (str(o.audience)) out.audience = pick(o.audience, AUDIENCES, str(o.audience, 30));
  const w = o.world;
  if (w && typeof w === 'object' && (str(w.name) || str(w.about))) out.world = { name: str(w.name, 60), about: str(w.about, 500), era: str(w.era, 60), shape: pick(w.shape, WORLD_SHAPES, 'continents'), climate: pick(w.climate, WORLD_CLIMATES, 'temperate') };
  const seen = new Set();
  const cast = list(o.cast).filter((c) => c && typeof c === 'object' && str(c.name) && !seen.has(str(c.name).toLowerCase()) && seen.add(str(c.name).toLowerCase())).slice(0, MAX_CAST).map((c) => ({ name: str(c.name, 60), role: pick(c.role, fieldOf('character', 'role').opts, 'Supporting'), gender: pick(c.gender, fieldOf('character', 'gender').opts), age: str(c.age, 12), concept: str(c.concept, 300) }));
  if (cast.length) out.cast = cast;
  const s = o.story, beats = s && typeof s === 'object' ? Object.fromEntries(BEATS.map(([k]) => [k, str(s[k], 600)]).filter(([, v]) => v)) : {};
  if (Object.keys(beats).length) out.story = beats;
  return out;
}

// The three story boxes as one text: the story script itself when no AI writes it, the direction when one does.
export const beatsText = (b = {}, labels) => BEATS.filter(([k]) => str(b[k])).map(([k, l]) => (labels ? `${l}: ${String(b[k]).trim()}` : String(b[k]).trim())).join('\n\n');

export const inWizard = (series) => !!series?.data?.wizard && !series.data.wizard.done;
// Empty and never offered the wizard, like a series made before there was one.
const untouched = ({ data: d = {}, counts = {} }) => !d.wizard && !['logline', 'artStyle', 'story'].some((k) => str(d[k])) && !d.arcs?.length && !Object.values(counts).some(Boolean);
// The page a series from the list opens on.
export const doorOf = (s) => (inWizard(s) || untouched(s) ? 'start' : 'home');
