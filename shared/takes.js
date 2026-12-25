// Looking at finished art: what a picture or clip is asked to show, and which answers mean it came out broken.
// Only plain facts count (somebody missing or doubled, the wrong place, a cut, words nobody wrote), never taste.
import { peopleIn } from './continuity.js';
import { extrasOf } from './filler.js';
import { SIZES, seen } from './stage.js';

const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
// The shot's own words ask for somebody besides the cast.
const OTHERS = /\b(people|persons?|crowds?|passers?-?by|pedestrians|customers|guests|villagers|child(?:ren)?|kids?|strangers?|others|couples?|famil(?:y|ies)|audience|students?|onlookers|figures?|soldiers?|guards?|m[ae]n|wom[ae]n|boys?|girls?|someone|somebody|everyone|friends?|hands?|silhouettes?|enem(?:y|ies)|army|bod(?:y|ies)|portraits?|statues?)\b/i;
const TALK = /\b(laugh|giggl|shout|scream|yell|sing|whisper|talk|speak|say|said|call|cheer|cry|cries|sob|chant|mutter|roar)\w*/i;

// Who the camera is set up to see, by name.
export function onScreen(g, f) {
  if (f.shot === 'Insert' || f.shot === 'Extreme close-up') return [];
  const people = peopleIn(g, f), talker = f.off && (f.dialogue || []).find((d) => d.speaker && d.text)?.speaker;
  return seen(f, people).filter((x) => x.inside && x.id !== talker).map((x) => g[x.id].name);
}

const who = (g, f) => (f.cast || []).filter((c) => g[c.id]).map((c) => { const d = g[c.id].data || {}; const look = [d.gender, d.hair].filter((x) => typeof x === 'string' && x.trim()).join(', '); return `${g[c.id].name}${look ? ` (${look.slice(0, 90)})` : ''}`; });
const RULES = 'Judge only what is plainly visible. Ignore style, color, beauty and small differences in faces or clothes. When something is hard to tell, answer "unsure", 0, false or an empty list. Reply with JSON only.';
const FIX = '"fix":"when something is wrong: one short sentence saying what must be seen instead, in positive words, else empty"';

// f: the settled shot. opens: the picture is the first frame of a clip.
export function stillQuestion(g, f, { opens } = {}) {
  const loc = g[f.location], cast = who(g, f);
  return [
    'This picture was drawn for one shot of an anime episode.',
    `Asked for: ${f.action || 'a quiet moment'}${opens ? '. It is the first frame, so the action has not happened yet' : ''}`,
    `Characters: ${cast.length ? list(cast) : 'none'}`, extrasOf(f).length ? `Also there, unnamed: ${list(extrasOf(f))}` : '', loc ? `Place: ${[loc.name, loc.data?.kind].filter(Boolean).join(', ')}` : '',
    RULES,
    `Shape: {"people":"how many people are visible, any size","missing":["names from Characters that are not in the picture"],"twice":["names drawn more than once"],"action":"${opens ? 'yes | unsure | finished (only when the request names a clear movement and the picture already shows its end)' : 'yes | partly | no (the picture shows something else entirely) | unsure'}","place":"yes | no (clearly a different kind of place) | unsure","broken":"a serious drawing fault such as an extra limb, a picture split into panels, or writing across it, in under ten words, else empty",${FIX}}`,
  ].filter(Boolean).join('\n');
}

export function clipQuestion(g, f, { lines = [], move = 'Static', hears } = {}) {
  const cast = who(g, f);
  return [
    'This clip was made for one shot of an anime episode. Watch it to the last frame.',
    `Asked for: ${f.action || 'a quiet moment with small movements'}`, `Camera: ${move}`, `Characters: ${cast.length ? list(cast) : 'none'}`,
    RULES,
    `Shape: {"missing":["names who vanish for no reason, though the request keeps them in the shot"],"twice":["names who appear as two people at once"],"action":"yes | partly | no (the main movement never happens) | unsure","camera":"static | push in | pull out | rise | lower | other | unsure, comparing the background in the first and last frame","cuts":"true when the clip jumps to another shot","broken":"a serious fault such as a body melting or a face changing into another person, in under ten words, else empty",${hears ? `"heard":"every spoken word you can hear, exactly, in the language spoken, else empty","talker":"${lines.length ? 'name from Characters whose mouth speaks, or unsure' : 'empty'}",` : ''}${FIX}}`,
  ].join('\n');
}

