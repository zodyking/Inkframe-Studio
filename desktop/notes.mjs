// What each version brought, for the app (news.json) and for the release page (notes.md).
//   node desktop/notes.mjs <version being released> <news.json of the last release, may be missing> <out dir>
// A note counts as new when no release has carried it yet, whatever number its file has: changes are merged in any order.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { notesIn } from '../shared/news.js';

const DEFAULT = { title: 'Improvements', text: 'Small fixes to keep everything running smoothly.' };
const order = new Intl.Collator('en', { numeric: true }).compare;

// files: { '1.64.0': text }. last: the list the previous release carried.
export function history(version, files, last, date) {
  const names = Object.keys(files).sort((a, b) => order(b, a));
  const past = (last?.length ? last : names.filter((v) => order(v, version) < 0).map((v) => ({ version: v, date: 0, notes: notesIn(files[v]) }))).filter((r) => r.version !== version);
  const key = (n) => `${n.title}\n${n.text}`, told = new Set(past.flatMap((r) => r.notes.map(key)));
  const fresh = names.flatMap((v) => notesIn(files[v])).filter((n) => !told.has(key(n)));
  return [{ version, date, notes: fresh.length ? fresh : [DEFAULT] }, ...past].slice(0, 60);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [version, last, out] = process.argv.slice(2), dir = new URL('../news/', import.meta.url);
  const files = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => [f.slice(0, -3), readFileSync(new URL(f, dir), 'utf8')]));
  const all = history(version, files, existsSync(last) ? JSON.parse(readFileSync(last, 'utf8')) : null, Date.now());
  if (all[0].notes[0] === DEFAULT) console.error('::warning::Nothing new in news/ for this release.');
  writeFileSync(join(out, 'news.json'), JSON.stringify(all));
  writeFileSync(join(out, 'notes.md'), `${all[0].notes.map((n) => `- **${n.title}.** ${n.text}`).join('\n')}\n\nWindows 10/11 x64. Portable: download and run.\n`);
  console.log(readFileSync(join(out, 'notes.md'), 'utf8'));
}
