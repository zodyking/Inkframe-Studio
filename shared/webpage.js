// Turns a web page into plain text and a list of its pictures, and picks the ones that look like an emblem.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', middot: '·' };
const code = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };
export const unescape = (s) => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (/^#x/i.test(e) ? code(parseInt(e.slice(2), 16)) : e[0] === '#' ? code(+e.slice(1)) : ENT[e.toLowerCase()] ?? m));
const attr = (tag, k) => unescape(tag.match(new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(1).find((x) => x != null) || '');
const drop = (html, tags) => tags.reduce((s, t) => s.replace(new RegExp(`<${t}\\b[^>]*>[\\s\\S]*?</${t}\\s*>`, 'gi'), ' '), html);

export function pageText(html) {
  let s = drop(String(html || '').replace(/<!--[\s\S]*?-->/g, ''), ['script', 'style', 'noscript', 'svg', 'template', 'nav', 'footer', 'form', 'iframe', 'head']);
  s = s.replace(/<sup\b[^>]*class="[^"]*reference[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, '').replace(/<span class="mw-editsection"[\s\S]*?<\/span>\s*<\/span>|<span class="mw-editsection">[\s\S]*?<\/span>/gi, '');
  s = s.replace(/<h3\b[^>]*pi-data-label[^>]*>([\s\S]*?)<\/h3>/gi, '\n$1: ').replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (m, n, t) => `\n${n <= 2 ? '##' : '###'} ${t.replace(/<[^>]+>/g, '').trim()}\n`);
  s = s.replace(/<\/th>/gi, ': ').replace(/<\/td>/gi, ' ').replace(/<li\b[^>]*>/gi, '\n- ').replace(/<br\s*\/?>/gi, '; ').replace(/<\/?(p|div|section|article|tr|table|ul|ol|dl|dd|dt|figure|figcaption|blockquote|aside|main)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '');
  return unescape(s).replace(/\[(edit|\d+)\]/g, '').replace(/[^\S\n]+/g, ' ').split('\n').map((l) => l.trim()).filter((l) => l && !/^[-;:|·\s]+$/.test(l)).join('\n');
}
export const pageTitle = (html) => unescape(String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim();

export function pageImages(html, base) {
  const out = new Map();
  for (const [tag] of String(html || '').matchAll(/<img\b[^>]*>/gi)) {
    const src = attr(tag, 'data-src') || attr(tag, 'src');
    if (!src || src.startsWith('data:')) continue;
    let url; try { url = new URL(src, base).href; } catch { continue; }
    if (!out.has(url)) out.set(url, { url, name: attr(tag, 'data-image-name') || attr(tag, 'alt') || decodeURIComponentSafe(url.split('?')[0].split('/').filter((x) => /\.\w{3,4}$/.test(x)).pop() || '') });
  }
  return [...out.values()];
}
const decodeURIComponentSafe = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

// A long page cut to size: the opening in full, then the start of every section, so late facts are not lost.
const SKIP = /^#+ (references|external links|navigation|see also|gallery|sources|notes|contents)\b/i;
export function condense(text, max = 9000) {
  const parts = String(text || '').split(/\n(?=#{2,3} )/).filter((p) => !SKIP.test(p));
  if (parts.join('\n').length <= max) return parts.join('\n');
  const cut = (s, n) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`);
  const lead = cut(parts[0] || '', Math.round(max * 0.4)), rest = parts.slice(1);
  let left = max - lead.length; const out = [lead];
  rest.forEach((p, i) => { const s = cut(p, Math.max(60, Math.floor(left / (rest.length - i)))); if (left > 60) { out.push(s); left -= s.length; } });
  return out.join('\n').slice(0, max);
}

const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const GENERIC = new Set('the of and clan family house guild order army crew cult company school nation tribe group village'.split(' '));
export const subject = (name) => { const w = plain(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean), own = w.filter((x) => x.length > 1 && !GENERIC.has(x)); return own.length ? own : w; };
export const about = (text, name) => { const t = plain(text).replace(/[^\p{L}\p{N}]+/gu, ''); return subject(name).every((w) => t.includes(w)); };
const MARK = /symbol|crest|emblem|insignia|logo|sigil|coat.?of.?arms|\bmon\b|kamon|seal|flag/;

// Pictures most likely to be the official emblem first. sure: named after the record and as an emblem.
export function emblemPicks(images, name) {
  return images.map((x) => {
    const file = plain(x.name || x.url).replace(/_/g, ' '), mark = MARK.test(file), own = about(file, name);
    const busy = /screenshot|episode|chapter|cover|poster|members|anime\d|\bvs\b/.test(file) ? 3 : 0;
    return { ...x, sure: mark && own && !busy, score: (mark ? 5 : 0) + (own ? 3 : 0) + (/svg/.test(file) ? 1 : 0) - busy - Math.max(0, file.length - 30) / 40 };
  }).filter((x) => x.score > 0).sort((a, b) => b.sure - a.sure || b.score - a.score);
}
