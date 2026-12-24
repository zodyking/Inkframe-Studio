// The story from the top down: series story script → arcs → chapter and episode summaries → scripts.
// Every writer gets its place in that story from here, so chapters follow on from one another.

import { plain } from './rich.js';
import { worldBook } from './world.js';
import { castOrder, isFiller, waiting, trackOf } from './casting.js';
import { isGone, statusAt } from './life.js';

const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const word = (e) => (e.type === 'chapter' ? 'Chapter' : 'Episode');
export const unitName = (e) => `${word(e)} ${e.data.number ?? ''}`.trim();
export const titled = (e) => (hasDefaultName(e) ? unitName(e) : `${unitName(e)}, ${e.name}`);
export const hasDefaultName = (e) => !e.name || /^(untitled|(chapter|episode)\s*\d*)$/i.test(e.name.trim());

export const arcsOf = (series) => (Array.isArray(series?.data?.arcs) ? series.data.arcs : []).filter((a) => a && typeof a === 'object');
export const arcOf = (series, e) => arcsOf(series).find((a) => a.id === e?.data?.arc);
export const hasStory = (series) => !!String(series?.data?.story || '').trim();
export const hasSummary = (e) => !!String(e?.data?.synopsis || '').trim();
// Nothing planned, written or drawn yet: free for the planner to fill.
export const isBlank = (e) => !hasSummary(e) && !e.data.script?.scenes?.length && !(e.data.pages || []).length && !(e.data.scenes || []).length;
export const inOrder = (list) => [...list].sort((a, b) => (+a.data.number || 0) - (+b.data.number || 0));
export const siblings = (e, all) => {
  const n = +e.data.number || 0, same = inOrder(all.filter((x) => x.type === e.type && x.id !== e.id));
  return { before: same.filter((x) => (+x.data.number || 0) < n), after: same.filter((x) => (+x.data.number || 0) > n) };
};

// What happens in a chapter or episode: its script once written, otherwise its summary.
export function gist(e, max = 700) {
  const told = (e.data.script?.scenes || []).map((s) => String(s.summary || '').trim()).filter(Boolean).join(' ');
  return clip(plain(told || e.data.synopsis), max);
}

export const bible = (series) => {
  const d = series?.data || {};
  return [`Series: ${series?.name || ''}.`, d.logline, d.genre?.length && `Genre: ${[].concat(d.genre).join(', ')}.`, d.tone && `Tone: ${d.tone}.`, d.audience && `Audience: ${d.audience}.`].filter(Boolean).join(' ');
};

export function planText(e) {
  return [
    `Summary: ${e.data.synopsis || ''}`,
    e.data.moments?.length ? `Key moments, in order:\n${e.data.moments.map((m) => `- ${m}`).join('\n')}` : '',
    e.data.hook ? `Ends on: ${e.data.hook}` : '',
  ].filter(Boolean).join('\n');
}

export function arcText(series) {
  return arcsOf(series).map((a, i) => `${i + 1}. ${a.name || 'Arc'}: ${a.summary || ''}`).join('\n');
}

// Where a chapter or episode sits in the story. full: with the whole story script, for planning;
// otherwise only its arc and neighbours, which is all a single scene needs.
export function storyContext(series, all, e, { full = true } = {}) {
  const out = [], arc = arcOf(series, e), { before, after } = siblings(e, all);
  if (full && hasStory(series)) out.push(`STORY SCRIPT (whole series):\n${String(series.data.story).trim().slice(0, 12000)}`);
  if (full && arcsOf(series).length) out.push(`ARCS:\n${arcText(series)}`);
  if (arc) out.push(`CURRENT ARC: ${arc.name}${full ? '' : `: ${arc.summary || ''}`}`);
  const past = before.filter((x) => gist(x));
  if (past.length) {
    const near = past.slice(-2), far = full ? past.slice(0, -2) : [];
    out.push(`ALREADY HAPPENED:\n${[...far.map((x) => `${titled(x)}: ${gist(x, 180)}`), ...near.map((x) => `${titled(x)}: ${gist(x)}`)].join('\n')}`);
    if (past.at(-1).data.hook) out.push(`The previous one ended on: ${past.at(-1).data.hook}`);
  }
  const next = after.find((x) => gist(x));
  if (next) out.push(`COMES NEXT (lead toward it, do not tell it): ${titled(next)}: ${gist(next, 300)}`);
  return out.join('\n\n');
}
export const STORY_RULE = 'Follow the story script and arc, continue from what already happened, and never contradict it or reveal later events early.';

const has = (text, w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(text);

// Who the writer gets full profiles for: the picked cast, script speakers and anyone named in the plan; else the leads.
export function castFor(e, g, extra = '') {
  const chars = Object.values(g).filter((x) => x.type === 'character');
  const ids = new Set((e.data.cast || []).filter((id) => g[id]?.type === 'character'));
  for (const s of e.data.script?.scenes || []) for (const b of s.beats || []) if (g[b.speaker]?.type === 'character') ids.add(b.speaker);
  // People a script shows without a line count too.
  const text = [e.data.synopsis, ...(e.data.moments || []), e.data.hook, ...(e.data.script?.scenes || []).flatMap((s) => [s.summary, ...(s.beats || []).filter((b) => b.kind === 'action').map((b) => b.text)]), extra].filter(Boolean).join('\n');
  for (const c of chars) { const first = c.name.trim().split(/\s+/)[0]; if (has(text, c.name.trim()) || (first.length > 2 && has(text, first))) ids.add(c.id); }
  const point = { track: trackOf(e.type), at: +e.data.number || Infinity };
  const all = Object.values(g);
  if (!ids.size) for (const c of castOrder(chars.filter((x) => !isGone(statusAt(x, all, point, { before: true })) && ['Protagonist', 'Deuteragonist', 'Antagonist', 'Rival'].includes(x.data.role) && !waiting(x, point))).slice(0, 4)) ids.add(c.id);
  return [...ids].slice(0, 12);
}

// One line for everybody and everywhere else, so writers know who and what exists.
// point: leaves out people who only enter later.
export function roster(g, skip = [], point) {
  const all = Object.values(g), off = new Set(skip);
  const line = (e, kind) => `${e.name}${kind ? ` (${kind})` : ''}${e.data.summary ? `: ${clip(e.data.summary, 110)}` : ''}`;
  const role = (c) => { const now = point && statusAt(c, all, point, { before: true }); return [isFiller(c) ? `${c.data.role}, small parts only` : c.data.role, now && now !== 'Alive' && now.toLowerCase()].filter(Boolean).join(', '); };
  const chars = castOrder(all.filter((x) => x.type === 'character' && !off.has(x.id) && !waiting(x, point))).slice(0, 40), places = worldBook(g, { point });
  return [chars.length && `${off.size ? 'OTHER CHARACTERS' : 'CHARACTERS'}:\n${chars.map((c) => line(c, role(c))).join('\n')}`, places].filter(Boolean).join('\n\n');
}
