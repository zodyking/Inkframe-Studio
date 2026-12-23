// What on the open page can be read aloud. A page marks its text with ref={useReadable(title)}; the newest one counts.
import { useCallback, useRef, useSyncExternalStore } from 'react';

let pages = []; const subs = new Set(), tell = () => subs.forEach((f) => f());
export function useReadable(title) {
  const t = useRef(title), was = useRef(null); t.current = title;
  return useCallback((node) => {
    if (was.current) pages = pages.filter((p) => p.node !== was.current);
    if (node) pages = [...pages, { node, title: t }];
    was.current = node; tell();
  }, []);
}
export const usePage = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => pages.at(-1) || null);

const INLINE = new Set(['A', 'SPAN', 'B', 'STRONG', 'EM', 'I', 'U', 'S', 'SMALL', 'SUB', 'SUP', 'CODE', 'MARK', 'Q', 'TIME']);
const QUIET = 'button:not(.bt-spk),svg,img,figure,select,table,.chip,.was,.nm-back,.empty,.print-sheet,[aria-hidden="true"],[data-quiet]';
const HEAD = { H1: 1, H2: 2, H3: 3, H4: 4, H5: 5, H6: 6, LABEL: 7, DT: 8 }, BODY = 9;
// checkVisibility() calls "display: contents" hidden, though its children show.
const hidden = (n) => { const c = getComputedStyle(n); return c.display === 'none' || c.visibility === 'hidden'; };
const PAUSE = (level) => (level <= 6 ? 0.5 : level < BODY ? 0.15 : 0.35);

// Paragraph by paragraph: { text, pause, level, parts: [{ node, at }] } so a place in the text can be found on the page again.
export function collect(root) {
  const out = []; let cur = null;
  const flush = () => { if (cur && /[\p{L}\p{N}]/u.test(cur.text)) out.push(cur); cur = null; };
  const add = (text, level, node) => { cur ||= { text: '', level, parts: [] }; if (node) cur.parts.push({ node, at: cur.text.length }); cur.text += text; };
  const walk = (n, level) => {
    if (n.nodeType === 3) { if (cur || n.data.trim()) add(n.data, level, n); return; }
    if (n.nodeType !== 1) return;
    if (n.tagName === 'BR') { if (cur) cur.text += ' '; return; }
    const field = n.tagName === 'TEXTAREA' || (n.tagName === 'INPUT' && n.matches('.st-title,.pl-name'));
    if ((n.tagName === 'INPUT' && !field) || n.matches(QUIET) || hidden(n)) return;
    if (field) { flush(); if (n.value.trim()) { const l = n.tagName === 'INPUT' ? 1 : BODY; n.value.split(/\n+/).forEach((text) => out.push({ text, level: l, parts: [], el: n })); } return; }
    if (n.matches('.bt-spk')) { flush(); if (!n.matches('.unset')) { add(n.textContent, 8, n.firstChild); flush(); } return; }
    if (INLINE.has(n.tagName)) { n.childNodes.forEach((c) => walk(c, level)); return; }
    flush(); const l = HEAD[n.tagName] || level; n.childNodes.forEach((c) => walk(c, l)); flush();
  };
  walk(root, BODY); flush();
  // A form is its written fields; the rest is buttons and pictures. A lone letter stands in for a missing portrait.
  const form = root.dataset.form !== undefined, list = out.filter((b) => b.el || b.level < BODY || (!form && b.text.trim().length > 1));
  // A heading with nothing to read under it (a row of pictures, an empty field) stays silent.
  const kept = []; for (const b of list.reverse()) if (b.level >= BODY || (kept.length && kept.at(-1).level > b.level)) kept.push(b);
  return kept.reverse().map((b) => ({ ...b, pause: PAUSE(b.level) }));
}
export function rangeOf(b, from, to) {
  const spot = (i, end) => { const p = b.parts.findLast((x) => (end ? x.at < i : x.at <= i)) || b.parts[0]; return p?.node.isConnected && [p.node, Math.max(0, Math.min(p.node.length, i - p.at))]; };
  const a = spot(from), z = spot(to, true); if (!a || !z) return null;
  const r = document.createRange(); r.setStart(...a); r.setEnd(...z); return r;
}
// Only what is selected, when something is.
export function chosen(blocks, root) {
  const s = getSelection(); if (!s?.rangeCount || s.isCollapsed) return blocks;
  const r = s.getRangeAt(0); if (!root.contains(r.commonAncestorContainer) || s.toString().trim().length < 3) return blocks;
  const place = (p, c, o, end) => { if (p.node === c) return Math.max(0, Math.min(p.node.length, o)); const k = document.createRange(); k.selectNodeContents(p.node); const before = r.comparePoint(p.node, 0); return end ? (before > 0 ? 0 : p.node.length) : before < 0 && r.comparePoint(p.node, p.node.length) < 0 ? p.node.length : 0; };
  const cut = blocks.flatMap((b) => { const parts = b.parts.filter((p) => r.intersectsNode(p.node)); if (!parts.length) return []; const a = parts[0], z = parts.at(-1), from = a.at + place(a, r.startContainer, r.startOffset), to = z.at + place(z, r.endContainer, r.endOffset, true); return to > from && b.text.slice(from, to).trim() ? [{ ...b, text: ' '.repeat(from) + b.text.slice(from, to) }] : []; });
  return cut.length ? cut : blocks;
}
// Where the cursor stands while someone is writing: the paragraph it is in, or 0.
export function atCursor(blocks, root) {
  const el = document.activeElement; if (!root.contains(el)) return 0;
  const n = el.matches('textarea') ? el : el.isContentEditable && getSelection()?.focusNode; if (!n) return 0;
  return Math.max(0, blocks.findIndex((b) => b.el === n || b.parts.some((p) => p.node === n)));
}