// A clip that holds several shots, asked about shot by shot. fs: the settled shots. times: where each starts, and the end.
export function runQuestion(g, fs, { times, lines = [], hears } = {}) {
  return [
    `This clip holds ${fs.length} shots of an anime episode, one after another. Watch it to the last frame.`,
    ...fs.map((f, i) => `Shot ${i + 1}, about ${Math.round(times[i] * 10) / 10} to ${Math.round(times[i + 1] * 10) / 10} s: ${f.action || 'a quiet moment with small movements'}. Characters: ${who(g, f).length ? list(who(g, f)) : 'none'}`),
    RULES, 'The cuts may land up to a second early or late; that is fine.',
    `Shape: {"shots":[{"shot":1,"shown":"yes | no (nothing like this shot is anywhere in the clip) | unsure","missing":["names from its Characters who should be seen in it and are not"],"twice":["names who appear as two people at once"],"action":"yes | partly | no (the main movement never happens) | unsure","broken":"a serious fault such as a body melting, a face changing into another person, or the picture splitting into panels, in under ten words, else empty",${hears ? `"heard":"every word spoken during it, exactly, in the language spoken, else empty","talker":"${lines.some((l) => l.length) ? 'name of the character whose mouth speaks, or unsure' : 'empty'}",` : ''}${FIX}}]}`,
  ].join('\n');
}
// One verdict per shot.
export function judgeRun(g, fs, a = {}, { lines = [], hears } = {}) {
  const rows = Array.isArray(a?.shots) ? a.shots.filter((x) => x && typeof x === 'object') : [];
  return fs.map((f, i) => {
    const row = rows.find((x) => +x.shot === i + 1); if (!row) return { bad: [], fix: '' };
    if (is(row.shown, 'no')) return verdict(row, [{ kind: 'action', text: 'The shot is missing from the clip' }]);
    return judgeClip(g, f, { ...row, camera: undefined, cuts: false }, { lines: lines[i] || [], hears });
  });
}

