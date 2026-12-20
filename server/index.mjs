import { createServer } from 'node:http';
import { existsSync, createReadStream, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { Series, Entities, Assets, Settings, Secrets, Chats, Usage, VAULT, EXPORTS, repairEntities, linkAllRelations } from './db.mjs';
import { PROVIDERS, TASKS, status, listModels, route, voices, speak, video, keyOf } from './ai/providers.mjs';
import * as chatgpt from './ai/chatgpt.mjs';
import { runAgent, undo, search } from './ai/agent.mjs';
import { generateFor, buildImageJob, draft, quick, attach, framePath } from './ai/media.mjs';
import { seed, upgradeSamples } from './seed.mjs';
import { planWorld } from './ai/world.mjs';
import { suggestNames, sayName } from './ai/names.mjs';
import * as director from './ai/director.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const WEB = join(ROOT, '..', 'web', 'dist');
const TOKEN = process.env.INKFRAME_TOKEN || randomBytes(24).toString('base64url');
const PORT = Number(process.env.PORT || 0) || (process.env.INKFRAME_DESKTOP ? 0 : 8797);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
const fail = (res, e) => send(res, e.status && e.status < 600 ? (e.status >= 500 ? 502 : e.status === 401 ? 424 : e.status) : e.code === 'no_provider' ? 412 : 500, { error: e.message, code: e.code });
async function body(req, raw) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 300 * 1024 * 1024) throw Object.assign(new Error('Too large'), { status: 413 }); chunks.push(c); }
  const b = Buffer.concat(chunks);
  return raw ? b : b.length ? JSON.parse(b.toString('utf8')) : {};
}
const authed = (req) => {
  const c = (req.headers.cookie || '').match(/ink=([\w-]+)/)?.[1] || req.headers['x-inkframe'] || '';
  return c.length === TOKEN.length && timingSafeEqual(Buffer.from(c), Buffer.from(TOKEN));
};
const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));

const routes = [];
const on = (m, p, h) => routes.push([m, new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), h]);

// --- Library
on('GET', '/api/series', () => Series.list());
on('POST', '/api/series', async ({ b }) => b.sample ? seed() : Series.create(b.name || 'Untitled series', b.data || {}));
on('GET', '/api/series/:id', ({ p }) => ({ series: Series.get(p.id), entities: Entities.all(p.id) }));
on('PUT', '/api/series/:id', ({ p, b }) => Series.update(p.id, b));
on('DELETE', '/api/series/:id', ({ p }) => (Series.remove(p.id), { ok: true }));

// --- Records
on('POST', '/api/series/:id/entities', ({ p, b }) => Entities.create(p.id, b.type, b.name, b.data));
on('PUT', '/api/entities/:id', ({ p, b, res }) => { const r = Entities.update(p.id, b, { expect: b.expect }); if (r.error === 'conflict') { send(res, 409, r); return; } return r; });
on('DELETE', '/api/entities/:id', ({ p }) => (Entities.remove(p.id), { ok: true }));
on('GET', '/api/entities/:id/history', ({ p }) => Entities.history(p.id));
on('POST', '/api/entities/:id/restore/:hid', ({ p }) => Entities.restore(p.id, +p.hid));
on('GET', '/api/series/:id/search', ({ p, q }) => search(p.id, q.get('q') || '', q.get('type') || undefined));

// --- Assets
on('POST', '/api/series/:id/assets', async ({ p, req }) => {
  const buf = await body(req, true);
  const mime = req.headers['content-type'] || 'application/octet-stream';
  if (!/^(image|audio|video)\//.test(mime)) throw Object.assign(new Error('Unsupported file type'), { status: 415 });
  return Assets.add(p.id, { kind: mime.split('/')[0], mime, buf, name: decodeURIComponent(req.headers['x-name'] || '') });
});
on('GET', '/api/series/:id/assets', ({ p, q }) => Assets.list(p.id, q.get('kind')));
on('GET', '/api/assets/:id', ({ p, req, res }) => {
  const a = Assets.get(p.id); if (!a) return send(res, 404, { error: 'missing' });
  const size = a.size, range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  if (range && size) {
    const s = Math.min(+range[1] || 0, size - 1), e = Math.min(range[2] ? +range[2] : size - 1, size - 1);
    if (e < s) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { 'content-type': a.mime, 'content-range': `bytes ${s}-${e}/${size}`, 'accept-ranges': 'bytes', 'content-length': e - s + 1 });
    return Assets.stream(a.id, s, e).pipe(res);
  }
  res.writeHead(200, { 'content-type': a.mime, 'content-length': size, 'cache-control': 'private, max-age=31536000, immutable', 'accept-ranges': 'bytes' });
  if (!size) return res.end();
  Assets.stream(a.id, 0, size - 1).pipe(res);
});

