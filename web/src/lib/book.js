// Lays a wiki page out as finished A4 pages before it is printed. The browser gets pages with no margins of their own,
// so it has nowhere to put its date and title, and nothing is ever cut by a page edge.
//
// Source (hidden, made by PrintSheet): .psheet > .pb-cover? + .pb-sec*, and in each .pb-sec a .pb-h and a .pb-c of .pb-u blocks.
// A block stays whole. data-split: text that may run on to the next page. data-keep: stays with the block after it.
// data-each: every child is a block of its own. data-grow: holds pictures sized by --k, which fill a page or save one.

const SIZES = [1, .92, .84, .76, .68];
const over = (box) => box.scrollHeight > box.clientHeight + 1;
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

// Page one: who it is on the left, stats and facts in one list on the right. The list always has the same two columns and
// the same type. The round chart gives way to bars when the list is long; what still finds no room opens page two.
function fitCover(page) {
  const mm = page.offsetHeight / 297, stage = page.querySelector('.pb-stage'), list = page.querySelector('.pb-list'), top = stage.querySelector('.pb-top');
  const name = top.querySelector('h1'), sum = top.querySelector('.pb-sum'), chart = list.querySelector('.pb-chart'), bars = list.querySelector('.pb-bars'), art = stage.querySelector('.pb-art');
  for (let s = 34; s > 14 && (name.scrollWidth > name.clientWidth + 1 || name.offsetHeight > 50 * mm); s -= 1) name.style.fontSize = `${s - 1}pt`;
  // A long summary reads better in the list and leaves the picture its height.
  if (sum && top.offsetHeight > 110 * mm) list.prepend(sum);
  art.style.height = `${stage.offsetHeight - top.offsetTop - top.offsetHeight - 16 * mm}px`;
  if (chart) { bars.hidden = true; if (over(list)) { bars.hidden = false; chart.remove(); } }
  const spill = [], groups = [...list.querySelectorAll('.pb-group')];
  while (over(list) && groups.length > 1) { const g = groups.pop(); g.remove(); spill.unshift(g); }
  // A single list longer than the page is cut between lines.
  const rest = [];
  for (let u; over(list) && (u = [...groups[0].querySelectorAll('.pb-u')].pop());) { rest.unshift(u); u.remove(); }
  // A short list opens up to use the page.
  if (!spill.length && !rest.length) for (let air = 2.4; air > 1.1; air -= .1) { list.style.setProperty('--air', `${air}mm`); if (!over(list)) break; if (air < 1.25) list.style.removeProperty('--air'); }
  const sec = (title, units) => el('pb-sec', Object.assign(document.createElement('h2'), { className: 'pb-h', textContent: title }), el('pb-c', ...units));
  return [...(rest.length ? [sec(groups[0].querySelector('h2').textContent, rest)] : []), ...spill.map((g) => sec(g.querySelector('h2').textContent, g.querySelectorAll('.pb-u')))];
}

function layOut(src, book, k) {
  book.replaceChildren();
  book.style.setProperty('--k', k);
  let body;
  const newPage = () => { body = el('pb-body'); book.append(el('pb-page', body)); };
  const secs = [...src.children].filter((x) => x.classList.contains('pb-sec')).map((x) => x.cloneNode(true));

  const cover = src.querySelector('.pb-cover');
  if (cover) {
    const page = el('pb-page pb-first', cover.cloneNode(true));
    book.append(page);
    secs.unshift(...fitCover(page));
  }

  for (const sec of secs) {
    const units = [...sec.querySelectorAll('.pb-u')].flatMap((u) => ('each' in u.dataset ? [...u.children].map((x) => { x.classList.add('pb-u'); return x; }) : [u]));
    if (!units.length) continue;
    sec.querySelector('.pb-c').replaceChildren();
    let shell, box;
    const open = () => { shell = sec.cloneNode(true); box = shell.querySelector('.pb-c'); body.append(shell); };
    if (!body) newPage();
    open();
    const queue = [...units];
    while (queue.length) {
      const u = queue.shift();
      box.append(u);
      if (!over(body)) continue;
      const fresh = body.children.length === 1 && box.children.length === 1;
      if ('split' in u.dataset || fresh) {
        const room = body.getBoundingClientRect().bottom - u.getBoundingClientRect().top;
        u.remove();
        const parts = (room > 60 || fresh) && split(u, (x) => { box.append(x); const ok = !over(body); x.remove(); return ok; });
        if (parts) { box.append(parts[0]); queue.unshift(parts[1]); newPage(); open(); continue; }
        if (fresh) { box.append(u); if (queue.length) { newPage(); open(); } continue; }
      } else u.remove();
      queue.unshift(u);
      while (box.lastElementChild && 'keep' in box.lastElementChild.dataset) { queue.unshift(box.lastElementChild); box.lastElementChild.remove(); }
      if (!box.children.length) shell.remove();
      newPage(); open();
    }
  }
  return book.children.length;
}

// Pictures take up the room a page has left, then the sections spread over what little remains.
function settle(book, k) {
  const pages = [...book.children];
  pages.forEach((page, i) => {
    const body = page.querySelector('.pb-body'), last = i === pages.length - 1;
    if (body) {
      if (body.querySelector('[data-grow]')) {
        let lo = k, hi = last ? 1.25 : 1.7;
        for (let n = 0; n < 7; n++) { const mid = (lo + hi) / 2; page.style.setProperty('--k', mid); if (over(body)) hi = mid; else lo = mid; }
        page.style.setProperty('--k', lo);
      }
      const left = body.getBoundingClientRect().bottom - body.lastElementChild.getBoundingClientRect().bottom;
      if (left < body.clientHeight * (last ? .12 : .3)) body.classList.add('spread');
    }
    const foot = el('pb-foot', Object.assign(document.createElement('b'), { textContent: book.dataset.name }), Object.assign(document.createElement('span'), { textContent: book.dataset.series }), Object.assign(document.createElement('i'), { textContent: `${i + 1} / ${pages.length}` }));
    if (pages.length > 1) page.append(foot);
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
  return book;
}

export function closeBook() { openBook()?.remove(); document.getElementById('pb-paper')?.remove(); }

const ready = (root) => Promise.all([...root.querySelectorAll('img')].map((x) => x.decode().catch(() => {})));

export async function printBook(src, title) {
  await Promise.all([ready(src), document.fonts.load('800 20px "M PLUS Rounded 1c"'), document.fonts.load('500 12px "Figtree Variable"')]);
  await ready(buildBook(src));
  const was = document.title;
  document.title = title;
  addEventListener('afterprint', () => { document.title = was; }, { once: true });
  print();
}
