// Release notes, written for the people who use the app. Each line of a file in news/ that looks like
// "- **Title.** One or two sentences." is a note; everything else in it is ignored.
const plain = (s) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
export function notesIn(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^- \*\*(.+?)\*\*\s*(.*)$/); if (!m) continue;
    out.push({ title: plain(m[1]).replace(/\.$/, '').slice(0, 80), text: plain(m[2]).slice(0, 320) });
  }
  return out.slice(0, 20);
}
