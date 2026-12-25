// Lays a wiki page out as finished A4 pages before it is printed. The browser gets pages with no margins of their own,
// so it has nowhere to put its date and title, and nothing is ever cut by a page edge.
//
// Source (hidden, made by PrintSheet): .psheet > .pb-sec*, each with a .pb-c of .pb-u blocks and perhaps a .pb-h and a
// .pb-decor, which is art laid behind its first page. data-page names the look of its pages; every section starts a new
// page, except that one with data-flow goes on below another of the same look.
// A block stays whole. data-split: text that may run on to the next page. data-keep: stays with the block after it.
// data-grow: holds pictures sized by --k, which fill a page or save one.
// .pb-tail is the art of a page that carries on from the one before. data-fx boxes are painted last, once their size is known.

import { drawFx, seedOf } from './pagefx.js';

const SIZES = [[1, 1, 1], [.92, .85, .94], [.84, .72, .86]]; // pictures, space, small type
// Too tall, or, where text is set in columns, one column too many.
const over = (box) => box.scrollHeight > box.clientHeight + 1 || [...box.querySelectorAll('.pb-c')].some((x) => getComputedStyle(x).columnCount !== 'auto' && x.scrollWidth > x.clientWidth + 1);
const el = (cls, ...kids) => { const x = document.createElement('div'); x.className = cls; x.append(...kids); return x; };

// A cutout stands on the page; a picture with its own background fills a frame.
function markArt(img) {
  if (!img.naturalWidth) return;
  const c = document.createElement('canvas'); c.width = c.height = 24;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 24, 24);
  const px = g.getImageData(0, 0, 24, 24).data, clear = [0, 23, 24 * 23, 24 * 24 - 1].filter((i) => px[i * 4 + 3] < 40).length;
  img.dataset.art = clear > 1 ? 'cut' : 'full';
  if (img.naturalWidth > img.naturalHeight * .85) img.dataset.wide = '';
}

// The part of a block that fits, and the rest. Cuts between words.
function split(unit, fits) {
  const text = unit.textContent, stops = [...text.matchAll(/\s+/g)].map((m) => m.index + m[0].length);
  const cut = (at, tail) => {
    const x = unit.cloneNode(true), r = document.createRange(), walk = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
    let n, left = at;
    while ((n = walk.nextNode()) && left > n.length) left -= n.length;
    r.selectNodeContents(x);
    if (n) tail ? r.setEnd(n, left) : r.setStart(n, left);
    r.deleteContents();
    return x;
  };
  let lo = 0, hi = stops.length - 1, best = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (fits(cut(stops[mid], false))) { best = mid; lo = mid + 1; } else hi = mid - 1; }
  if (best < 0) return null;
  const rest = cut(stops[best], true);
  rest.classList.add('on');
  return [cut(stops[best], false), rest];
}

function layOut(src, book, [k, air, fs]) {
  book.replaceChildren();
  book.style.setProperty('--k', k); book.style.setProperty('--air', air); book.style.setProperty('--fs', fs);
  let body, kind = null;
  const newPage = (as, more) => { body = el('pb-body'); book.append(el(`pb-page ${as.split(' ').map((x) => `p-${x}`).join(' ')}${more ? ' more' : ''}`, body)); kind = as; };

  for (const from of src.children) {
    const sec = from.cloneNode(true), decor = sec.querySelector('.pb-decor'), tail = sec.querySelector('.pb-tail'), as = sec.dataset.page;
    decor?.remove(); tail?.remove();
    const dress = (more) => { const x = (!more && decor) || tail; if (x) body.before(x.cloneNode(true)); };
    const units = [...sec.querySelectorAll('.pb-c > .pb-u')];
    if (!units.length) continue;
    sec.querySelector('.pb-c').replaceChildren();
    let shell, box;
    const open = () => { shell = sec.cloneNode(true); box = shell.querySelector('.pb-c'); body.append(shell); };
    if (!('flow' in sec.dataset && kind?.split(' ')[0] === as.split(' ')[0])) { newPage(as); dress(); }
    open();
    const queue = [...units], next = () => { newPage(as, true); dress(true); open(); };
    while (queue.length) {
      const u = queue.shift();
      box.append(u);
      if (!over(body)) continue;
      const fresh = body.children.length === 1 && box.children.length === 1;
      if ('split' in u.dataset || fresh) {
        const room = body.getBoundingClientRect().bottom - u.getBoundingClientRect().top;
        u.remove();
        const parts = (room > 90 || fresh) && split(u, (x) => { box.append(x); const ok = !over(body); x.remove(); return ok; });
        if (parts) { box.append(parts[0]); queue.unshift(parts[1]); next(); continue; }
        if (fresh) { box.append(u); if (queue.length) next(); continue; }
      } else u.remove();
      queue.unshift(u);
      while (box.lastElementChild && 'keep' in box.lastElementChild.dataset) { queue.unshift(box.lastElementChild); box.lastElementChild.remove(); }
      if (!box.children.length) shell.remove();
      if (!body.children.length) { body.parentElement.remove(); newPage(as); dress(); open(); } else next();
    }
  }
  return book.children.length;
}

// The largest value of a property that still fits the page.
function grow(page, body, prop, lo, hi, unit = '') {
  for (let n = 0; n < 7; n++) { const mid = (lo + hi) / 2; page.style.setProperty(prop, mid + unit); if (over(body)) hi = mid; else lo = mid; }
  page.style.setProperty(prop, lo + unit);
}

