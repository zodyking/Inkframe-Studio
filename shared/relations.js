// Relationships are two-sided: adding, changing or removing one on a character updates the
// other character's matching entry. Entries made this way carry `mirror: true`; an entry the
// user wrote on both sides is never touched.

const INVERSE = { Mentor: 'Student', Student: 'Mentor', Subordinate: 'Superior', Superior: 'Subordinate' };
export const inverseKind = (k) => INVERSE[k] || k || '';

const rid = () => Math.random().toString(36).slice(2, 10);
const rels = (e) => (Array.isArray(e?.data?.relations) ? e.data.relations : []);
const firstTo = (list, id) => list.find((r) => r?.target === id);

// before/after: the character's record before and after a save. get(id) returns a record.
// Returns [{ id, relations }] for every other character whose list must change.
export function mirrorRelations(before, after, get) {
  const self = after.id, prev = rels(before), next = rels(after);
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
      list = [...list, { id: rid(), target: self, kind: inverseKind(now.kind), detail: '', ...(now.unlock ? { unlock: now.unlock } : {}), mirror: true }];
    } else if (now && was && back?.mirror) {
      // Follow a kind change only while the mirror still shows what it was made from.
      const kind = !was || back.kind === inverseKind(was.kind) ? inverseKind(now.kind) : back.kind;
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
