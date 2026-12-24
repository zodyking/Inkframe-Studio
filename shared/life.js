// What happens to a character over the series, and what is true of them at any chapter or episode.
// Two sources, merged here:
// - the character's own data.life = [{ id, event, unlock: { manga, anime }, who, place, group, detail }]
// - a chapter's or episode's data.changes = [{ id, who, text, event }], written with its summary
// data.status is how they start the story; every later status comes from an event.
// point = { track: 'manga'|'anime', at: n }. all = every record of the series.

export const STATUSES = ['Alive', 'Deceased', 'Presumed dead', 'Missing', 'Captured', 'Sealed', 'Unknown'];
// Event -> the status it leaves behind, '' when it changes none.
export const LIFE = {
  Dies: 'Deceased', Revived: 'Alive', 'Presumed dead': 'Presumed dead', 'Goes missing': 'Missing', Returns: 'Alive',
  Captured: 'Captured', Sealed: 'Sealed', Freed: 'Alive',
  Joins: '', Leaves: '', Betrays: '', Promoted: '', Injured: '', 'Awakens power': '', 'Loses power': '', Marries: '', 'Secret revealed': '', 'Time skip': '', Other: '',
};
export const EVENTS = Object.keys(LIFE);
// What somebody was before an event that brings them back.
const BEFORE = { Revived: 'Deceased', Returns: 'Missing', Freed: 'Captured' };
export const eventOf = (s) => { const q = String(s ?? '').trim().toLowerCase(); return EVENTS.find((e) => e.toLowerCase() === q) || ''; };
// Out of the story unless something brings them back. The missing and captured can still be shown.
export const isGone = (status) => status === 'Deceased' || status === 'Sealed';

const arr = (v) => (Array.isArray(v) ? v : []);
const num = (v) => +v || 0;
const TYPE = { manga: 'chapter', anime: 'episode' };
export const unitWord = (track) => TYPE[track];

// The episode that adapts a chapter, so a death set for the manga also counts in the anime.
export const adapted = (all, n) => {
  const ch = all.find((e) => e.type === 'chapter' && num(e.data.number) === n);
  const eps = ch ? all.filter((e) => e.type === 'episode' && arr(e.data.adapts).includes(ch.id)).map((e) => num(e.data.number)).filter(Boolean) : [];
  return eps.length ? Math.max(...eps) : 0;
};

// Everything that happens to a character on one track, in order.
// [{ id, event, status, at, text, who, place, group, unit }], unit: the record it was written in, if any.
export function lifeOf(c, all, track) {
  const own = arr(c?.data?.life).filter((x) => x?.event).map((x) => {
    const n = num(x.unlock?.[track]), at = n || (track === 'anime' && num(x.unlock?.manga) ? adapted(all, num(x.unlock.manga)) : 0);
    return { id: x.id, event: x.event, status: LIFE[x.event] || '', at, text: x.detail || '', who: x.who || '', place: x.place || '', group: x.group || '', unit: '', set: !!n };
  }).filter((x) => x.at);
  const told = all.filter((e) => e.type === TYPE[track] && num(e.data.number)).flatMap((e) => arr(e.data.changes).filter((x) => x.who === c.id && x.event).map((x) => ({ id: x.id, event: x.event, status: LIFE[x.event] || '', at: num(e.data.number), text: x.text || '', who: '', place: '', group: '', unit: e.id, set: true })));
  const out = [];
  // Told twice is still one event: the author's own entry wins over the one in the chapter, and both over an adapted one.
  for (const x of [...own, ...told].sort((a, b) => a.at - b.at)) {
    const same = x.status ? out.findLastIndex((y) => y.status) : out.findIndex((y) => y.at === x.at && y.event === x.event && (!x.unit || !y.unit));
    if (same < 0 || out[same].event !== x.event) { out.push(x); continue; }
    const y = out[same], best = weight(x) > weight(y) ? x : y, other = best === x ? y : x;
    out.splice(same, 1); out.push({ ...best, text: best.text || other.text });
  }
  return out.sort((a, b) => a.at - b.at);
}
const weight = (x) => (x.set ? 1 : 0) + (x.unit ? 0 : 1);