// Titles shrink to their page, pictures take up the room a page has left, then the space between things opens up.
function settle(book, [k, air, fs]) {
  const pages = [...book.children];
  pages.forEach((page, i) => {
    const body = page.querySelector('.pb-body'), name = page.querySelector('h1');
    if (name) { const box = name.parentElement, wide = box.clientWidth - 2 * parseFloat(getComputedStyle(box).paddingLeft); for (let s = 76; s > 20 && (name.scrollWidth > wide + 1 || name.offsetHeight > page.offsetHeight * .25); s -= 2) name.style.fontSize = `${s - 2}pt`; page.style.setProperty('--plate', `${box.offsetHeight}px`); return; }
    if (body.querySelector('[data-grow]')) grow(page, body, '--k', k, page.classList.contains('p-scenes') ? 2.1 : 1.6);
    grow(page, body, '--fs', fs, page.matches('.p-who, .p-stats') ? 1.2 : 1.06);
    grow(page, body, '--air', air, 1.9);
    // The effect along the lower edge rises to meet a page with little on it.
    const low = page.querySelector('.pb-fx.low');
    if (low && !page.matches('.p-who, .p-mind')) {
      const mm = 96 / 25.4, end = Math.max(0, ...[...body.querySelectorAll('.pb-u')].map((u) => u.getBoundingClientRect().bottom)), free = page.getBoundingClientRect().bottom - end - 5 * mm;
      low.style.height = `${Math.max(40 * mm, Math.min(free, 125 * mm))}px`;
    }
    page.querySelectorAll('[data-fit]').forEach((x) => { for (let s = parseFloat(getComputedStyle(x).fontSize); s > 8 && over(x); s -= .5) x.style.fontSize = `${s}px`; });
    page.append(el('pb-foot', Object.assign(document.createElement('b'), { textContent: i + 1 }), Object.assign(document.createElement('span'), { textContent: book.dataset.name })));
  });
}

// Any CSS color as #rrggbb.
function hexOf(book, css) {
  const x = el(''), c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  x.style.color = css; book.append(x); c.fillStyle = getComputedStyle(x).color; x.remove(); c.fillRect(0, 0, 1, 1);
  return '#' + [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join('');
}

function paint(book) {
  const own = Object.fromEntries(['deep', 'glow', 'soft', 'mid', 'type'].map((k) => [k, hexOf(book, `var(--${k})`)]));
  const base = { ...own, mist: own.glow, dusk: own.type, dark: own.deep, pale: own.mid, gold: '#ffc940', brass: '#b8842c', white: '#ffffff', line: '#16181c', ink: own.deep, page: own.deep, edge: '#f4efe4' };
  const mm = 25.4 / 96, seed = seedOf(book.dataset.name);
  book.querySelectorAll('[data-fx]').forEach((x, i) => {
    const o = JSON.parse(x.dataset.o || '{}'), colors = { ...base };
    for (const k of ['line', 'ink', 'page', 'edge']) if (o[k]) colors[k] = base[o[k]] || o[k];
    if (x.offsetWidth) x.replaceChildren(drawFx(x.dataset.fx, x.offsetWidth * mm, x.offsetHeight * mm, { ...o, seed: seed + i * 7919, colors, up: x.classList.contains('low') }));
  });
}

export const openBook = () => document.querySelector('.pb-book');

export function buildBook(src) {
  if (openBook()) return openBook();
  src.querySelectorAll('img').forEach(markArt);
  const book = el('pb-book'), sheet = document.createElement('style');
  Object.assign(book.dataset, { name: src.dataset.name, series: src.dataset.series });
  book.style.cssText = src.style.cssText;
  sheet.id = 'pb-paper';
  sheet.textContent = '@page { size: A4; margin: 0 }';
  document.head.append(sheet);
  document.body.append(book);
  // The size with the fewest pages, and of those the largest pictures.
  let best = null;
  for (const k of SIZES) { const n = layOut(src, book, k); if (!best || n < best.n) best = { k, n }; }
  layOut(src, book, best.k);
  settle(book, best.k);
  paint(book);
  return book;
}

let made = [];
export function closeBook() { made.forEach((u) => URL.revokeObjectURL(u)); made = []; openBook()?.remove(); document.getElementById('pb-paper')?.remove(); }

const ready = (root) => Promise.all([...root.querySelectorAll('img')].map((x) => x.decode().catch(() => {})));

// Pictures with no see-through parts go in as JPEG at print size, so the file stays small enough to send.
async function lighten(book) {
  const once = new Map();
  await Promise.all([...book.querySelectorAll('img[data-art=full]')].map(async (img) => {
    if (!once.has(img.src)) once.set(img.src, new Promise((done) => {
      const c = document.createElement('canvas'), s = Math.min(1, 1900 / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => { const u = b && URL.createObjectURL(b); if (u) made.push(u); done(u); }, 'image/jpeg', .88);
    }));
    const u = await once.get(img.src);
    if (u) img.src = u;
  }));
}

export async function printBook(src, title) {
  await Promise.all([ready(src), document.fonts.load('800 20px "M PLUS Rounded 1c"'), document.fonts.load('500 12px "Figtree Variable"')]);
  const book = buildBook(src);
  await ready(book);
  await lighten(book);
  await ready(book);
  const was = document.title;
  document.title = title;
  addEventListener('afterprint', () => { document.title = was; }, { once: true });
  print();
}
