// Jumps to a piece of text on the page that is about to open and marks it for a moment.
const HL = globalThis.CSS?.highlights && globalThis.Highlight ? CSS.highlights : null;
let timer, fade;

function find(quote) {
  for (const b of document.querySelectorAll('.main textarea, .main input:not([type]), .main input[type=text]')) { const i = b.value.indexOf(quote); if (i >= 0) return { box: b, i }; }
  // Editors first: the same words can also stand in a list beside them.
  for (const root of [...document.querySelectorAll('.main .ProseMirror'), ...document.querySelectorAll('.main')]) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = []; let text = '', n;
    while ((n = walk.nextNode())) { nodes.push([n, text.length]); text += n.data; }
    const i = text.indexOf(quote); if (i < 0) continue;
    const at = (p) => { const [x, s] = nodes.findLast(([, s]) => s <= p); return [x, p - s]; }, r = document.createRange();
    r.setStart(...at(i)); const [end, off] = at(i + quote.length - 1); r.setEnd(end, off + 1);
    return { range: r };
  }
}
export function spotlight(quote) {
  clearInterval(timer); clearTimeout(fade); HL?.delete('spot'); if (!quote) return;
  let left = 25;
  timer = setInterval(() => {
    const hit = find(quote); if (!hit && --left > 0) return;
    clearInterval(timer); if (!hit) return;
    if (hit.box) { hit.box.focus({ preventScroll: true }); hit.box.setSelectionRange(hit.i, hit.i + quote.length); return hit.box.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    HL?.set('spot', new Highlight(hit.range)); fade = setTimeout(() => HL?.delete('spot'), 8000);
    hit.range.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 160);
}
