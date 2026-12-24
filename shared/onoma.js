// Sound effects as manga letters them. Writers often describe a sound ("Organ. Voices sing."); drawn word for word
// that puts the description on the page, so a description becomes the sound it makes, or nothing at all.

// Words that are sounds themselves, without endings.
const SOUNDS = new Set(`ack ah aagh achoo argh awoo bam bang bash beep biff bing bash bleep blam blip boing bong bonk boo boom bop brr brrr bump burp buzz bwoom bwoosh bzzt caw chime chatter chirp chomp choo clack clang clank clap clash clatter click clink clip clop clomp clonk clunk crack crackle crash creak crinkle croak crunch cuckoo ding doki dong don doom drip drone drum dun eek fizz flap flick flip flop flutter fshh fwip fwoom fwoosh fwap gah gasp giggle glug gong grind groan growl grr grumble gulp gurgle hah ha hiss hoot honk howl huff hum jangle jingle kaboom kapow kablam kachunk klang klik knock kra krak krakoom krash krrsh krsh kshh meow moan moo munch murmur mutter neigh oof oink pant patter phew ping plink plip plonk plop poof pop pow puff purr quack rap rattle ratatat ring rip roar rumble rustle scrape scratch screech shh shing shuffle sizzle skrrt skid slam slap slash slice slosh slurp smack smash snap snarl sniff sniffle snip snore snort sob splash splat splosh sputter squawk squeak squeal squeeze squelch squish stomp swish swoosh tap tchk thok throb thud thump thunk thwack thwip tick tinkle ting tink tock toot tromp tsk tweet twang twinkle ugh vroom vrr vwoom waah wham whack wheeze whimper whine whip whirr whiz whomp whoosh whump woof wooo woosh yelp yip zap zing zip zoom zzt`.split(/\s+/));
// What things sound like, when only the thing is named. First match wins.
const MADE_BY = [
  [/\b(silen(t|ce)|quiet|no sound|soundless|hush)/i, ''],
  [/\b(church |temple |tower )?bells?\b|\bgong\b/i, 'DONG'], [/\bdoorbell/i, 'DING DONG'], [/\borgan\b/i, 'VWOOOM'], [/\bthunder/i, 'KRAKOOOM'], [/\blightning/i, 'KRRAKK'],
  [/\b(gun ?shots?|guns?|rifles?|pistols?)\b/i, 'BANG'], [/\bexplo(sion|de)/i, 'BOOOM'], [/\b(foot ?steps?|walking|steps)\b/i, 'TAP TAP'], [/\b(running|sprint\w*)\b/i, 'TMP TMP TMP'], [/\bheart ?beats?|\bheart\b|\bpulse\b/i, 'BA-DUMP'],
  [/\b(downpour|rain\w*)\b/i, 'SHAAAA'], [/\bwind\b|\bgust/i, 'FWOOOO'], [/\bwaves?\b|\bsurf\b|\bsea\b/i, 'ZSHHH'], [/\bdoors?\b.*\b(shut|close[sd]?|closing)\b/i, 'SLAM'], [/\bdoors?\b|\bhinges?\b|\bfloorboards?\b/i, 'CREEEAK'],
  [/\b(phone|telephone)\b/i, 'RIIING'], [/\balarm|\bsiren/i, 'WEEEOOO'], [/\b(engine|motor|car|truck|motorbike|motorcycle)\b/i, 'VROOOM'], [/\btrain\b/i, 'KA-CHUNK KA-CHUNK'], [/\b(glass|window|mirror|vase)\b.*\b(break|broke|shatter|smash|crack)|\b(break|shatter)\w* (glass|window)/i, 'KRSSSH'], [/\bclock\b|\bwatch\b/i, 'TICK TOCK'],
  [/\bapplau/i, 'CLAP CLAP CLAP'], [/\b(sword|blade|katana|knife)s?\b/i, 'SHIIING'], [/\b(fire|flames?)\b/i, 'FWOOOSH'], [/\b(static|radio|electric\w*|sparks?)\b/i, 'KZZZT'], [/\b(typing|typewriter|keyboard)\b/i, 'CLACK CLACK'], [/\bchains?\b/i, 'KLINK'], [/\bwings?\b/i, 'FWAP FWAP'],
];
const ENDINGS = [(w) => w, (w) => w.replace(/s$/, ''), (w) => w.replace(/es$/, ''), (w) => w.replace(/(ing|ed)$/, ''), (w) => w.replace(/(ing|ed)$/, 'e'), (w) => w.replace(/(.)\1(ing|ed)$/, '$1')];
const squeeze = (w) => w.replace(/(.)\1+/g, '$1');
const FLAT = new Set([...SOUNDS].map(squeeze));
const NOT = new Set(['mmm', 'www', 'hmm']);
const COMMON = new Set('by my why try sky fly dry cry shy sly spy fry the'.split(' '));
const stem = (w) => ENDINGS.map((f) => f(w)).find((x) => SOUNDS.has(x));
// A word nobody would say, only hear: stretched letters, or no vowels at all.
const invented = (w) => !NOT.has(w) && !COMMON.has(w) && (/([a-z])\1\1/.test(w) || (/^[^aeiouy]{3,}$/.test(w)) || FLAT.has(squeeze(w)) && /(.)\1/.test(w));
// Halves of a sound, which mean nothing alone: "ka-chunk", "ba-dump".
const HALVES = new Set('ka ba da ra ta chunk koom dump tat taka goro zu do'.split(' '));
const KANA = /^[\u3040-\u30ff\u31f0-\u31ff\uff66-\uff9fー〜～っッ!！?？…・\s]+$/;

export function soundOf(text) {
  const raw = String(text || '').replace(/^\s*(sfx|sound( effects?)?|fx)\s*[:\-–]\s*/i, '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  if (KANA.test(raw)) return raw;
  const words = raw.toLowerCase().split(/[^a-z']+/).filter(Boolean);
  if (!words.length) return '';
  const heard = (w) => invented(w) || SOUNDS.has(w);
  // Already lettered as a sound: "KRA-KOOM!", "tap tap".
  if (words.length <= 6 && words.every((w) => heard(w) || HALVES.has(w)) && words.some((w) => heard(w) || w === 'ba' || w === 'ka')) return raw.replace(/[.,;]+$/, '');
  if (/\b(silen(t|ce)|no sound|soundless)\b/i.test(raw)) return '';
  // A sound named inside a description: "The door creaks open", "a loud CRASH".
  const named = [...new Set(words.map((w) => (invented(w) ? w : stem(w))).filter(Boolean))];
  if (named.length) return named.slice(0, 2).join(' ').toUpperCase();
  return MADE_BY.find(([re]) => re.test(raw))?.[1] || '';
}
