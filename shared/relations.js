// Relationships read from the open character's side: "Lily is the daughter of Mark" is stored on Lily
// as { target: mark, is: 'Daughter' }. Both characters hold one entry each, and the two follow each
// other: adding, changing or removing one side does the same on the other. The entry made for the
// other side points at the one it came from with `of`.
// `they` is the other side's wording, used only when `is` is the user's own words.

// Roles: [male term, female term, neutral term, inverse role], or ['Term', inverse role] when gender
// doesn't change the word.
const ROLES = {
  parent: ['Father', 'Mother', 'Parent', 'child'], child: ['Son', 'Daughter', 'Child', 'parent'], birthParent: ['Birth father', 'Birth mother', 'Birth parent', 'birthChild'],
  birthChild: ['Biological son', 'Biological daughter', 'Biological child', 'birthParent'], secretParent: ['Secret father', 'Secret mother', 'Secret parent', 'secretChild'],
  secretChild: ['Secret son', 'Secret daughter', 'Secret child', 'secretParent'], sibling: ['Brother', 'Sister', 'Sibling', 'sibling'],
  olderSibling: ['Older brother', 'Older sister', 'Older sibling', 'youngerSibling'], youngerSibling: ['Younger brother', 'Younger sister', 'Younger sibling', 'olderSibling'],
  twin: ['Twin brother', 'Twin sister', 'Twin', 'twin'], triplet: ['Triplet brother', 'Triplet sister', 'Triplet', 'triplet'], half: ['Half-brother', 'Half-sister', 'Half-sibling', 'half'],
  grandparent: ['Grandfather', 'Grandmother', 'Grandparent', 'grandchild'], grandchild: ['Grandson', 'Granddaughter', 'Grandchild', 'grandparent'],
  greatGrandparent: ['Great-grandfather', 'Great-grandmother', 'Great-grandparent', 'greatGrandchild'],
  greatGrandchild: ['Great-grandson', 'Great-granddaughter', 'Great-grandchild', 'greatGrandparent'], auncle: ['Uncle', 'Aunt', 'Aunt or uncle', 'nibling'],
  nibling: ['Nephew', 'Niece', 'Nephew or niece', 'auncle'], greatAuncle: ['Great-uncle', 'Great-aunt', 'Great-aunt or uncle', 'greatNibling'],
  greatNibling: ['Great-nephew', 'Great-niece', 'Great-nephew or niece', 'greatAuncle'], cousin: ['Cousin', 'cousin'], secondCousin: ['Second cousin', 'secondCousin'],
  ancestor: ['Ancestor', 'descendant'], descendant: ['Descendant', 'ancestor'], family: ['Relative', 'family'], distant: ['Distant relative', 'distant'], clan: ['Clanmate', 'clan'],
  stepParent: ['Stepfather', 'Stepmother', 'Stepparent', 'stepChild'], stepChild: ['Stepson', 'Stepdaughter', 'Stepchild', 'stepParent'],
  stepSibling: ['Stepbrother', 'Stepsister', 'Stepsibling', 'stepSibling'], adoptiveParent: ['Adoptive father', 'Adoptive mother', 'Adoptive parent', 'adoptedChild'],
  adoptedChild: ['Adopted son', 'Adopted daughter', 'Adopted child', 'adoptiveParent'], adoptiveSibling: ['Adoptive brother', 'Adoptive sister', 'Adoptive sibling', 'adoptiveSibling'],
  fosterParent: ['Foster father', 'Foster mother', 'Foster parent', 'fosterChild'], fosterChild: ['Foster son', 'Foster daughter', 'Foster child', 'fosterParent'],
  fosterSibling: ['Foster brother', 'Foster sister', 'Foster sibling', 'fosterSibling'], godparent: ['Godfather', 'Godmother', 'Godparent', 'godchild'],
  godchild: ['Godson', 'Goddaughter', 'Godchild', 'godparent'], figure: ['Father figure', 'Mother figure', 'Parental figure', 'surrogate'],
  surrogate: ['Surrogate son', 'Surrogate daughter', 'Surrogate child', 'figure'], sworn: ['Sworn brother', 'Sworn sister', 'Sworn sibling', 'sworn'], guardian: ['Guardian', 'ward'],
  ward: ['Ward', 'guardian'],
  parentInLaw: ['Father-in-law', 'Mother-in-law', 'Parent-in-law', 'childInLaw'], childInLaw: ['Son-in-law', 'Daughter-in-law', 'Child-in-law', 'parentInLaw'],
  siblingInLaw: ['Brother-in-law', 'Sister-in-law', 'Sibling-in-law', 'siblingInLaw'],
  grandparentInLaw: ['Grandfather-in-law', 'Grandmother-in-law', 'Grandparent-in-law', 'grandchildInLaw'],
  grandchildInLaw: ['Grandson-in-law', 'Granddaughter-in-law', 'Grandchild-in-law', 'grandparentInLaw'],
  auncleInLaw: ['Uncle by marriage', 'Aunt by marriage', 'Aunt or uncle by marriage', 'niblingInLaw'],
  niblingInLaw: ['Nephew by marriage', 'Niece by marriage', 'Nephew or niece by marriage', 'auncleInLaw'], cousinInLaw: ['Cousin by marriage', 'cousinInLaw'],
  spouse: ['Husband', 'Wife', 'Spouse', 'spouse'], exSpouse: ['Ex-husband', 'Ex-wife', 'Ex-spouse', 'exSpouse'], survivor: ['Widower', 'Widow', 'Surviving spouse', 'lateSpouse'],
  lateSpouse: ['Late husband', 'Late wife', 'Late spouse', 'survivor'], fiance: ['Fiancé', 'Fiancée', 'Betrothed', 'fiance'],
  arranged: ['Arranged fiancé', 'Arranged fiancée', 'Arranged match', 'arranged'], exFiance: ['Ex-fiancé', 'Ex-fiancée', 'Ex-betrothed', 'exFiance'],
  lover: ['Boyfriend', 'Girlfriend', 'Lover', 'lover'], secretLover: ['Secret boyfriend', 'Secret girlfriend', 'Secret lover', 'secretLover'], affair: ['Affair partner', 'affair'],
  ex: ['Ex-boyfriend', 'Ex-girlfriend', 'Ex-partner', 'ex'], onOff: ['On-and-off partner', 'onOff'], love: ['Love interest', 'love'], firstLove: ['First love', 'firstLove'],
  soulmate: ['Soulmate', 'soulmate'], crush: ['Crush', 'admirer'], admirer: ['Admirer', 'crush'], suitor: ['Suitor', 'intended'], intended: ['Intended', 'suitor'],
  loveRival: ['Love rival', 'loveRival'], coParent: ['Co-parent', 'coParent'],
  friend: ['Friend', 'friend'], best: ['Best friend', 'best'], close: ['Close friend', 'close'], childhood: ['Childhood friend', 'childhood'], oldFriend: ['Old friend', 'oldFriend'],
  formerFriend: ['Former friend', 'formerFriend'], confidant: ['Confidant', 'Confidante', 'Confidant', 'confidant'], ally: ['Ally', 'ally'], formerAlly: ['Former ally', 'formerAlly'],
  teammate: ['Teammate', 'teammate'], formerTeammate: ['Former teammate', 'formerTeammate'], comrade: ['Comrade', 'comrade'], squadmate: ['Squadmate', 'squadmate'],
  crewmate: ['Crewmate', 'crewmate'], guildmate: ['Guildmate', 'guildmate'], bandmate: ['Bandmate', 'bandmate'], partner: ['Partner', 'partner'],
  crimePartner: ['Partner in crime', 'crimePartner'], companion: ['Traveling companion', 'companion'], classmate: ['Classmate', 'classmate'], schoolmate: ['Schoolmate', 'schoolmate'],
  roommate: ['Roommate', 'roommate'], neighbor: ['Neighbor', 'neighbor'], coworker: ['Coworker', 'coworker'], acquaintance: ['Acquaintance', 'acquaintance'],
  stranger: ['Stranger', 'stranger'], sidekick: ['Sidekick', 'lead'], lead: ['Hero', 'sidekick'], rescuer: ['Savior', 'rescued'], rescued: ['Rescuee', 'rescuer'], idol: ['Idol', 'fan'],
  fan: ['Fan', 'idol'], benefactor: ['Benefactor', 'Benefactress', 'Benefactor', 'beneficiary'], beneficiary: ['Beneficiary', 'benefactor'], caretaker: ['Caretaker', 'charge'],
  charge: ['Charge', 'caretaker'], informant: ['Informant', 'contact'], contact: ['Contact', 'informant'],
  rival: ['Rival', 'rival'], friendlyRival: ['Friendly rival', 'friendlyRival'], archRival: ['Arch-rival', 'archRival'], frenemy: ['Frenemy', 'frenemy'], enemy: ['Enemy', 'enemy'],
  swornEnemy: ['Sworn enemy', 'swornEnemy'], nemesis: ['Nemesis', 'nemesis'], killer: ['Killer', 'victim'], victim: ['Victim', 'killer'], betrayer: ['Betrayer', 'betrayed'],
  betrayed: ['Betrayed ally', 'betrayer'], bully: ['Bully', 'bullied'], bullied: ['Bullied target', 'bully'], captor: ['Captor', 'captive'], captive: ['Captive', 'captor'],
  hunter: ['Hunter', 'quarry'], quarry: ['Quarry', 'hunter'], avenger: ['Avenger', 'wrongdoer'], wrongdoer: ['Target of revenge', 'avenger'], manipulator: ['Manipulator', 'pawn'],
  pawn: ['Pawn', 'manipulator'], blackmailer: ['Blackmailer', 'blackmailed'], blackmailed: ['Blackmail victim', 'blackmailer'], stalker: ['Stalker', 'stalked'],
  stalked: ['Obsession', 'stalker'], usurper: ['Usurper', 'deposed'], deposed: ['Deposed ruler', 'usurper'], investigator: ['Investigator', 'suspect'], suspect: ['Suspect', 'investigator'],
  challenger: ['Challenger', 'champion'], champion: ['Reigning champion', 'challenger'],
  mentor: ['Mentor', 'student'], student: ['Student', 'mentor'], teacher: ['Teacher', 'pupil'], pupil: ['Pupil', 'teacher'], master: ['Master', 'apprentice'],
  apprentice: ['Apprentice', 'master'], sensei: ['Sensei', 'disciple'], disciple: ['Disciple', 'sensei'], trainer: ['Trainer', 'trainee'], trainee: ['Trainee', 'trainer'],
  senpai: ['Senpai', 'kohai'], kohai: ['Kohai', 'senpai'], sponsor: ['Patron', 'protege'], protege: ['Protégé', 'Protégée', 'Protégé', 'sponsor'],
  fellowStudent: ['Fellow apprentice', 'fellowStudent'],
  superior: ['Superior', 'subordinate'], subordinate: ['Subordinate', 'superior'], leader: ['Leader', 'follower'], follower: ['Follower', 'leader'], commander: ['Commander', 'soldier'],
  soldier: ['Soldier', 'commander'], captain: ['Captain', 'crew'], crew: ['Crew member', 'captain'], second: ['Second-in-command', 'chief'], chief: ['Chief', 'second'],
  boss: ['Boss', 'underling'], underling: ['Underling', 'boss'], employer: ['Employer', 'employee'], employee: ['Employee', 'employer'], monarch: ['King', 'Queen', 'Monarch', 'subject'],
  subject: ['Subject', 'monarch'], lord: ['Lord', 'Lady', 'Liege', 'retainer'], retainer: ['Retainer', 'lord'], knight: ['Sworn knight', 'knighted'], knighted: ['Sworn liege', 'knight'],
  household: ['Head of household', 'servant'], servant: ['Servant', 'household'], head: ['Head of the house', 'heir'], heir: ['Heir', 'Heiress', 'Heir', 'head'],
  predecessor: ['Predecessor', 'successor'], successor: ['Successor', 'predecessor'], bodyguard: ['Bodyguard', 'protectee'], protectee: ['Protectee', 'bodyguard'],
  adviser: ['Adviser', 'advisee'], advisee: ['Advisee', 'adviser'], handler: ['Handler', 'agent'], agent: ['Agent', 'handler'], client: ['Client', 'hired'], hired: ['Hired hand', 'client'],
  doctor: ['Doctor', 'patient'], patient: ['Patient', 'doctor'],
  creator: ['Creator', 'creation'], creation: ['Creation', 'creator'], summoner: ['Summoner', 'summon'], summon: ['Summon', 'summoner'], contractor: ['Contractor', 'contracted'],
  contracted: ['Contracted spirit', 'contractor'], familiarMaster: ['Familiar\'s master', 'familiar'], familiar: ['Familiar', 'familiarMaster'], vessel: ['Vessel', 'sealed'],
  sealed: ['Sealed spirit', 'vessel'], possessor: ['Possessor', 'possessed'], possessed: ['Possessed host', 'possessor'], deity: ['God', 'Goddess', 'Deity', 'worshipper'],
  worshipper: ['Worshipper', 'deity'], spirit: ['Guardian spirit', 'chosen'], chosen: ['Chosen one', 'spirit'], sire: ['Sire', 'fledgling'], fledgling: ['Fledgling', 'sire'],
  rider: ['Rider', 'mount'], mount: ['Mount', 'rider'], owner: ['Owner', 'pet'], pet: ['Pet', 'owner'], curser: ['Curse-caster', 'cursed'], cursed: ['Curse victim', 'curser'],
  original: ['Original', 'clone'], clone: ['Clone', 'original'], reincarnation: ['Reincarnation', 'pastLife'], pastLife: ['Past life', 'reincarnation'],
  futureSelf: ['Future self', 'pastSelf'], pastSelf: ['Past self', 'futureSelf'], alterEgo: ['Alter ego', 'alterEgo'], doppelganger: ['Doppelgänger', 'doppelganger'],
  counterpart: ['Otherworld counterpart', 'counterpart'], soulbound: ['Soul-bound partner', 'soulbound'],
  other: ['Connection', 'other'],
};
const GROUPS = [
  ['Family', ['parent', 'child', 'birthParent', 'birthChild', 'secretParent', 'secretChild', 'sibling', 'olderSibling', 'youngerSibling', 'twin', 'triplet', 'half', 'grandparent', 'grandchild', 'greatGrandparent', 'greatGrandchild', 'auncle', 'nibling', 'greatAuncle', 'greatNibling', 'cousin', 'secondCousin', 'ancestor', 'descendant', 'family', 'distant', 'clan']],
  ['Step, adoptive and foster', ['stepParent', 'stepChild', 'stepSibling', 'adoptiveParent', 'adoptedChild', 'adoptiveSibling', 'fosterParent', 'fosterChild', 'fosterSibling', 'godparent', 'godchild', 'figure', 'surrogate', 'sworn', 'guardian', 'ward']],
  ['In-laws', ['parentInLaw', 'childInLaw', 'siblingInLaw', 'grandparentInLaw', 'grandchildInLaw', 'auncleInLaw', 'niblingInLaw', 'cousinInLaw']],
  ['Romance', ['spouse', 'exSpouse', 'survivor', 'lateSpouse', 'fiance', 'arranged', 'exFiance', 'lover', 'secretLover', 'affair', 'ex', 'onOff', 'love', 'firstLove', 'soulmate', 'crush', 'admirer', 'suitor', 'intended', 'loveRival', 'coParent']],
  ['Friends and allies', ['friend', 'best', 'close', 'childhood', 'oldFriend', 'formerFriend', 'confidant', 'ally', 'formerAlly', 'teammate', 'formerTeammate', 'comrade', 'squadmate', 'crewmate', 'guildmate', 'bandmate', 'partner', 'crimePartner', 'companion', 'classmate', 'schoolmate', 'roommate', 'neighbor', 'coworker', 'acquaintance', 'stranger', 'sidekick', 'lead', 'rescuer', 'rescued', 'idol', 'fan', 'benefactor', 'beneficiary', 'caretaker', 'charge', 'informant', 'contact']],
  ['Conflict', ['rival', 'friendlyRival', 'archRival', 'frenemy', 'enemy', 'swornEnemy', 'nemesis', 'killer', 'victim', 'betrayer', 'betrayed', 'bully', 'bullied', 'captor', 'captive', 'hunter', 'quarry', 'avenger', 'wrongdoer', 'manipulator', 'pawn', 'blackmailer', 'blackmailed', 'stalker', 'stalked', 'usurper', 'deposed', 'investigator', 'suspect', 'challenger', 'champion']],
  ['Teaching', ['mentor', 'student', 'teacher', 'pupil', 'master', 'apprentice', 'sensei', 'disciple', 'trainer', 'trainee', 'senpai', 'kohai', 'sponsor', 'protege', 'fellowStudent']],
  ['Rank and duty', ['superior', 'subordinate', 'leader', 'follower', 'commander', 'soldier', 'captain', 'crew', 'second', 'chief', 'boss', 'underling', 'employer', 'employee', 'monarch', 'subject', 'lord', 'retainer', 'knight', 'knighted', 'household', 'servant', 'head', 'heir', 'predecessor', 'successor', 'bodyguard', 'protectee', 'adviser', 'advisee', 'handler', 'agent', 'client', 'hired', 'doctor', 'patient']],
  ['Supernatural', ['creator', 'creation', 'summoner', 'summon', 'contractor', 'contracted', 'familiarMaster', 'familiar', 'vessel', 'sealed', 'possessor', 'possessed', 'deity', 'worshipper', 'spirit', 'chosen', 'sire', 'fledgling', 'rider', 'mount', 'owner', 'pet', 'curser', 'cursed', 'original', 'clone', 'reincarnation', 'pastLife', 'futureSelf', 'pastSelf', 'alterEgo', 'doppelganger', 'counterpart', 'soulbound']],
  ['', ['other']],
];
// Words saved by earlier versions.
const ALIAS = { family: 'family', 'clan member': 'clan', other: 'other' };

