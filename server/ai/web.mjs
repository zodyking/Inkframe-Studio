// The studio's own eyes on the web: search, read a page, download a picture. Works with either AI connection,
// because the app does the looking up and the model only reads what comes back.
import https from 'node:https';
import { lookup } from 'node:dns';
import { BlockList, isIP } from 'node:net';
import { gunzipSync, brotliDecompressSync, inflateSync } from 'node:zlib';
import { pageText, pageTitle, pageImages, condense, unescape, about } from '../../shared/webpage.js';

const UA = 'Mozilla/5.0 (compatible; InkframeStudio)';
// Addresses on this computer or its network. A web page must never be able to steer the app at them.
const inside = new BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) inside.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) inside.addSubnet(a, n, 'ipv6');
export const isPrivate = (ip) => { const v4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1]; return v4 ? isPrivate(v4) : /^::ffff:/i.test(ip) || inside.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4'); };
const refuse = () => Object.assign(new Error('That address is not on the public web'), { status: 400 });
// Checked on the address actually connected to, so a name cannot change its mind after the check.
const guarded = (host, opt, cb) => lookup(host, { ...opt, all: true }, (err, list) => {
  if (err) return cb(err);
  if (!list.length || list.some((x) => isPrivate(x.address))) return cb(refuse());
  return opt.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
});

export function webUrl(v) {
  let u; try { u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); } catch { throw Object.assign(new Error('Not a web address'), { status: 400 }); }
  if (u.protocol === 'http:') u.protocol = 'https:';
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (u.port || u.username || (isIP(host) ? isPrivate(host) : !host.includes('.') || /\.(local|localhost|internal|lan|home|arpa)$/i.test(host))) throw refuse();
  return u;
}

const once = (u, { accept, max, signal }) => new Promise((ok, no) => {
  const req = https.get(u, { lookup: guarded, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25000)]) : AbortSignal.timeout(25000), headers: { 'user-agent': UA, accept, 'accept-language': 'en', 'accept-encoding': 'gzip, br, deflate' } }, (res) => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return ok({ to: res.headers.location }); }
    const parts = []; let n = 0;
    res.on('data', (c) => { n += c.length; if (n > max) { req.destroy(); no(new Error('That file is too large')); } else parts.push(c); });
    res.on('error', no);
    res.on('end', () => {
      try {
        const raw = Buffer.concat(parts), z = res.headers['content-encoding'], opt = { maxOutputLength: max * 4 };
        ok({ status: res.statusCode, type: String(res.headers['content-type'] || ''), buf: z === 'gzip' ? gunzipSync(raw, opt) : z === 'br' ? brotliDecompressSync(raw, opt) : z === 'deflate' ? inflateSync(raw, opt) : raw });
      } catch (e) { no(e); }
    });
  });
  req.on('error', no);
});
// Replaced in tests, which have no web to go to.
export const net = { once };

export async function get(url, { accept = 'text/html,application/json;q=0.9,*/*;q=0.5', max = 6e6, signal } = {}) {
  let u = webUrl(url);
  for (let i = 0; i < 6; i++) {
    const r = await net.once(u, { accept, max, signal });
    if (r.to) { u = webUrl(new URL(r.to, u).href); continue; }
    if (r.status >= 400) throw Object.assign(new Error(`${u.hostname} answered ${r.status}`), { site: r.status });
    return { ...r, url: u.href };
  }
  throw new Error('Too many redirects');
}
const json = async (url, signal) => JSON.parse((await get(url, { accept: 'application/json', signal })).buf.toString('utf8'));

// ---------- Wikis: Fandom, wiki.gg and Wikipedia all answer the same questions without a key ----------
export const isWiki = (host) => /^[a-z0-9-]+\.(fandom\.com|wiki\.gg|wikipedia\.org)$/i.test(host);
const apiOf = (host, q) => `https://${host}${/wikipedia\.org$/i.test(host) ? '/w' : ''}/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...q })}`;
const pageUrl = (host, title) => `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':')}`;