// --- Settings & providers
on('GET', '/api/settings', async () => ({ routing: Settings.get('routing', { mode: 'balanced' }), providers: await status(), tasks: TASKS, prefs: Settings.get('prefs', {}), chatgpt: await chatgpt.session(), usage: Usage.summary() }));
on('PUT', '/api/settings', ({ b }) => { if (b.routing) Settings.set('routing', b.routing); if (b.prefs) Settings.set('prefs', b.prefs); return { ok: true }; });
on('PUT', '/api/providers/:id', ({ p, b }) => {
  if (!PROVIDERS[p.id]) throw Object.assign(new Error('Unknown provider'), { status: 404 });
  if ('key' in b) Secrets.set('key:' + p.id, (b.key || '').trim());
  const all = Settings.get('providers', {}); const { key, ...rest } = b;
  all[p.id] = { ...(all[p.id] || {}), ...rest }; Settings.set('providers', all);
  return { ok: true };
});
on('GET', '/api/providers/:id/models', ({ p, q }) => listModels(p.id, q.get('refresh')));
on('POST', '/api/providers/:id/test', async ({ p }) => { const m = await listModels(p.id, true); return { ok: true, models: m.length }; });
on('GET', '/api/route/:task', ({ p }) => route(p.task));
on('POST', '/api/chatgpt/signin', () => chatgpt.signIn());
on('POST', '/api/chatgpt/signout', async () => (await chatgpt.signOut(), { ok: true }));
on('GET', '/api/voices/:provider', ({ p }) => voices(p.provider));