// ---------- Words ----------
// Latin words are compared whole; scripts written without spaces, letter by letter.
export const words = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[’‘]/g, "'").match(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]|[\p{L}\p{N}][\p{L}\p{M}\p{N}']*/gu) || [];
// How much of the line was heard, in order, and how many words were heard beside it.
export function heardLine(heard, line) {
  const h = words(heard), t = words(line), prev = new Array(t.length + 1).fill(0);
  for (const w of h) { let diag = 0; for (let j = 1; j <= t.length; j++) { const up = prev[j]; prev[j] = w === t[j - 1] ? diag + 1 : Math.max(up, prev[j - 1]); diag = up; } }
  return { share: t.length ? prev[t.length] / t.length : 1, extra: Math.max(0, h.length - t.length) };
}

// ---------- Verdicts ----------
const named = (x, names) => [].concat(x || []).filter((n) => typeof n === 'string').map((n) => names.find((y) => y.toLowerCase() === n.trim().toLowerCase())).filter(Boolean);
const text = (x) => (typeof x === 'string' && !/^(none|no|n\/a|empty|unsure|nothing)?\.?$/i.test(x.trim()) ? x.trim().replace(/\.$/, '').slice(0, 90) : '');
const is = (x, v) => String(x ?? '').trim().toLowerCase().split(/[\s(|]/)[0] === v;
const OPPOSITE = { 'Push in': 'pull out', 'Pull out': 'push in', 'Crane up': 'lower', 'Crane down': 'rise' };
const verdict = (a, bad) => ({ bad, fix: bad.length ? text(a.fix) : '' });

export function judgeStill(g, f, a = {}, { opens } = {}) {
  const names = (f.cast || []).map((c) => g[c.id]?.name).filter(Boolean), bad = [], add = (kind, t) => bad.push({ kind, text: t });
  const gone = named(a.missing, names).filter((n) => onScreen(g, f).includes(n)), twice = named(a.twice, names);
  if (gone.length) add('people', `${list(gone)} ${gone.length > 1 ? 'are' : 'is'} missing`);
  if (twice.length) add('people', `${list(twice)} drawn twice`);
  if (!names.length && parseInt(a.people, 10) > 0 && !OTHERS.test(f.action || '') && !extrasOf(f).length && !(f.dialogue || []).some((d) => d.speaker)) add('people', 'Somebody is in an empty shot');
  if (opens ? is(a.action, 'finished') : is(a.action, 'no')) add('action', opens ? 'Starts with the action already over' : 'Shows something else');
  if (is(a.place, 'no')) add('place', 'Wrong place');
  if (text(a.broken)) add('broken', text(a.broken));
  return verdict(a, bad);
}

export function judgeClip(g, f, a = {}, { lines = [], move = 'Static', hears } = {}) {
  const names = (f.cast || []).map((c) => g[c.id]?.name).filter(Boolean), bad = [], add = (kind, t) => bad.push({ kind, text: t });
  const gone = named(a.missing, names).filter((n) => onScreen(g, f).includes(n)), twice = named(a.twice, names);
  if (gone.length) add('people', `${list(gone)} ${gone.length > 1 ? 'vanish' : 'vanishes'}`);
  if (twice.length) add('people', `${list(twice)} appears twice`);
  if (is(a.action, 'no')) add('action', "The action doesn't happen");
  if (OPPOSITE[move] && String(a.camera || '').trim().toLowerCase() === OPPOSITE[move]) add('camera', 'Camera moves the wrong way');
  if (a.cuts === true || a.cuts === 'true') add('cut', 'Cuts to another shot');
  if (text(a.broken)) add('broken', text(a.broken));
  if (hears && typeof a.heard === 'string') {
    const said = lines.map((d) => d.text).join(' '), { share, extra } = heardLine(a.heard, said), n = words(said).length;
    if (lines.length) {
      if (share < 0.6) add('speech', words(a.heard).length ? `Says the wrong words: "${a.heard.trim().slice(0, 60)}"` : 'The line is not spoken');
      else if (extra >= Math.max(3, n * 0.35)) add('speech', 'Says more than the line');
      const one = [...new Set(lines.map((d) => d.speaker))], speaker = one.length === 1 && g[one[0]]?.name, talker = named(a.talker, names)[0];
      if (speaker && talker && talker !== speaker && names.includes(speaker) && lines[0].kind !== 'thought') add('speech', `${talker} speaks ${speaker}'s line`);
    } else if (words(a.heard).length >= 4 && !TALK.test(f.action || '')) add('speech', 'Somebody talks without a line');
  }
  return verdict(a, bad);
}

// ---------- Kept with the shot ----------
// f.check = { image: { of, bad, fix, ok }, video: {...} }. of: the take it was said about. ok: the user is fine with it.
export function flagged(f, kind) {
  const c = f?.check?.[kind];
  return c && c.of === f[kind] && !c.ok && c.bad?.length ? c : null;
}
// Added to the prompt when a flagged take is made again: the one thing that went wrong, as something to show.
export const remedy = (c) => (c ? `Most important in this take: ${c.fix || c.bad.map((x) => REMEDY[x.kind]).filter(Boolean).join('. ')}` : '');
const REMEDY = {
  people: 'every character named here appears exactly once and stays visible', action: 'the action described is clearly seen', place: 'the setting matches its description', camera: 'the camera moves exactly as described',
  cut: 'one continuous take from a single camera', broken: 'clean anatomy and one whole picture', speech: 'only the written line is spoken, once, word for word, by the character named',
};
export const allow = (f, kind) => ({ ...f.check, [kind]: { ...f.check?.[kind], ok: true } });

// Every clip made for a shot, newest last: [{ video, spoken, seconds, filmed }].
export function addReel(f, reel) {
  const past = f.reels?.length ? f.reels : f.video ? [reelOf(f)] : [];
  return [...past.filter((r) => r.video !== reel.video), reel].slice(-6);
}
const reelOf = (f) => ({ video: f.video, spoken: f.spoken === f.video, filmed: f.filmed, ...(f.seek ? { seek: f.seek } : {}), ...(f.duration ? { duration: f.duration } : {}) });
export const reelSet = (r) => ({ video: r.video, spoken: r.spoken ? r.video : undefined, filmed: r.filmed, seek: r.seek || undefined, loose: undefined, ...(r.duration ? { duration: r.duration } : {}) });