export async function wikiPage(host, title, signal) {
  const p = (await json(apiOf(host, { action: 'parse', page: title, prop: 'text|images', redirects: '1' }), signal)).parse;
  if (!p) return null;
  const html = p.text?.['*'] ?? p.text ?? '', url = pageUrl(host, p.title);
  return { host, title: p.title, url, text: pageText(html), images: pageImages(html, url), files: p.images || [] };
}
// The page about a name: its own title first, else the best search hit that is really about it.
export async function wikiFind(host, title, name, signal) {
  const own = await wikiPage(host, title, signal); if (own) return own;
  const r = await json(apiOf(host, { action: 'query', list: 'search', srsearch: title, srlimit: '5' }), signal);
  const hit = (r.query?.search || []).find((x) => about(x.title, name));
  return hit ? wikiPage(host, hit.title, signal) : null;
}
// Files with a link to a PNG or JPEG of them, drawn by the wiki itself when the original is a vector.
const filesOf = (r) => Object.values(r.query?.pages || {}).map((p) => { const i = p.imageinfo?.[0]; return i && { name: p.title.replace(/^[^:]+:/, ''), url: /svg/.test(i.mime) && i.thumburl ? i.thumburl : i.url, page: i.descriptionurl }; }).filter((x) => x?.url);
const INFO = { prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '1024' };
export const wikiFiles = async (host, query, signal) => filesOf(await json(apiOf(host, { action: 'query', generator: 'search', gsrsearch: query, gsrnamespace: '6', gsrlimit: '12', ...INFO }), signal));
export const wikiFileInfo = async (host, names, signal) => (names.length ? filesOf(await json(apiOf(host, { action: 'query', titles: names.slice(0, 40).map((n) => `File:${n}`).join('|'), ...INFO }), signal)) : []);

// ---------- Any page ----------
export async function read(url, { max = 9000, signal } = {}) {
  const u = webUrl(url), wiki = isWiki(u.hostname) && u.pathname.match(/^\/wiki\/(.+)$/);
  if (wiki) {
    const title = decodeURIComponent(wiki[1]).replace(/_/g, ' '), p = await wikiPage(u.hostname, title, signal).catch((e) => { if (signal?.aborted) throw e; return null; });
    if (p) return { ...p, text: condense(p.text, max) };
  }
  const r = await get(u.href, { signal });
  if (/^image\//.test(r.type)) return { title: '', url: r.url, text: '', images: [{ url: r.url, name: u.pathname.split('/').pop() }] };
  if (!/html|xml|json|text/.test(r.type)) throw new Error('That page is not something the app can read');
  const html = r.buf.toString('utf8');
  return { title: pageTitle(html), url: r.url, text: condense(/html|xml/.test(r.type) ? pageText(html) : html, max), images: pageImages(html, r.url) };
}

// ---------- Search ----------
const strip = (s) => unescape(String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
export function readDuck(html) {
  return [...html.matchAll(/<a\b[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a\b[^>]*class="result__a"|$)/g)].map(([, href, title, rest]) => {
    let url = unescape(href); try { url = new URL(url, 'https://duckduckgo.com').searchParams.get('uddg') || url; } catch {}
    return { title: strip(title), url, text: strip(rest.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/)?.[1]) };
  }).filter((x) => /^https?:\/\//.test(x.url) && !/duckduckgo\.com\/y\.js/.test(x.url));
}
export const readRss = (xml) => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => { const f = (k) => strip(x.match(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`))?.[1]); return { title: f('title'), url: f('link'), text: f('description') }; }).filter((x) => /^https?:/.test(x.url));

// Free engines first; the paid search is only for when they turn the app away.
export async function search(query, { signal, paid } = {}) {
  const q = encodeURIComponent(query), ways = [
    async () => readDuck((await get(`https://html.duckduckgo.com/html/?q=${q}`, { signal })).buf.toString('utf8')),
    async () => readRss((await get(`https://www.bing.com/search?format=rss&q=${q}`, { signal })).buf.toString('utf8')),
    ...(paid ? [() => paid(query, signal)] : []),
  ];
  let last;
  for (const way of ways) try { const list = await way(); if (list.length) return list.slice(0, 8); } catch (e) { if (signal?.aborted) throw e; last = e; }
  if (last) throw new Error(`Web search is not answering. ${last.message}`);
  return [];
}

// ---------- Pictures ----------
const kindOf = (b) => (b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : b.subarray(0, 3).toString() === 'GIF' ? 'image/gif' : '');
export async function picture(url, signal) {
  // Fandom draws a vector as a large PNG when asked for a width, and hands out WebP copies of the rest unless asked for the file itself.
  const u = webUrl(url);
  if (/\.wikia\.nocookie\.net$/.test(u.hostname)) {
    const vector = u.pathname.match(/^(.*\.svg)(\/|$)/i);
    if (vector) u.pathname = `${vector[1]}/revision/latest/scale-to-width-down/1024`;
    u.searchParams.set('format', vector ? 'png' : 'original');
  }
  const r = await get(u.href, { accept: 'image/png,image/jpeg;q=0.9,*/*;q=0.1', max: 2e7, signal }), mime = kindOf(r.buf);
  if (!mime) throw new Error('That link is not a PNG, JPEG, WebP or GIF picture');
  return { buf: r.buf, mime, url: r.url };
}