const start = (c, list) => {
  // Set for the other track only, or without a number yet, an event still says how things were before it.
  const loose = arr(c?.data?.life).find((x) => LIFE[x?.event]), base = c?.data?.status || '';
  const first = list.find((x) => x.status) || (loose && { event: loose.event, status: LIFE[loose.event] });
  if (!first) return base;
  // A record that only says how it ends up ("Deceased") started out differently.
  if (BEFORE[first.event] && (!base || base === 'Alive')) return BEFORE[first.event];
  return !base || base === first.status ? 'Alive' : base;
};

// Status after a chapter or episode, or going into it with before. Without a point, as things stand at the end.
export function statusAt(c, all, point, { before = false } = {}) {
  if (!point) {
    const [m, a] = [statusAt(c, all, { track: 'manga', at: Infinity }), statusAt(c, all, { track: 'anime', at: Infinity })];
    const loose = arr(c?.data?.life).findLast((x) => LIFE[x?.event] && !num(x.unlock?.manga) && !num(x.unlock?.anime));
    if (loose) return LIFE[loose.event];
    return lifeOf(c, all, 'manga').some((x) => x.status) ? m : a;
  }
  const list = lifeOf(c, all, point.track), past = list.filter((x) => x.status && (before ? x.at < point.at : x.at <= point.at));
  return past.at(-1)?.status || start(c, list);
}

// Groups somebody belongs to at a point, or at the end: their affiliations, less the ones joined later or already left.
export function groupsAt(c, all, point) {
  const now = arr(c?.data?.affiliation);
  if (!point) { const track = lifeOf(c, all, 'manga').some((x) => x.group) ? 'manga' : 'anime'; return groupsAt(c, all, { track, at: Infinity }); }
  const moves = lifeOf(c, all, point.track).filter((x) => x.group && ['Joins', 'Leaves'].includes(x.event));
  return [...new Set([...now, ...moves.map((x) => x.group)])].filter((id) => {
    const mine = moves.filter((x) => x.group === id), last = mine.findLast((x) => x.at <= point.at);
    return last ? last.event === 'Joins' : mine.length ? mine[0].event === 'Leaves' : true;
  });
}

const nameOf = (g, id) => g?.[id]?.name || '';
// "Dies in chapter 12 (Goro Akabane; at Lanternwake): protecting the crew"
export function lifeText(x, g, track) {
  const more = [nameOf(g, x.group), nameOf(g, x.who) && `by or with ${nameOf(g, x.who)}`, nameOf(g, x.place) && `at ${nameOf(g, x.place)}`].filter(Boolean).join('; ');
  return `${x.event}${x.at && track ? ` in ${TYPE[track]} ${x.at}` : ''}${more ? ` (${more})` : ''}${x.text ? `: ${x.text.replace(/\s+/g, ' ').trim()}` : ''}`;
}

// Everything there is to show, both tracks together, for the wiki: [{ id, at: { manga, anime }, event, text, who, place, group, unit }].
// Up to point, when given. Entries with no chapter or episode yet come last, and only without a point.
export function storyOf(c, all, point) {
  const own = arr(c?.data?.life).filter((x) => x?.event || x?.detail).map((x) => ({ id: x.id, at: { manga: num(x.unlock?.manga), anime: num(x.unlock?.anime) }, event: x.event || '', text: x.detail || '', who: x.who || '', place: x.place || '', group: x.group || '', unit: '' }));
  const told = ['manga', 'anime'].flatMap((track) => all.filter((e) => e.type === TYPE[track]).flatMap((e) => arr(e.data.changes).filter((x) => x.who === c.id && (x.text || x.event)).map((x) => ({ id: e.id + x.id, at: { manga: 0, anime: 0, [track]: num(e.data.number) }, event: x.event || '', text: x.text || '', who: '', place: '', group: '', unit: e.id }))));
  const twice = (x) => x.event && own.some((o) => o.event === x.event && ['manga', 'anime'].some((t) => x.at[t] && o.at[t] === x.at[t]));
  const list = [...own, ...told.filter((x) => !twice(x))].filter((x) => !point || (x.at[point.track] && x.at[point.track] <= point.at));
  const key = (x) => (point ? x.at[point.track] : x.at.manga || (x.at.anime ? 1e5 + x.at.anime : 1e9));
  return list.sort((a, b) => key(a) - key(b));
}