const uniq = (a) => [...new Set(a)];
const T = Object.fromEntries(Object.entries(ROLES).map(([k, t]) => [k, t.length === 2 ? [t[0], t[0], t[0]] : t.slice(0, 3)]));
const INV = Object.fromEntries(Object.entries(ROLES).map(([k, t]) => [k, t.at(-1)]));
const low = (s) => String(s || '').trim().toLowerCase();
const ROLE_OF = {};
for (const [role, t] of Object.entries(T)) for (const w of t) ROLE_OF[low(w)] ||= role;
export const roleOf = (word) => ROLE_OF[low(word)] || ALIAS[low(word)] || '';
const GROUP_OF = Object.fromEntries(GROUPS.flatMap(([g, roles]) => roles.map((r) => [r, g])));
export const groupOf = (word) => GROUP_OF[roleOf(word)] || '';
export const GROUP_ORDER = GROUPS.map(([g]) => g);
export const RELATION_KINDS = uniq(GROUPS.flatMap(([, roles]) => roles.flatMap((r) => T[r])));

// 'male' | 'female' | '' from whatever is typed in Gender.
export function genderOf(v) {
  const w = low(v).split(/[\s(,/;-]/)[0];
  if (['m', 'male', 'man', 'boy', 'he', 'him', 'masculine', 'guy'].includes(w)) return 'male';
  if (['f', 'female', 'woman', 'girl', 'she', 'her', 'feminine', 'lady'].includes(w)) return 'female';
  return '';
}
// Known to be neither, as opposed to not filled in yet.
const neutral = (v) => /^(non-?binary|genderless|agender|neither|none|it|they)/.test(low(v));
const term = (role, gender) => T[role][{ male: 0, female: 1 }[genderOf(gender)] ?? 2];

// The gender a word implies ("Daughter" -> Female), or ''.
export function genderIn(word) {
  const t = T[roleOf(word)];
  if (!t || t[0] === t[1]) return '';
  return low(word) === low(t[0]) && t[0] !== t[2] ? 'Male' : low(word) === low(t[1]) && t[1] !== t[2] ? 'Female' : '';
}

// A relationship word fitted to the gender of the character it describes. A gender not filled in keeps the word as picked.
export function worded(word, gender) {
  const role = roleOf(word);
  if (!role) return String(word || '').trim();
  if (genderOf(gender) || neutral(gender)) return term(role, gender);
  return T[role].find((w) => low(w) === low(word)) || T[role][2];
}

// What the other character is to this one, given what this one is to them.
export function inverseOf(word, gender) {
  const role = roleOf(word);
  return role ? term(INV[role], gender) : '';
}

// Choices for a character of this gender: [{ word, group, back }]. back: the other side's words, for search and hints.
export function relationChoices(gender, otherGender) {
  const set = genderOf(gender) || neutral(gender);
  return GROUPS.flatMap(([group, roles]) => roles.flatMap((r) => (set ? [term(r, gender)] : uniq([T[r][2], T[r][0], T[r][1]]))
    .map((word) => ({ word, group, back: term(INV[r], otherGender), search: uniq(T[INV[r]]).join(' ') }))));
}

// The other side of an entry, worded for the other character.
export const theirSide = (r, otherGender) => (roleOf(r?.is) ? (r.they && roleOf(r.they) === INV[roleOf(r.is)] ? worded(r.they, otherGender) : inverseOf(r.is, otherGender)) : r?.they || '');

// "Lily is the daughter of Mark" needs "the"; "a rival of" doesn't name the only one.
const THE = new Set(['Family', 'Step, adoptive and foster', 'In-laws', 'Romance', 'Supernatural']);
export function articleFor(word) {
  if (THE.has(groupOf(word)) || /^(best|second-in|head|reigning|deposed|target)/i.test(word)) return 'the';
  return /^[aeiou]/i.test(word || '') ? 'an' : 'a';
}

// One entry as plain text for the AI: "Lily is Mark's daughter (detail)".
export function relationText(r, self, other) {
  const said = r.is ? `${self} is ${other}'s ${low(r.is)}` : r.they ? `${other} is ${self}'s ${low(r.they)}` : `${self} knows ${other}`;
  return said + (r.detail ? ` (${r.detail})` : '');
}

// Bring saved entries up to date. Before v1.16 an entry held `kind`: what the other character is to this one.
export function normalizeRelations(list, gender) {
  return list.map((r) => {
    if (!r || typeof r !== 'object') return r;
    const { kind, mirror, ...o } = r;
    if (!('is' in o) && kind) {
      o.is = worded(inverseOf(kind, gender), gender);
      // Words with no known opposite, or that say the other's gender, are kept as their side.
      if (!o.is || genderIn(kind)) o.they = kind;
    } else if (o.is) o.is = worded(o.is, gender);
    return o;
  });
}

const rid = () => Math.random().toString(36).slice(2, 10);
const rels = (e) => (Array.isArray(e?.data?.relations) ? e.data.relations : []).filter(Boolean);
const said = (r) => !!(r?.is || r?.they);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const opposite = (a, b) => (roleOf(a.is) ? INV[roleOf(a.is)] === roleOf(b.is) : low(a.is) === low(b.they) && low(a.they) === low(b.is));

// The entry on the other character that is the other side of r.
export function partnerOf(r, selfId, selfList, otherList) {
  const tied = otherList.find((x) => x.target === selfId && (x.of === r.id || (r.of && r.of === x.id)));
  if (tied) return tied;
  const free = (x, list) => !list.some((y) => y.of === x.id);
  // Sides written by hand (or by an earlier version) belong together when they say the same thing.
  return otherList.find((x) => x.target === selfId && !selfList.some((y) => y.id === x.of) && free(x, selfList) && free(r, otherList) && opposite(r, x));
}

// before/after: the character's record before and after a save. get(id) returns a record.
// Returns [{ id, relations }] for every other character whose list must change.
export function mirrorRelations(before, after, get) {
  const self = after.id, prev = rels(before), next = rels(after);
  const out = new Map();
  const listOf = (id) => out.get(id) || rels(get(id));
  const isChar = (id) => id && id !== self && get(id)?.type === 'character';
  // The same relationship before and after: by id, or by who and what when a rewrite gave it a new id.
  const taken = new Set();
  const pairs = next.map((now) => { const was = prev.find((p) => p.id === now.id); if (was) taken.add(was); return [now, was]; })
    .map(([now, was]) => { if (was) return [now, was]; const p = prev.find((x) => !taken.has(x) && x.target === now.target && low(x.is) === low(now.is) && low(x.they) === low(now.they)); if (p) taken.add(p); return [now, p]; });

  const drop = (was) => {
    if (!isChar(was.target)) return;
    const list = listOf(was.target), p = partnerOf(was, self, prev, list);
    if (p) out.set(was.target, list.filter((x) => x !== p));
  };
  for (const was of prev) if (!taken.has(was)) drop(was);
  for (const [now, was] of pairs) if (was && was.target !== now.target) drop(was);

  for (const [now, was0] of pairs) {
    if (!isChar(now.target)) continue;
    const was = was0?.target === now.target ? was0 : null;
    const list = listOf(now.target), gender = get(now.target).data?.gender;
    const p = (was && partnerOf(was, self, prev, list)) || partnerOf(now, self, next, list);
    const side = roleOf(now.is) ? { is: inverseOf(now.is, gender) } : { is: now.they || '', they: now.is || '' };
    if (!p) {
      // One side only on purpose: an entry that was already complete doesn't bring back a removed other side.
      if (!said(now) || said(was)) continue;
      out.set(now.target, [...list, { id: rid(), target: self, ...side, detail: '', ...(now.unlock ? { unlock: now.unlock } : {}), of: now.id }]);
      continue;
    }
    const edit = {};
    if (was && said(now) && !(low(was.is) === low(now.is) && low(was.they) === low(now.they)) && !opposite(now, p)) Object.assign(edit, { they: undefined }, side);
    if (was && !same(was.unlock, now.unlock)) edit.unlock = now.unlock;
    // A new id on this side (AI rewrite) keeps the tie.
    if (p.of !== now.id && now.of !== p.id) edit.of = now.id;
    const fresh = JSON.parse(JSON.stringify({ ...p, ...edit }));
    if (!same(fresh, p)) out.set(now.target, list.map((x) => (x === p ? fresh : x)));
  }
  return [...out].map(([id, relations]) => ({ id, relations }));
}

// Family that follows from what is already written: a sister's father is a father too.
const PLAIN = { olderSibling: 'sibling', youngerSibling: 'sibling', twin: 'sibling', triplet: 'sibling', birthParent: 'parent', birthChild: 'child' };
const CHAIN = { // [this is X of a middle person][who is Y of someone]: what this is to that someone
  child: { child: 'grandchild', sibling: 'nibling', parent: 'sibling', grandchild: 'greatGrandchild', auncle: 'cousin' },
  sibling: { child: 'child', sibling: 'sibling', parent: 'auncle', grandchild: 'grandchild', nibling: 'nibling', cousin: 'cousin' },
  parent: { parent: 'grandparent', sibling: 'parent', spouse: 'parentInLaw', grandparent: 'greatGrandparent' },
  nibling: { parent: 'cousin' }, grandparent: { sibling: 'grandparent' }, auncle: { sibling: 'auncle' },
  spouse: { child: 'childInLaw', sibling: 'siblingInLaw' },
};
const plain = (word) => PLAIN[roleOf(word)] || roleOf(word);
// Returns [{ target, is }] for characters this one has no relationship with yet.
export function suggestRelations(e, get, limit = 5) {
  const mine = rels(e), known = new Set([e.id, ...mine.map((r) => r.target)]), out = new Map();
  for (const r of mine) {
    const step = CHAIN[plain(r.is)], mid = step && get(r.target);
    if (mid) for (const m of rels(mid)) {
      const role = step[plain(m.is)];
      if (role && !known.has(m.target) && !out.has(m.target) && get(m.target)?.type === 'character') out.set(m.target, { target: m.target, is: term(role, e.data?.gender) });
    }
  }
  return [...out.values()].slice(0, limit);
}
