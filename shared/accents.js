// Accents that can be heard at once: how each one turns the sounds of English into its own, and whose voice carries it.
// Sounds are written the way Kokoro reads them: A I O Q W Y are the vowels of day, my, go (American), go (British), now, boy.
const V = 'AIOQWYaeiouyæøœɐɑɒɔəɛɜɤɨɪɯʊʌᵊᵻ', C = 'bcdfhjklmnpstvwxzçðŋɖɡɣɲɳɸɹɻɾʁʂʃʈʋʎʒʔʤʧʦβθχr', S = "[ˈˌ]?";
const re = (s) => new RegExp(s.replace(/V/g, `[${V}]`).replace(/C/g, `[${C}]`).replace(/S/g, S), 'gu');
const rules = (l) => l.map(([a, b, n = 1]) => [re(a), b, n]);
// How thick: a rule is used from this strength up. 1 is what gives the accent away, 3 is what costs understanding.
export const STRENGTHS = ['Light', 'Medium', 'Strong'];
const from = (n, l) => l.map(([a, b]) => [a, b, n]);
// Pairs shared by many languages.
const FLAT = [['ː', ''], ['ɪ|ᵻ', 'i'], ['ʊ', 'u'], ['Q|O', 'o'], ['A', 'e'], ['ɒ', 'ɔ'], ['ʌ|ɐ', 'a']];
const HARD = [['b(ᵊ?z?)$', 'p$1'], ['d$', 't'], ['ɡ$', 'k'], ['v$', 'f'], ['z$', 's'], ['ʒ$', 'ʃ'], ['ʤ$', 'ʧ']]; // the last sound loses its voice
const DENTAL = [['θ', 't'], ['ð', 'd']], HISS = [['θ', 's'], ['ð', 'z']];
const AUS = [['A', 'æI'], ['iː', 'əi'], ['Q', 'ʌʊ'], ['W', 'æʊ'], ['(?<=V)t(?=[əɪiᵊ])', 'ɾ'], ['ɑː', 'aː']];
// from: 'us' keeps every written r, 'gb' drops it before consonants. m, f: the ready-made voices that suit it.
const UK = { m: ['bm_george', 'bm_fable', 'bm_lewis', 'bm_daniel'], f: ['bf_emma', 'bf_isabella', 'bf_alice', 'bf_lily'] };
const say = (base, voices, list) => ({ from: base, voices, rules: rules(list) });
export const SOUNDS = {
  'British RP': say('gb', UK, []),
  Cockney: say('gb', UK, [['^(S)h', '$1'], ['θ', 'f'], ['(?<=.)ð', 'v'], ['I', 'Y'], ['A', 'I'], ['iː', 'əi'], ['W', 'æə'], ['Q', 'ʌʊ'], ['(?<=V|ː|n|l)t(?=[əɪiᵊ]|$)', 'ʔ'], ['ᵊl(?=C|$)', 'ʊ'], ['(?<=V|ː)l(?=C|$)', 'ʊ'], ['ɪŋ$', 'ɪn']]),
  'Northern English': say('gb', UK, [['ʌ', 'ʊ'], ['ɑː(?=[fsθn])', 'a'], ['A', 'eː'], ['Q', 'oː'], ['ɪŋ$', 'ɪn']]),
  Scottish: say('us', UK, [['ɾ', 't'], ['ɜɹ', 'ɛr'], ['əɹ', 'ər'], ['ɹ', 'r'], ['ʊ|u', 'y'], ['A', 'eː'], ['O', 'oː'], ['ɑ', 'ɔ'], ['æ', 'a'], ['W', 'ʌu'], ['I', 'ʌi'], ['ɪŋ$', 'ɪn']]),
  Irish: say('us', UK, [['ɾ', 't'], ['θ', 't'], ['ð', 'd'], ['ʌ', 'ʊ'], ['A', 'eː'], ['O', 'oː'], ['I', 'ɔi'], ['ɑ', 'a'], ['æ', 'a'], ['ɜɹ', 'ʊɹ'], ['ɪŋ$', 'ɪn']]),
  Welsh: say('gb', UK, [['ɹ', 'r'], ['A', 'eː'], ['Q', 'oː'], ['ʌ', 'ə'], ['I', 'əi'], ['W', 'əu'], ['(?<=V)([tpk])(?=V)', '$1ː'], ['ɪə$', 'iːə']]),
  Australian: say('gb', UK, [...AUS, ['I', 'ɒI'], ['a(?!ː)', 'ɛ'], ['ɪz$', 'əz']]),
  'New Zealand': say('gb', UK, [...AUS, ['I', 'ɒI'], ['ɛː', 'iə'], ['ɪə', 'eə'], ['ɪ(?!ə)', 'ə'], ['ɛ(?!ː)', 'ɪ'], ['a(?!ː)', 'ɛ']]),
  'South African': say('gb', UK, [['ɹ', 'ɾ'], ['ɑː', 'ɔː'], ['a', 'ɛ'], ['I', 'aː'], ['A', 'əi'], ['Q', 'ʌː'], ['W', 'aːu'], ['(?<=[^kɡh])ɪ(?!ə|ŋ)', 'ə'], ['ɪə', 'eː']]),
  'Rural English': say('us', UK, [['ɾ', 't'], ['^(S)h', '$1'], ['I', 'ɔi'], ['A', 'æi'], ['æ', 'aː'], ['ɑ', 'aː'], ['^(S)s(?=V)', '$1z'], ['^(S)f(?=V)', '$1v'], ['ɹ', 'ɹɹ'], ['ɪŋ$', 'ɪn']]),
  'Neutral American': say('us', null, []),
  'Southern American': say('us', null, [['I(?![ptkfsθʃʧ])', 'aː'], ['ɛ(?=n)', 'ɪ'], ['æ', 'æə'], ['A', 'æi'], ['O', 'əO'], ['ɪŋ$', 'ɪn'], ['Y', 'ɔə']]),
  'New York': say('us', null, [['ɔɹ', 'oə'], ['ɑɹ', 'ɒə'], ['ɜɹ(?=C)', 'ɜi'], ['əɹ$', 'ə'], ['ɛɹ$', 'ɛə'], ['ɪɹ$', 'iə'], ['ɔ', 'ʊə'], ['θ', 't'], ['ð', 'd'], ['æ', 'ɛə'], ['I', 'ɒi']]),
  Midwestern: say('us', null, [['æ', 'eə'], ['ɑ', 'a'], ['O', 'oː'], ['ʌ', 'ɔ'], ['ɔ', 'ɑ']]),
  Canadian: say('us', null, [['W(?=[ptkfsθʃʧ])', 'ʌu'], ['I(?=[ptkfsθʃʧ])', 'ʌi'], ['æ', 'a'], ['O', 'oː'], ['ɑɹ', 'ɔɹ']]),
  'African American': say('us', { m: ['am_onyx', 'am_michael', 'am_adam', 'am_puck'], f: ['af_nova', 'af_kore', 'af_sky', 'af_alloy'] }, [['θ$', 'f'], ['^ð', 'd'], ['ð', 'v'], ['I(?![ptkfsθʃʧ])', 'aː'], ['ɪŋ$', 'ɪn'], ['(?<=[sfpkn])[td]$', ''], ['(?<=[ɔɑəɛ])ɹ(?=C|$)', 'ə'], ['ɛ(?=n)', 'ɪ']]),
  Jamaican: say('gb', UK, [['θ', 't'], ['ð', 'd'], ['^(S)h', '$1'], ['ʌ', 'ɔ'], ['A', 'eː'], ['Q', 'oː'], ['ɒ', 'a'], ['ə$', 'a'], ['W', 'ɔu'], ['ɪŋ$', 'ɪn'], ['(?<=[sfkpn])[td]$', '']]),
  Nigerian: say('gb', UK, [['θ', 't'], ['ð', 'd'], ['ʌ', 'ɔ'], ['ɜː', 'ɛ'], ['ə', 'a'], ['ɒ', 'ɔ'], ['A', 'e'], ['Q', 'o'], ['ɪ', 'i'], ['ʊ', 'u'], ['ː', ''], ['ɹ', 'r']]),
  Indian: say('us', { m: ['hm_omega', 'hm_psi'], f: ['hf_alpha', 'hf_beta'] }, [['ɾ|t', 'ʈ'], ['d', 'ɖ'], ['θ', 'tʰ'], ['ð', 'd'], ['v|w', 'ʋ'], ['ɹ', 'ɾ'], ['A', 'eː'], ['O', 'oː'], ['ɑ', 'aː'], ['ɜ', 'ə'], ['z$', 's']]),
  Singaporean: say('gb', { m: ['zm_yunxi', 'zm_yunyang'], f: ['zf_xiaoxiao', 'zf_xiaoyi'] }, [['θ$', 'f'], ['θ', 't'], ['ð', 'd'], ['A', 'e'], ['Q', 'o'], ['ː', ''], ['ɪ', 'i'], ['a', 'ɛ'], ['(?<=[sfkpn])[td]$', ''], ...HARD]),
  Filipino: say('us', { m: ['em_alex', 'em_santa'], f: ['ef_dora'] }, [...DENTAL, ['f', 'p'], ['v', 'b'], ['z|ʒ', 's'], ['ɾ', 't'], ['ɹ', 'ɾ'], ['æ|ɑ|ə|ʌ', 'a'], ['ɜ', 'ɛ'], ...FLAT]),
  Japanese: say('us', { m: ['jm_kumo'], f: ['jf_alpha', 'jf_gongitsune', 'jf_nezumi', 'jf_tebukuro'] }, [['θ', 's'], ['ð', 'z'], ['ɜɹ|əɹ', 'aː', 2], ['ɔɹ', 'oː', 2], ['ɑɹ', 'aː', 2], ['(?<=[ɛɪiʊu])ɹ', 'a', 2], ['(?<!^S)ɹ', 'ɾ'], ['ɹ', 'ɾ', 3], ['l', 'ɾ', 3], ['v', 'b', 2], ['æ', 'a'], ['ʌ', 'a', 2], ['O', 'oː', 2], ['A', 'eː', 2], ['ɑ', 'a', 3], ['ɔ', 'o', 3], ['ɪ|ᵻ', 'i', 3], ['ʊ|u', 'ɯ', 3], ['f', 'ɸ', 3], ['([kɡsbpmzɸ])$', '$1ɯ', 3]]),
  Korean: say('us', { m: ['jm_kumo'], f: ['jf_alpha', 'jf_nezumi'] }, [['θ', 's'], ['ð', 'd', 3], ['ɾ', 't', 2], ['ɜɹ|əɹ', 'ʌ', 2], ['(?<=[ɛɪiʊuɔɑ])ɹ(?=C|$)', 'ʌ', 3], ['(?<!^S)ɹ', 'ɾ'], ['ɹ', 'ɾ', 3], ['æ', 'ɛ'], ['v', 'b', 2], ['f', 'p', 3], ['z|ʒ', 'ʤ', 3], ['O', 'oː', 2], ['A', 'eː', 2], ...from(3, FLAT), ['ə', 'ɯ', 3], ['([ʃʧ])$', '$1i', 3]]),
  Chinese: say('us', { m: ['zm_yunjian', 'zm_yunxi', 'zm_yunyang'], f: ['zf_xiaoxiao', 'zf_xiaobei', 'zf_xiaoni', 'zf_xiaoyi'] }, [['θ', 's', 2], ['ð', 'z', 3], ['ð', 'd', 2], ['v', 'w', 3], ['ɾ', 't', 2], ['æ', 'ɛ'], ['z$', 's', 2], ['ɹ', 'ɻ', 2], ['ᵊl$', 'o', 3], ['(?<=V)l$', 'o', 3], ['(?<=[ns])[td]$', '', 3], ['d$', 't', 3], ['ʃ', 'ʂ', 3], ...from(3, FLAT)]),
  French: say('us', { m: ['bm_fable', 'im_nicola'], f: ['ff_siwis'] }, [['h', '', 2], ['θ', 's', 2], ['ð', 'z', 3], ['ʧ', 'ʃ', 3], ['ʤ', 'ʒ', 2], ['ɾ', 't'], ['ɜɹ|əɹ', 'œɹ', 2], ['(?<=C)ɹ', 'ʁ', 2], ['^(S)ɹ', '$1ʁ', 3], ['æ', 'a'], ['ʌ', 'ɔ', 3], ['ɪŋ', 'iŋ'], ['A', 'e', 2], ['Q|O', 'o'], ...from(3, FLAT)]),
  German: say('us', { m: ['bm_daniel', 'bm_lewis'], f: ['bf_emma', 'bf_alice'] }, [['θ', 's', 2], ['ð', 'z', 3], ['w', 'ʋ'], ['ɾ', 't'], ['ɜɹ', 'ɜː', 2], ['əɹ$', 'ɐ'], ['(?<=[^ə])ɹ(?=C|$)', 'ɐ', 3], ['æ', 'ɛ', 3], ['A', 'eː', 2], ['O', 'oː', 2], ['ʤ', 'ʧ', 3], ...from(3, HARD)]),
  Italian: say('us', { m: ['im_nicola'], f: ['if_sara'] }, [...DENTAL, ['h', '', 2], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr', 2], ['ɹ', 'r'], ['æ', 'ɛ', 2], ['ə|ᵊ', 'a', 3], ['ɑ', 'ɔ', 2], ...from(3, FLAT), ['ˈ(V)(?=C(?:V|$))', 'ˈ$1ː', 2], ['([bdfɡkpstvzmʃʧʤ])$', '$1ə', 3]]),
  Spanish: say('us', { m: ['em_alex', 'em_santa'], f: ['ef_dora'] }, [['ð', 'd'], ['v', 'b'], ['z', 's'], ['ɾ', 't'], ['ɜɹ|əɹ', 'eɾ'], ['^(S)ɹ', '$1r'], ['ɹ', 'ɾ'], ['h', 'x'], ['ʃ', 'ʧ'], ['ʒ', 'ʤ'], ['^(S)s(?=[tpkmnlf])', 'es$1'], ['m$', 'n'], ['æ|ɑ|ə|ᵊ', 'a'], ['ɔ', 'o'], ['ɛ', 'e'], ...FLAT]),
  Mexican: say('us', { m: ['em_alex', 'em_santa'], f: ['ef_dora'] }, [...DENTAL, ['v', 'b'], ['z', 's'], ['ɾ', 't'], ['ɜɹ|əɹ', 'eɾ'], ['^(S)ɹ', '$1r'], ['ɹ', 'ɾ'], ['ʒ', 'ʃ'], ['^(S)s(?=[tpkmnlf])', 'es$1'], ['æ|ɑ|ə|ᵊ', 'a'], ['ɔ', 'o'], ['ɛ', 'e'], ...FLAT]),
  Portuguese: say('us', { m: ['pm_alex', 'pm_santa'], f: ['pf_dora'] }, [...DENTAL, ['ɾ', 't'], ['h', '', 3], ['^(S)ɹ', '$1ʁ', 3], ['ɹ', 'ɾ'], ['æ', 'ɛ', 2], ['s(?=C|$)', 'ʃ', 3], ['z$', 'ʃ', 2], ['ə', 'ɐ', 2], ['ɑ', 'ɔ', 2], ['l$', 'w', 2], ...from(3, FLAT.slice(0, 6))]),
  Brazilian: say('us', { m: ['pm_alex', 'pm_santa'], f: ['pf_dora'] }, [...DENTAL, ['ɾ', 't'], ['t(?=S?i)', 'ʧ', 2], ['d(?=S?i)', 'ʤ', 2], ['[td](?=S?ɪ)', 'ʧ', 3], ['^(S)ɹ', '$1h', 3], ['ɹ', 'ɾ'], ['æ', 'ɛ', 2], ['ə|ʌ', 'a', 3], ['ᵊl$|(?<=V)l$', 'w', 2], ['ɑ', 'ɔ', 2], ...from(3, FLAT), ['([bdfɡkptʃʧʤ])$', '$1i', 3]]),
  Russian: say('us', { m: ['bm_lewis', 'am_onyx'], f: ['bf_emma', 'bf_lily'] }, [['θ', 's', 2], ['ð', 'z', 3], ['w', 'v'], ['h', 'x'], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr', 3], ['ɹ', 'r'], ['æ', 'ɛ', 3], ['ŋ', 'nɡ', 3], ['ɑ', 'o', 3], ['A', 'ɛj', 2], ['I', 'aj', 2], ...from(3, FLAT), ['([ltdn])(?=[iɛ])', '$1ʲ', 3], ...from(3, HARD)]),
  Polish: say('us', { m: ['bm_daniel', 'am_adam'], f: ['bf_alice', 'bf_lily'] }, [['θ', 'f'], ['ð', 'd'], ['w', 'v'], ['h', 'x'], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr'], ['ɹ', 'r'], ['æ', 'ɛ'], ['ʃ', 'ʂ'], ['ŋ', 'nk'], ['ɑ', 'ɔ'], ['A', 'ɛj'], ['I', 'aj'], ['ə', 'a'], ...FLAT, ...HARD]),
  Arabic: say('us', { m: ['hm_psi', 'em_santa'], f: ['hf_beta', 'ef_dora'] }, [['p', 'b'], ['v', 'f'], ['ʧ', 'ʃ'], ['ʒ', 'ʤ'], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr'], ['ɹ', 'r'], ['h', 'χ'], ['ŋ', 'nɡ'], ['æ', 'aː'], ['ɑ', 'ɔ'], ['A', 'eː'], ['O', 'oː'], ['ɛ', 'i'], ['ə|ʌ', 'a']]),
  Turkish: say('us', { m: ['em_alex', 'im_nicola'], f: ['if_sara', 'ef_dora'] }, [...DENTAL, ['w', 'v'], ['ɾ', 't'], ['ɜɹ|əɹ', 'œɾ'], ['ɹ', 'ɾ'], ['ŋ', 'nɡ'], ['æ', 'ɛ'], ['ə', 'ɯ'], ['ɑ', 'a'], ...FLAT, ...HARD]),
  Greek: say('us', { m: ['em_santa', 'im_nicola'], f: ['if_sara'] }, [['ʃ', 's'], ['ʒ', 'z'], ['ʧ', 'ʦ'], ['ʤ', 'dz'], ['h', 'x'], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr'], ['ɹ', 'r'], ['æ|ɑ|ə', 'a'], ...FLAT]),
  Scandinavian: say('us', { m: ['bm_daniel', 'bm_fable'], f: ['bf_isabella', 'bf_alice'] }, [...DENTAL, ['w', 'v'], ['z|ʒ', 's'], ['ʤ', 'j'], ['ʧ', 'ʃ'], ['ɾ', 't'], ['ɜɹ|əɹ', 'œr'], ['ɹ', 'r'], ['æ', 'ɛ'], ['ʌ', 'ø'], ['u', 'y'], ['ɑ', 'ɔ'], ['A', 'eː'], ['O', 'uː'], ['ʊ', 'u']]),
  Dutch: say('us', { m: ['bm_daniel', 'bm_lewis'], f: ['bf_emma', 'bf_isabella'] }, [['θ', 's'], ['ð', 'd'], ['w', 'ʋ'], ['ɾ', 't'], ['ɡ', 'x'], ['ɹ', 'r'], ['æ', 'ɛ'], ['ʌ', 'œ'], ['ɑ', 'ɔ'], ['A', 'eː'], ['O', 'oː'], ['ʤ', 'ʧ'], ...HARD]),
};
export const heardAccent = (name) => SOUNDS[Object.keys(SOUNDS).find((k) => k.toLowerCase() === String(name || '').trim().toLowerCase().replace(/ accent$/, ''))] || null;

// Only some accents come thicker and lighter.
export const graded = (name) => !!heardAccent(name)?.rules.some((r) => r[2] > 1);
// find(word) → [American, British]. Returns the text with every word that sounds different spelled out in sounds.
export function accented(text, name, find, strength = 2) {
  const a = heardAccent(name); if (!a) return text;
  return text.replace(/[\p{L}'’]+/gu, (word) => {
    const w = word.toLowerCase().replace(/’/g, "'"), hit = find(w); if (!hit) return word;
    const base = a.from === 'gb' ? hit[1] || hit[0] : hit[0] || hit[1]; if (!base) return word;
    // Scots still say the h of "which".
    let s = name === 'Scottish' && w.startsWith('wh') ? base.replace(/w/, 'hw') : base;
    for (const [from, to, n] of a.rules) if (n <= strength) s = s.replace(from, to);
    return s === hit[0] ? word : `[${word.replace(/[[\]]/g, '')}](/${s}/)`;
  });
}
