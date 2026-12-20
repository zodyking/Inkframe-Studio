// Relationships are two-sided: adding, changing or removing one on a character updates the
// other character's matching entry. Entries made this way carry `mirror: true`; an entry the
// user wrote on both sides is never touched.

// Roles: [male term, female term, neutral term, inverse role]. A relationship's kind says what the
// other character is to this one (Lily → Mark: "Father"); the other side gets the inverse role,
// worded for this character's gender (Mark → Lily: "Daughter").
const ROLES = {
  parent: ['Father', 'Mother', 'Parent', 'child'], child: ['Son', 'Daughter', 'Child', 'parent'],
  sibling: ['Brother', 'Sister', 'Sibling', 'sibling'],
  olderSibling: ['Older brother', 'Older sister', 'Older sibling', 'youngerSibling'], youngerSibling: ['Younger brother', 'Younger sister', 'Younger sibling', 'olderSibling'],
  twin: ['Twin brother', 'Twin sister', 'Twin', 'twin'], half: ['Half-brother', 'Half-sister', 'Half-sibling', 'half'],
  grandparent: ['Grandfather', 'Grandmother', 'Grandparent', 'grandchild'], grandchild: ['Grandson', 'Granddaughter', 'Grandchild', 'grandparent'],
  greatGrandparent: ['Great-grandfather', 'Great-grandmother', 'Great-grandparent', 'greatGrandchild'], greatGrandchild: ['Great-grandson', 'Great-granddaughter', 'Great-grandchild', 'greatGrandparent'],
  auncle: ['Uncle', 'Aunt', 'Aunt or uncle', 'nibling'], nibling: ['Nephew', 'Niece', 'Nephew or niece', 'auncle'],
  cousin: ['Cousin', 'Cousin', 'Cousin', 'cousin'],
  ancestor: ['Ancestor', 'Ancestor', 'Ancestor', 'descendant'], descendant: ['Descendant', 'Descendant', 'Descendant', 'ancestor'],
  stepParent: ['Stepfather', 'Stepmother', 'Stepparent', 'stepChild'], stepChild: ['Stepson', 'Stepdaughter', 'Stepchild', 'stepParent'],
  stepSibling: ['Stepbrother', 'Stepsister', 'Stepsibling', 'stepSibling'],
  adoptiveParent: ['Adoptive father', 'Adoptive mother', 'Adoptive parent', 'adoptedChild'], adoptedChild: ['Adopted son', 'Adopted daughter', 'Adopted child', 'adoptiveParent'],
  fosterParent: ['Foster father', 'Foster mother', 'Foster parent', 'fosterChild'], fosterChild: ['Foster son', 'Foster daughter', 'Foster child', 'fosterParent'],
  godparent: ['Godfather', 'Godmother', 'Godparent', 'godchild'], godchild: ['Godson', 'Goddaughter', 'Godchild', 'godparent'],
  guardian: ['Guardian', 'Guardian', 'Guardian', 'ward'], ward: ['Ward', 'Ward', 'Ward', 'guardian'],
  parentInLaw: ['Father-in-law', 'Mother-in-law', 'Parent-in-law', 'childInLaw'], childInLaw: ['Son-in-law', 'Daughter-in-law', 'Child-in-law', 'parentInLaw'],
  siblingInLaw: ['Brother-in-law', 'Sister-in-law', 'Sibling-in-law', 'siblingInLaw'],
  family: ['Family', 'Family', 'Family', 'family'], clan: ['Clan member', 'Clan member', 'Clan member', 'clan'],
  spouse: ['Husband', 'Wife', 'Spouse', 'spouse'], exSpouse: ['Ex-husband', 'Ex-wife', 'Ex-spouse', 'exSpouse'],
  fiance: ['Fiancé', 'Fiancée', 'Betrothed', 'fiance'], lover: ['Boyfriend', 'Girlfriend', 'Lover', 'lover'],
  ex: ['Ex-boyfriend', 'Ex-girlfriend', 'Ex-partner', 'ex'], love: ['Love interest', 'Love interest', 'Love interest', 'love'],
  crush: ['Crush', 'Crush', 'Crush', 'admirer'], admirer: ['Admirer', 'Admirer', 'Admirer', 'crush'],
  friend: ['Friend', 'Friend', 'Friend', 'friend'], best: ['Best friend', 'Best friend', 'Best friend', 'best'],
  childhood: ['Childhood friend', 'Childhood friend', 'Childhood friend', 'childhood'], ally: ['Ally', 'Ally', 'Ally', 'ally'],
  teammate: ['Teammate', 'Teammate', 'Teammate', 'teammate'], comrade: ['Comrade', 'Comrade', 'Comrade', 'comrade'],
  classmate: ['Classmate', 'Classmate', 'Classmate', 'classmate'], partner: ['Partner', 'Partner', 'Partner', 'partner'],
  acquaintance: ['Acquaintance', 'Acquaintance', 'Acquaintance', 'acquaintance'],
  rival: ['Rival', 'Rival', 'Rival', 'rival'], enemy: ['Enemy', 'Enemy', 'Enemy', 'enemy'], nemesis: ['Nemesis', 'Nemesis', 'Nemesis', 'nemesis'],
  killer: ['Killer', 'Killer', 'Killer', 'victim'], victim: ['Victim', 'Victim', 'Victim', 'killer'],
  mentor: ['Mentor', 'Mentor', 'Mentor', 'student'], student: ['Student', 'Student', 'Student', 'mentor'],
  master: ['Master', 'Master', 'Master', 'apprentice'], apprentice: ['Apprentice', 'Apprentice', 'Apprentice', 'master'],
  senpai: ['Senpai', 'Senpai', 'Senpai', 'kohai'], kohai: ['Kohai', 'Kohai', 'Kohai', 'senpai'],
  superior: ['Superior', 'Superior', 'Superior', 'subordinate'], subordinate: ['Subordinate', 'Subordinate', 'Subordinate', 'superior'],
  leader: ['Leader', 'Leader', 'Leader', 'follower'], follower: ['Follower', 'Follower', 'Follower', 'leader'],
  lord: ['Lord', 'Lady', 'Liege', 'retainer'], retainer: ['Retainer', 'Retainer', 'Retainer', 'lord'],
  bodyguard: ['Bodyguard', 'Bodyguard', 'Bodyguard', 'protectee'], protectee: ['Protectee', 'Protectee', 'Protectee', 'bodyguard'],
  creator: ['Creator', 'Creator', 'Creator', 'creation'], creation: ['Creation', 'Creation', 'Creation', 'creator'],
  other: ['Other', 'Other', 'Other', 'other'],
};
const GROUPS = [
  ['Family', ['parent', 'child', 'sibling', 'olderSibling', 'youngerSibling', 'twin', 'half', 'grandparent', 'grandchild', 'greatGrandparent', 'greatGrandchild', 'auncle', 'nibling', 'cousin', 'ancestor', 'descendant', 'family', 'clan']],
  ['Step, adoptive and in-law', ['stepParent', 'stepChild', 'stepSibling', 'adoptiveParent', 'adoptedChild', 'fosterParent', 'fosterChild', 'godparent', 'godchild', 'guardian', 'ward', 'parentInLaw', 'childInLaw', 'siblingInLaw']],
  ['Romance', ['spouse', 'exSpouse', 'fiance', 'lover', 'ex', 'love', 'crush', 'admirer']],
  ['Bonds', ['friend', 'best', 'childhood', 'ally', 'teammate', 'comrade', 'classmate', 'partner', 'acquaintance']],
  ['Conflict', ['rival', 'enemy', 'nemesis', 'killer', 'victim']],
  ['Rank and teaching', ['mentor', 'student', 'master', 'apprentice', 'senpai', 'kohai', 'superior', 'subordinate', 'leader', 'follower', 'lord', 'retainer', 'bodyguard', 'protectee', 'creator', 'creation']],
  ['', ['other']],
];
const uniq = (a) => [...new Set(a)];
// [[group label, [kinds]]] for the picker, and the flat list.
export const RELATION_GROUPS = GROUPS.map(([g, roles]) => [g, uniq(roles.flatMap((r) => ROLES[r].slice(0, 3)))]);
export const RELATION_KINDS = uniq(RELATION_GROUPS.flatMap(([, k]) => k));
const ROLE_OF = {};
for (const [role, t] of Object.entries(ROLES)) for (const w of t.slice(0, 3)) ROLE_OF[w.toLowerCase()] ||= role;

