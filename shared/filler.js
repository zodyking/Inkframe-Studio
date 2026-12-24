// Filler people: guards, shopkeepers, classmates. They have no record and no name, only what they are.
// Stored as "extra:gate guard" wherever a speaker id goes, so their lines are never taken for the narrator's.
const PRE = 'extra:';
export const isExtra = (v) => typeof v === 'string' && v.startsWith(PRE) && v.length > PRE.length;
export const extraLabel = (v) => (isExtra(v) ? v.slice(PRE.length) : '');
export const asExtra = (label) => { const t = String(label || '').replace(/^\s*extra\s*:\s*/i, '').replace(/[\s"“”()[\]]+/g, ' ').trim().slice(0, 40); return t ? PRE + t : ''; };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
// Who says a line, for people to read.
export const speakerName = (g, v) => g?.[v]?.name || cap(extraLabel(v));

const NOBODY = /^(narrat(or|ion|ive)|voice[- ]?over|v\.?o\.?|captions?|none|nobody|null|n\/?a|unknown|empty|-+)?$/i;
const JOBS = /\b(guards?|soldiers?|villagers?|towns?(folk|people|man|woman)|citizens?|merchants?|vendors?|shopkeepers?|keepers?|clerks?|waite?r(ess)?|barkeeps?|bartenders?|innkeepers?|cooks?|servants?|maids?|butlers?|students?|classmates?|pupils?|teachers?|nurses?|doctors?|medics?|drivers?|sailors?|crew(man|men|mate)?|fisher(man|woman|men)|farmers?|miners?|workers?|messengers?|scouts?|bandits?|thugs?|thie(f|ves)|raiders?|pirates?|henchm[ae]n|goons?|grunts?|recruits?|trainees?|officers?|police(man|woman|men)?|cops?|reporters?|announcers?|referees?|priests?|monks?|elders?|old|young|little|m[ae]n|wom[ae]n|boys?|girls?|kids?|child(ren)?|passer-?s?by|passersby|bystanders?|onlookers?|strangers?|crowds?|customers?|guests?|voices?|someone|everyone|fighters?|ninjas?|warriors?|wardens?|hunters?|knights?|attendants?|patrons?|travell?ers?|beggars?|orphans?|refugees?|prisoners?|neighbou?rs?|members?|extras?)\b/i;
// What a writer's name for somebody without a record means: nobody (the narrator), or a filler person.
// A proper name they made up is not kept: it would only bring in somebody from another story.
export function readExtra(name) {
  const t = String(name ?? '').trim();
  if (NOBODY.test(t)) return '';
  if (isExtra(t) || /^extra\s*:/i.test(t)) return asExtra(t);
  return JOBS.test(t) ? asExtra(t.replace(/^(an?|the)\s+/i, '')) : asExtra('stranger');
}

// The filler people of a panel or shot: whoever was listed, and whoever speaks.
export const extrasOf = (f) => [...new Map([...(f?.extras || []), ...(f?.dialogue || []).filter((d) => d.text?.trim()).map((d) => d.speaker)].filter(isExtra).map((x) => [extraLabel(x).toLowerCase(), extraLabel(x)])).values()];

const GROUP = /\b(crowd|everyone|people|folk|villagers|soldiers|guards|students|children|kids|men|women|bandits|thugs|customers|guests|onlookers|passersby|townspeople|members|recruits|voices)\b/i;
const pick = (list, n) => list[n % list.length];
// A plain look worked out from what they are and where they appear, so the same guard looks the same all chapter
// without a design, and nobody mistakes them for a main character.
export function fillerLook(label, seed = '') {
  if (GROUP.test(label)) return 'ordinary people with plain faces, dark hair and simple clothes that fit the place, none standing out';
  let h = 7; for (const c of `${label.toLowerCase()}|${seed}`) h = (h * 31 + c.codePointAt(0)) >>> 0;
  const old = /\b(old|elder|elderly|grand\w+)\b/i.test(label);
  const hair = pick(['short', 'cropped', 'neat side-parted', 'plain straight', 'short messy'], h >>> 2), color = old ? 'grey' : pick(['black', 'dark brown', 'brown'], h >>> 5), build = pick(['average build', 'thin', 'stocky', 'broad'], h >>> 9);
  return `${hair} ${color} hair, ${build}, a plain forgettable face with small simple eyes, ordinary clothes for what they do, nothing that stands out`;
}
export const extraLines = (f, seed) => extrasOf(f).map((x) => `Background extra, ${x}: ${fillerLook(x, seed)}`);
// Everyday voices, just as steady and just as forgettable.
export const extraVoice = (label) => (/\b(girl|boy|child|kid)\b/i.test(label) ? 'an ordinary child\'s voice' : /\b(old|elder|elderly)\b/i.test(label) ? 'an ordinary elderly voice' : /\b(woman|waitress|maid|lady)\b/i.test(label) ? 'an ordinary woman\'s voice' : 'an ordinary adult voice') + ', nothing distinctive';

export const FILLER_RULE = 'Small parts (guards, shopkeepers, classmates, villagers, messengers, crowds) go to nameless filler people, plain and forgettable. Call them by what they are, and the same person by the same words every time, written "Extra: gate guard", also when they speak or are listed in cast. Never use a cast member for a small part that is beneath their role, and never invent a named character.';