// --- AI
on('GET', '/api/series/:id/chat', ({ p }) => Chats.get(p.id));
on('DELETE', '/api/series/:id/chat', ({ p }) => (Chats.set(p.id, []), { ok: true }));
on('POST', '/api/series/:id/chat', async ({ p, b, req, res }) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  const ac = new AbortController(); req.on('close', () => ac.abort());
  const emit = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  const history = Chats.get(p.id);
  const msg = { role: 'user', content: b.text, images: b.images, at: Date.now() };
  try {
    const turn = [...history.slice(-16).map(({ role, content }) => ({ role, content })), { role: 'user', content: b.text, images: b.images }];
    const r = await runAgent({ seriesId: p.id, messages: turn, focus: b.focus, emit, signal: ac.signal });
    Chats.set(p.id, [...history, { role: 'user', content: b.text, at: msg.at }, { role: 'assistant', content: r.text, changes: r.changes, at: Date.now() }]);
  } catch (e) { emit({ type: 'error', error: e.message, code: e.code }); }
  res.end();
});
on('POST', '/api/series/:id/spot', ({ p, b }) => director.spot(p.id, b));
on('POST', '/api/series/:id/direct', async ({ p, b, req, res }) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  const ac = new AbortController(); req.on('close', () => ac.abort());
  const emit = (ev) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(ev)}\n\n`); };
  try { await director.run(p.id, { id: b.id, only: b.only, emit, signal: ac.signal }); }
  catch (e) { emit({ type: 'stop', error: e.message, code: e.code }); }
  res.end();
});
on('POST', '/api/series/:id/sound', async ({ p, b }) => {
  const { sound } = await import('./ai/providers.mjs');
  const r = await sound({ kind: b.kind, prompt: b.prompt, seconds: b.seconds });
  return Assets.add(p.id, { kind: 'audio', mime: r.mime, buf: r.buf, name: b.label || String(b.prompt).slice(0, 40), meta: { prompt: b.prompt, cue: b.kind, provider: r.provider, model: r.model } });
});
on('POST', '/api/undo', ({ b }) => (undo(b.changes || []), { ok: true }));
on('POST', '/api/series/:id/draft', ({ p, b }) => draft(p.id, b));
on('POST', '/api/series/:id/names', ({ p, b }) => suggestNames(p.id, b));
on('POST', '/api/series/:id/say', ({ p, b }) => sayName(p.id, b));
on('POST', '/api/series/:id/quick', async ({ b }) => ({ text: await quick(b.prompt) }));
on('POST', '/api/series/:id/image/preview', ({ p, b }) => buildImageJob(p.id, b));
on('POST', '/api/series/:id/image', ({ p, b }) => generateFor(p.id, b));
on('POST', '/api/series/:id/attach', ({ b }) => (attach(b, b.asset), { ok: true }));
on('POST', '/api/series/:id/map', async ({ p, b }) => {
  const { image } = await import('./ai/providers.mjs');
  const r = await image({ prompt: b.prompt, aspect: b.aspect || '16:9' });
  return Assets.add(p.id, { kind: 'image', mime: r.images[0].mime, buf: r.images[0].buf, name: 'Map', meta: { prompt: b.prompt, model: r.model } });
});
on('POST', '/api/series/:id/world/plan', ({ p, b }) => planWorld(p.id, b));
on('POST', '/api/series/:id/voice', async ({ p, b }) => {
  const ch = b.character && Entities.get(b.character);
  const r = await speak({ text: b.text, provider: b.provider || ch?.data?.voiceProvider || undefined, voiceId: b.voiceId || ch?.data?.voiceId, direction: b.direction });
  return Assets.add(p.id, { kind: 'audio', mime: r.mime, buf: r.buf, name: `${ch?.name || 'Line'}: ${b.text.slice(0, 40)}`, meta: { text: b.text, character: b.character, provider: r.provider, model: r.model } });
});
on('POST', '/api/series/:id/video', async ({ p, b }) => {
  const e = Entities.get(b.id); const f = framePath(e, b.frame);
  const still = f?.image && Assets.get(f.image);
  const job = buildImageJob(p.id, b);
  const r = await video({ prompt: b.prompt || job.prompt, duration: f?.duration || 5, image: still ? { mime: still.mime, b64: Assets.b64(still.id) } : null });
  const a = Assets.add(p.id, { kind: 'video', mime: r.mime, buf: r.buf, name: `${e.name} ${b.frame}`, meta: { model: r.model } });
  const d = structuredClone(e.data); framePath({ ...e, data: d }, b.frame).video = a.id; Entities.update(e.id, { data: d }, { source: 'ai' });
  return a;
});

// --- Renders: finished videos, captions and stills land in Documents/InkFrame Studio/Exports/<series>
const clean = (s) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled';
on('POST', '/api/series/:id/renders', async ({ p, q, req }) => {
  const s = Series.get(p.id); if (!s) throw Object.assign(new Error('not found'), { status: 404 });
  const dir = join(EXPORTS, clean(s.name)); mkdirSync(dir, { recursive: true });
  const name = clean(q.get('name')), ext = extname(name), stem = name.slice(0, name.length - ext.length);
  let path = join(dir, name);
  for (let i = 2; existsSync(path); i++) path = join(dir, `${stem} (${i})${ext}`);
  writeFileSync(path, await body(req, true));
  return { path, dir };
});
on('POST', '/api/reveal', ({ b }) => {
  const path = resolve(String(b.path || EXPORTS));
  if (path !== EXPORTS && !path.startsWith(EXPORTS + sep)) throw Object.assign(new Error('Not an export'), { status: 400 });
  const file = existsSync(path) && statSync(path).isFile();
  const c = process.platform === 'win32' ? ['explorer.exe', file ? [`/select,${path}`] : [path]] : process.platform === 'darwin' ? ['open', file ? ['-R', path] : [path]] : ['xdg-open', [file ? dirname(path) : path]];
  try { spawn(c[0], c[1], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); } catch {}
  return { ok: true };
});

// --- Backup
on('GET', '/api/series/:id/export', ({ p, res }) => {
  const s = Series.get(p.id), ents = Entities.all(p.id);
  const assets = Assets.list(p.id).map((a) => ({ ...a, b64: Assets.b64(a.id) }));
  res.writeHead(200, { 'content-type': 'application/json', 'content-disposition': `attachment; filename="${s.name.replace(/[^\w -]/g, '')}.inkframe"` });
  res.end(JSON.stringify({ format: 'inkframe', version: 1, series: s, entities: ents, assets }));
});
on('POST', '/api/import', async ({ req }) => {
  const b = await body(req);
  if (b.format !== 'inkframe') throw Object.assign(new Error('Not an Inkframe Studio backup'), { status: 400 });
  const s = Series.create(b.series.name + (Series.list().some((x) => x.name === b.series.name) ? ' (imported)' : ''), b.series.data);
  const amap = {}, emap = {};
  for (const a of b.assets || []) amap[a.id] = Assets.add(s.id, { kind: a.kind, mime: a.mime, buf: Buffer.from(a.b64, 'base64'), name: a.name, meta: a.meta }).id;
  for (const e of b.entities) emap[e.id] = Entities.create(s.id, e.type, e.name, {}).id;
  const remap = (v) => (typeof v === 'string' ? emap[v] || amap[v] || v : Array.isArray(v) ? v.map(remap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remap(x)])) : v);
  for (const e of b.entities) Entities.update(emap[e.id], { data: remap(e.data) }, { source: 'import' });
  return s;
});

const server = createServer(async (req, res) => {
  const host = (req.headers.host || '').split(':')[0];
  if (!['127.0.0.1', 'localhost'].includes(host)) return send(res, 421, { error: 'bad host' });
  const url = new URL(req.url, 'http://x');
  if (url.searchParams.get('t') === TOKEN) {
    res.writeHead(302, { 'set-cookie': `ink=${TOKEN}; HttpOnly; SameSite=Strict; Path=/`, location: '/' }); return res.end();
  }
  if (url.pathname.startsWith('/api/')) {
    if (!authed(req)) return send(res, 401, { error: 'Open Inkframe Studio from its launcher.' });
    for (const [m, re, h] of routes) {
      const match = req.method === m && url.pathname.match(re);
      if (!match) continue;
      try {
        const b = ['POST', 'PUT'].includes(m) && !/assets$|import$|renders$/.test(url.pathname) ? await body(req) : {};
        const out = await h({ p: match.groups || {}, q: url.searchParams, b, req, res });
        if (!res.headersSent && out !== undefined) send(res, 200, out ?? null);
      } catch (e) { if (!res.headersSent) fail(res, e); else res.end(); }
      return;
    }
    return send(res, 404, { error: 'not found' });
  }
  if (!authed(req)) return send(res, 401, '<!doctype html><meta charset=utf-8><title>Inkframe Studio</title><body style="font:15px system-ui;background:#0e0f13;color:#ccc;display:grid;place-items:center;height:100vh">Open Inkframe Studio from its launcher.', 'text/html');
  let f = join(WEB, url.pathname === '/' ? 'index.html' : url.pathname.replace(/\.\./g, ''));
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(WEB, 'index.html');
  if (!existsSync(f)) return send(res, 503, 'UI not built. Run: npm run build', 'text/plain');
  res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': f.endsWith('index.html') ? 'no-store' : 'public, max-age=31536000, immutable' });
  createReadStream(f).pipe(res);
});

try { upgradeSamples(); } catch (e) { console.error('Sample upgrade failed:', e.message); }
try { const n = repairEntities(); if (n) console.log(`Repaired ${n} record(s)`); } catch (e) { console.error('Record repair failed:', e.message); }
try { linkAllRelations(); } catch (e) { console.error('Relationship linking failed:', e.message); }

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}/?t=${TOKEN}`;
  console.log(`INKFRAME_URL ${url}`);
  console.log(`Data: ${VAULT}`);
  if (!process.env.INKFRAME_DESKTOP && !process.env.INKFRAME_NO_OPEN) {
    const c = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    try { spawn(c[0], c[1], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); } catch {}
  }
});
// Desktop shell closes our stdin to ask us to exit.
if (process.env.INKFRAME_DESKTOP) { process.stdin.on('end', () => process.exit(0)); process.stdin.resume(); }
