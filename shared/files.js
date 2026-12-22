// The Story page as folders and files. Nothing is copied: a file is a window on the record that holds the text,
// so the manga and anime steps, the writers and the Story page all work on the same script.
// Files and folders the user adds are records of type 'note': data { folder, parent, text }.
import { arcsOf, arcOf, inOrder, hasDefaultName, unitName } from './story.js';
import { scriptText } from './director.js';
import { plain } from './rich.js';

const folder = (key, name, icon, children, x = {}) => ({ key, name, icon, folder: true, children, ...x });
const file = (key, name, icon, at, x = {}) => ({ key, name, icon, at, ...x });
export const UNIT_ROOT = { chapter: 'manga', episode: 'anime' };
export const arcName = (a, i) => a?.name || `Arc ${i + 1}`;
export const unitLabel = (e) => (hasDefaultName(e) ? unitName(e) : `${e.data.number ?? ''}. ${e.name}`.replace(/^\. /, ''));

// at: [id, sub] is the address of a file on the Story page.
export function storyTree(series, ents) {
  const all = Object.values(ents), notes = all.filter((e) => e.type === 'note'), arcs = arcsOf(series);
  const units = (type) => {
    const list = inOrder(all.filter((e) => e.type === type));
    const one = (e) => folder(e.id, unitLabel(e), type, [file(`${e.id}/summary`, 'Summary', 'summary', [e.id, 'summary'], { unit: e.id }), file(`${e.id}/script`, 'Script', 'script', [e.id, 'script'], { unit: e.id })], { unit: e.id });
    const root = UNIT_ROOT[type];
    return [
      ...arcs.map((a, i) => { const key = `${root}:${a.id}`; return folder(key, arcName(a, i), 'arc', list.filter((e) => arcOf(series, e) === a).map(one), { group: a.id, type }); }),
      ...list.filter((e) => !arcOf(series, e)).map(one),
    ];
  };
  const tree = [
    folder('series', 'Series', 'series', [
      file('script', 'Story script', 'script', ['script']), file('premise', 'Premise', 'premise', ['premise']), file('look', 'Art style', 'look', ['look']),
      folder('arcs', 'Arcs', 'arc', arcs.map((a, i) => file(a.id, arcName(a, i), 'arcfile', [a.id], { arc: a.id }))),
    ]),
    folder('manga', 'Manga', 'chapter', units('chapter'), { type: 'chapter' }),
    folder('anime', 'Anime', 'episode', units('episode'), { type: 'episode' }),
    folder('notes', 'Notes', 'notes', []),
  ];
  // The user's own files and folders hang where they were put. A lost or looping parent lands in Notes.
  const at = {}, index = (n) => { if (n.folder) { at[n.key] = n; n.children.forEach(index); } }; tree.forEach(index);
  const mine = Object.fromEntries(notes.map((e) => [e.id, e.data.folder ? folder(e.id, e.name, 'folder', [], { note: e.id }) : file(e.id, e.name, 'note', [e.id], { note: e.id })]));
  const home = (e, seen = new Set([e.id])) => { let p = e.data.parent; while (mine[p]?.folder) { if (seen.has(p)) return false; seen.add(p); p = ents[p].data.parent; } return true; };
  for (const e of [...notes].sort((a, b) => !!b.data.folder - !!a.data.folder || a.name.localeCompare(b.name, undefined, { numeric: true }))) {
    const p = e.data.parent, into = (home(e) && ((mine[p]?.folder && mine[p]) || at[p])) || at.notes;
    into.children.push(mine[e.id]);
  }
  // Arcs are only shown inside Manga and Anime once something is in them.
  for (const root of [at.manga, at.anime]) root.children = root.children.filter((n) => !n.group || n.children.length);
  return tree;
}

// Folders from the top down to a file or folder, itself last.
export function pathOf(tree, key) {
  for (const n of tree) {
    if (n.key === key) return [n];
    const p = n.children && pathOf(n.children, key);
    if (p?.length) return [n, ...p];
  }
  return [];
}
export const filesIn = (tree) => tree.flatMap((n) => (n.folder ? filesIn(n.children) : [n]));
export const under = (n, key) => n.key === key || (n.children || []).some((c) => under(c, key));

// What a file says, for search.
export function fileText(f, series, ents) {
  const d = series.data || {}, name = (id) => ents[id]?.name;
  if (f.arc) return plain(arcsOf(series).find((a) => a.id === f.arc)?.summary);
  if (f.note) return plain(ents[f.note]?.data.text);
  if (f.unit) { const e = ents[f.unit]; return f.at[1] === 'script' ? scriptText(e.data.script, name) : [plain(e.data.synopsis), ...(e.data.moments || []), e.data.hook].filter(Boolean).join('\n'); }
  if (f.key === 'script') return plain(d.story);
  return (f.key === 'premise' ? [d.logline, [].concat(d.genre || []).join(', '), d.audience, d.tone] : [d.artStyle, d.coloring, d.negative, d.mangaStyle, d.animeStyle]).filter(Boolean).join('\n');
}
export function searchFiles(tree, series, ents, q, max = 40) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return [];
  return filesIn(tree).map((f) => {
    const path = pathOf(tree, f.key).slice(0, -1).map((n) => n.name).join(' / '), text = fileText(f, series, ents), low = text.toLowerCase(), title = `${path} ${f.name}`.toLowerCase();
    if (!words.every((w) => title.includes(w) || low.includes(w))) return null;
    const i = Math.min(...words.map((w) => low.indexOf(w)).filter((x) => x >= 0)), from = Math.max(0, i - 30);
    return { f, path, hit: Number.isFinite(i) ? `${from ? '…' : ''}${text.slice(from, i + 90).replace(/\s+/g, ' ').trim()}` : '', rank: words.every((w) => title.includes(w)) ? 0 : 1 };
  }).filter(Boolean).sort((a, b) => a.rank - b.rank).slice(0, max);
}