// 'male' | 'female' | '' from whatever is typed in Gender.
export function genderOf(v) {
  const w = String(v || '').trim().toLowerCase().split(/[\s(,/;-]/)[0];
  if (['m', 'male', 'man', 'boy', 'he', 'him', 'masculine', 'guy'].includes(w)) return 'male';
  if (['f', 'female', 'woman', 'girl', 'she', 'her', 'feminine', 'lady'].includes(w)) return 'female';
  return '';
}

// What this character is to the other, given what the other is to this one.
export function inverseKind(kind, gender) {
  const role = ROLE_OF[String(kind || '').toLowerCase()];
  if (!role) return kind || '';
  const t = ROLES[ROLES[role][3]], g = genderOf(gender);
  return g === 'male' ? t[0] : g === 'female' ? t[1] : t[2];
}

const rid = () => Math.random().toString(36).slice(2, 10);
const rels = (e) => (Array.isArray(e?.data?.relations) ? e.data.relations : []);
const firstTo = (list, id) => list.find((r) => r?.target === id);

// before/after: the character's record before and after a save. get(id) returns a record.
// Returns [{ id, relations }] for every other character whose list must change.
export function mirrorRelations(before, after, get) {
  const self = after.id, prev = rels(before), next = rels(after);
  const gNow = after.data?.gender, gWas = before.data?.gender;
  const out = new Map();
  const listOf = (id) => out.get(id) || rels(get(id));
  const targets = new Set([...prev, ...next].map((r) => r?.target).filter((t) => t && t !== self));
  for (const t of targets) {
    const other = get(t);
    if (!other || other.type !== 'character') continue;
    const was = firstTo(prev, t), now = firstTo(next, t);
    const start = listOf(t);
    let list = start;
    const back = firstTo(start, self);
    if (now && !was && !back) {
      list = [...list, { id: rid(), target: self, kind: inverseKind(now.kind, gNow), detail: '', ...(now.unlock ? { unlock: now.unlock } : {}), mirror: true }];
    } else if (now && was && back?.mirror) {
      // Follow a kind or gender change only while the mirror still shows what it was made from.
      const kind = back.kind === inverseKind(was.kind, gWas) ? inverseKind(now.kind, gNow) : back.kind;
      const unlock = now.unlock || undefined;
      if (kind !== back.kind || JSON.stringify(unlock) !== JSON.stringify(back.unlock)) {
        const { unlock: _, ...rest } = back;
        list = list.map((r) => (r === back ? { ...rest, kind, ...(unlock ? { unlock } : {}) } : r));
      }
    } else if (!now && was && back?.mirror) {
      list = list.filter((r) => r !== back);
    }
    if (list !== start) out.set(t, list);
  }
  return [...out].map(([id, relations]) => ({ id, relations }));
}
