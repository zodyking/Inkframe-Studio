// Accents that can be heard at once: how each one turns the sounds of English into its own, and whose voice carries it.
// Sounds are written the way Kokoro reads them: A I O Q W Y are the vowels of day, my, go (American), go (British), now, boy.
const V = 'AIOQWYaeiouyæøœɐɑɒɔəɛɜɤɨɪɯʊʌᵊᵻ', C = 'bcdfhjklmnpstvwxzçðŋɖɡɣɲɳɸɹɻɾʁʂʃʈʋʎʒʔʤʧʦβθχr', S = "[ˈˌ]?";
const re = (s) => new RegExp(s.replace(/V/g, `[${V}]`).replace(/C/g, `[${C}]`).replace(/S/g, S), 'gu');
const rules = (l) => l.map(([a, b]) => [re(a), b]);
// Pairs shared by many languages.
const FLAT = [['ː', ''], ['ɪ|ᵻ', 'i'], ['ʊ', 'u'], ['Q|O', 'o'], ['A', 'e'], ['ɒ', 'ɔ'], ['ʌ|ɐ', 'a']];
const HARD = [['b(ᵊ?z?)$', 'p$1'], ['d$', 't'], ['ɡ$', 'k'], ['v$', 'f'], ['z$', 's'], ['ʒ$', 'ʃ'], ['ʤ$', 'ʧ']]; // the last sound loses its voice
const DENTAL = [['θ', 't'], ['ð', 'd']], HISS = [['θ', 's'], ['ð', 'z']];
const AUS = [['A', 'æI'], ['iː', 'əi'], ['Q', 'ʌʊ'], ['W', 'æʊ'], ['(?<=V)t(?=[əɪiᵊ])', 'ɾ'], ['ɑː', 'aː']];
// from: 'us' keeps every written r, 'gb' drops it before consonants. m, f: the ready-made voices that suit it.
const UK = { m: ['bm_george', 'bm_fable', 'bm_lewis', 'bm_daniel'], f: ['bf_emma', 'bf_isabella', 'bf_alice', 'bf_lily'] };
const say = (from, voices, list) => ({ from, voices, rules: rules(list) });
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
  Indian: say('us', { m: ['hm_omega', 'hm_psi'], f: ['hf_alpha', 'hf_beta'] }, [['ɾ|t', 'ʈ'], ['d', 'ɖ'], ['θ', 'tʰ'], ['ð', 'd'], ['v|w', 'ʋ'], ['ɹ', 'ɾ'], ['A', 'eː'], ['O', 'oː'], ['æ', 'ɛː'], ['ɑ', 'aː'], ['ɜ', 'ə'], ['z$', 's']]),
  Singaporean: say('gb', { m: ['zm_yunxi', 'zm_yunyang'], f: ['zf_xiaoxiao', 'zf_xiaoyi'] }, [['θ$', 'f'], ['θ', 't'], ['ð', 'd'], ['A', 'e'], ['Q', 'o'], ['ː', ''], ['ɪ', 'i'], ['a', 'ɛ'], ['(?<=[sfkpn])[td]$', ''], ...HARD]),
  Filipino: say('us', { m: ['em_alex', 'em_santa'], f: ['ef_dora'] }, [...DENTAL, ['f', 'p'], ['v', 'b'], ['z|ʒ', 's'], ['ɾ', 't'], ['ɹ', 'ɾ'], ['æ|ɑ|ə|ʌ', 'a'], ['ɜ', 'ɛ'], ...FLAT]),
  Japanese: say('us', { m: ['jm_kumo'], f: ['jf_alpha', 'jf_gongitsune', 'jf_nezumi', 'jf_tebukuro'] }, [['θ', 's'], ['ð', 'z'], ['v', 'b'], ['ɾ', 't'], ['ɜɹ', 'aː'], ['əɹ', 'aː'], ['ɔɹ', 'oː'], ['ɑɹ', 'aː'], ['(?<=[ɛɪiʊu])ɹ', 'a'], ['l|ɹ', 'ɾ'], ['f', 'ɸ'], ['O', 'oː'], ['A', 'eː'], ['æ|ɑ|ʌ|ə|ᵊ|ɐ', 'a'], ['ɔ', 'o'], ['ɪ|ᵻ', 'i'], ['ʊ|u', 'ɯ'], ['ɛ', 'e'], ['([td])(?=[bdfhjkmnpstwzɡɸɾʃʒʤʧ]|$)', '$1o'], ['([ʧʤ])(?=C|$)', '$1i'], ['([bkpszɡɸɾʃʒ])$', '$1ɯ']]),
  Korean: say('us', { m: ['jm_kumo'], f: ['jf_alpha', 'jf_nezumi'] }, [['θ', 's'], ['ð', 'd'], ['f', 'p'], ['v', 'b'], ['z|ʒ', 'ʤ'], ['ɾ', 't'], ['ɜɹ|əɹ', 'ʌ'], ['(?<=[ɛɪiʊuɔɑ])ɹ(?=C|$)', 'ʌ'], ['ɹ', 'ɾ'], ['æ', 'ɛ'], ...FLAT, ['ə', 'ɯ'], ['([ʃʧʤ])$', '$1i'], ['ʤi$', 'ʤ'], ['s$', 'sɯ']]),
  Chinese: say('us', { m: ['zm_yunjian', 'zm_yunxi', 'zm_yunyang'], f: ['zf_xiaoxiao', 'zf_xiaobei', 'zf_xiaoni', 'zf_xiaoyi'] }, [['θ', 's'], ['ð', 'z'], ['v', 'w'], ['ɾ', 't'], ['æ', 'ɛ'], ['(?<=V)l$', 'o'], ['ᵊl$', 'o'], ['z$', 's'], ['(?<=[ns])[td]$', ''], ['d$', 't'], ['ɹ', 'ɻ'], ['ʃ', 'ʂ'], ...FLAT]),
  French: say('us', { m: ['bm_fable', 'im_nicola'], f: ['ff_siwis'] }, [['h', ''], ['θ', 's'], ['ð', 'z'], ['ʧ', 'ʃ'], ['ʤ', 'ʒ'], ['ɾ', 't'], ['ɜɹ|əɹ', 'œʁ'], ['ɹ', 'ʁ'], ['æ', 'a'], ['ʌ', 'œ'], ['ɪŋ', 'iŋ'], ...FLAT]),
  German: say('us', { m: ['bm_daniel', 'bm_lewis'], f: ['bf_emma', 'bf_alice'] }, [['θ', 's'], ['ð', 'z'], ['w', 'v'], ['ɾ', 't'], ['ɜɹ', 'œʁ'], ['əɹ$', 'ɐ'], ['ɹ', 'ʁ'], ['æ', 'ɛ'], ['A', 'eː'], ['O', 'oː'], ['^(S)s(?=S?V)', '$1z'], ['ʤ', 'ʧ'], ...HARD]),
  Italian: say('us', { m: ['im_nicola'], f: ['if_sara'] }, [...DENTAL, ['h', ''], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr'], ['ɹ', 'r'], ['æ', 'ɛ'], ['ə|ᵊ', 'a'], ['ɑ', 'ɔ'], ...FLAT, ['ˈ(V)(?=C(?:V|$))', 'ˈ$1ː'], ['([bdfɡkpstvzmʃʧʤ])$', '$1ə']]),
  Spanish: say('us', { m: ['em_alex', 'em_santa'], f: ['ef_dora'] }, [['ð', 'd'], ['v', 'b'], ['z', 's'], ['ɾ', 't'], ['ɜɹ|əɹ', 'eɾ'], ['^(S)ɹ', '$1r'], ['ɹ', 'ɾ'], ['h', 'x'], ['ʃ', 'ʧ'], ['ʒ', 'ʤ'], ['^(S)s(?=[tpkmnlf])', 'es$1'], ['m$', 'n'], ['æ|ɑ|ə|ᵊ', 'a'], ['ɔ', 'o'], ['ɛ', 'e'], ...FLAT]),
  Mexican: say('us', { m: ['em_alex', 'em_santa'], f: ['ef_dora'] }, [...DENTAL, ['v', 'b'], ['z', 's'], ['ɾ', 't'], ['ɜɹ|əɹ', 'eɾ'], ['^(S)ɹ', '$1r'], ['ɹ', 'ɾ'], ['ʒ', 'ʃ'], ['^(S)s(?=[tpkmnlf])', 'es$1'], ['æ|ɑ|ə|ᵊ', 'a'], ['ɔ', 'o'], ['ɛ', 'e'], ...FLAT]),
  Portuguese: say('us', { m: ['pm_alex', 'pm_santa'], f: ['pf_dora'] }, [...DENTAL, ['ɾ', 't'], ['h', ''], ['^(S)ɹ', '$1ʁ'], ['ɹ', 'ɾ'], ['æ', 'ɛ'], ['s(?=C|$)', 'ʃ'], ['z$', 'ʃ'], ['ə', 'ɐ'], ['ɑ', 'ɔ'], ['l$', 'w'], ...FLAT.slice(0, 6)]),
  Brazilian: say('us', { m: ['pm_alex', 'pm_santa'], f: ['pf_dora'] }, [...DENTAL, ['ɾ', 't'], ['t(?=S?[ɪiᵻ])', 'ʧ'], ['d(?=S?[ɪiᵻ])', 'ʤ'], ['^(S)ɹ', '$1h'], ['ɹ', 'ɾ'], ['æ', 'ɛ'], ['ə|ʌ', 'a'], ['ᵊl$|(?<=V)l$', 'w'], ['ɑ', 'ɔ'], ...FLAT, ['([bdfɡkptʃʧʤ])$', '$1i']]),
  Russian: say('us', { m: ['bm_lewis', 'am_onyx'], f: ['bf_emma', 'bf_lily'] }, [['θ', 's'], ['ð', 'z'], ['w', 'v'], ['h', 'x'], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr'], ['ɹ', 'r'], ['æ', 'ɛ'], ['ŋ', 'nɡ'], ['ɑ', 'o'], ['A', 'ɛj'], ['I', 'aj'], ...FLAT, ['([ltdn])(?=[iɛ])', '$1ʲ'], ...HARD]),
  Polish: say('us', { m: ['bm_daniel', 'am_adam'], f: ['bf_alice', 'bf_lily'] }, [['θ', 'f'], ['ð', 'd'], ['w', 'v'], ['h', 'x'], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr'], ['ɹ', 'r'], ['æ', 'ɛ'], ['ʃ', 'ʂ'], ['ŋ', 'nk'], ['ɑ', 'ɔ'], ['A', 'ɛj'], ['I', 'aj'], ['ə', 'a'], ...FLAT, ...HARD]),
  Arabic: say('us', { m: ['hm_psi', 'em_santa'], f: ['hf_beta', 'ef_dora'] }, [['p', 'b'], ['v', 'f'], ['ʧ', 'ʃ'], ['ʒ', 'ʤ'], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr'], ['ɹ', 'r'], ['h', 'χ'], ['ŋ', 'nɡ'], ['æ', 'aː'], ['ɑ', 'ɔ'], ['A', 'eː'], ['O', 'oː'], ['ɛ', 'i'], ['ə|ʌ', 'a']]),
  Turkish: say('us', { m: ['em_alex', 'im_nicola'], f: ['if_sara', 'ef_dora'] }, [...DENTAL, ['w', 'v'], ['ɾ', 't'], ['ɜɹ|əɹ', 'œɾ'], ['ɹ', 'ɾ'], ['ŋ', 'nɡ'], ['æ', 'ɛ'], ['ə', 'ɯ'], ['ɑ', 'a'], ...FLAT, ...HARD]),
  Greek: say('us', { m: ['em_santa', 'im_nicola'], f: ['if_sara'] }, [['ʃ', 's'], ['ʒ', 'z'], ['ʧ', 'ʦ'], ['ʤ', 'dz'], ['h', 'x'], ['ɾ', 't'], ['ɜɹ|əɹ', 'ɛr'], ['ɹ', 'r'], ['æ|ɑ|ə', 'a'], ...FLAT]),
  Scandinavian: say('us', { m: ['bm_daniel', 'bm_fable'], f: ['bf_isabella', 'bf_alice'] }, [...DENTAL, ['w', 'v'], ['z|ʒ', 's'], ['ʤ', 'j'], ['ʧ', 'ʃ'], ['ɾ', 't'], ['ɜɹ|əɹ', 'œr'], ['ɹ', 'r'], ['æ', 'ɛ'], ['ʌ', 'ø'], ['u', 'y'], ['ɑ', 'ɔ'], ['A', 'eː'], ['O', 'uː'], ['ʊ', 'u']]),
  Dutch: say('us', { m: ['bm_daniel', 'bm_lewis'], f: ['bf_emma', 'bf_isabella'] }, [['θ', 's'], ['ð', 'd'], ['w', 'ʋ'], ['ɾ', 't'], ['ɡ', 'x'], ['ɹ', 'r'], ['æ', 'ɛ'], ['ʌ', 'œ'], ['ɑ', 'ɔ'], ['A', 'eː'], ['O', 'oː'], ['ʤ', 'ʧ'], ...HARD]),
};
export const heardAccent = (name) => SOUNDS[Object.keys(SOUNDS).find((k) => k.toLowerCase() === String(name || '').trim().toLowerCase().replace(/ accent$/, ''))] || null;

// find(word) → [American, British]. Returns the text with every word that sounds different spelled out in sounds.
export function accented(text, name, find) {
  const a = heardAccent(name); if (!a) return text;
  return text.replace(/[\p{L}'’]+/gu, (word) => {
    const w = word.toLowerCase().replace(/’/g, "'"), hit = find(w); if (!hit) return word;
    const base = a.from === 'gb' ? hit[1] || hit[0] : hit[0] || hit[1]; if (!base) return word;
    // Scots still say the h of "which".
    let s = name === 'Scottish' && w.startsWith('wh') ? base.replace(/w/, 'hw') : base;
    for (const [from, to] of a.rules) s = s.replace(from, to);
    return s === hit[0] ? word : `[${word.replace(/[[\]]/g, '')}](/${s}/)`;
  });
}
