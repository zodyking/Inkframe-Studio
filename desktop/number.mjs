// The number this build is published under: its own, or the next one after the newest release when that is not lower.
// Changes are merged in any order, and a copy of the app only updates to a higher number.
//   gh api ... --jq '.[].tag_name' | node desktop/number.mjs 1.49.0
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function number(own, tags) {
  const all = tags.map((t) => t.trim().match(/^v(\d+)\.(\d+)\.(\d+)$/)?.slice(1).map(Number)).filter(Boolean);
  const by = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2], top = all.sort(by).at(-1), me = own.split('.').map(Number);
  return !top || by(me, top) > 0 ? own : `${top[0]}.${top[1]}.${top[2] + 1}`;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(number(process.argv[2], readFileSync(0, 'utf8').split('\n')));
