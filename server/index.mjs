import { createServer } from 'node:http';
import * as comfy from './ai/comfy.mjs';
import { stop as filmLinks } from './ai/host.mjs';
import { existsSync, createReadStream, statSync, mkdirSync, writeFileSync, openSync, writeSync, closeSync, renameSync, rmSync } from 'node:fs';
import { join, extname, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import * as guard from './guard.mjs';
import * as update from './update.mjs';
import * as backup from './backup.mjs';
import { troubles } from './vault.mjs';
import { auditSeries, due } from './ai/audit.mjs';
import { settle, startFrom } from './ai/ripple.mjs';
import { Series, Entities, Assets, Audits, Wipe, Settings, Secrets, Chats, Usage, VAULT, EXPORTS, repairEntities, linkAllRelations, wordRelations } from './db.mjs';
import { writeProfile } from './ai/profile.mjs';
import { fillFaces, writeCast } from './ai/cast.mjs';
import { finishDressed } from './ai/dress.mjs';
import { drawEmblem } from './ai/emblems.mjs';
import { drawCover, drawTitle } from './ai/titleart.mjs';
import { research } from './ai/research.mjs';
import { drawSheet } from './ai/sheets.mjs';
import { PROVIDERS, TASKS, status, listModels, route, keyOf, cleanRouting } from './ai/providers.mjs';
import * as chatgpt from './ai/chatgpt.mjs';
import * as openrouter from './ai/openrouter.mjs';
import { runAgent, undo, search } from './ai/agent.mjs';
import { generateFor, drawPlate, drawSample, styleScene, buildImageJob, draft, quick, attach } from './ai/media.mjs';
import { writeStory, planUnits, writeSummary, writeText } from './ai/story.mjs';
import { textSpec } from '../shared/expand.js';
import { TYPES, fieldOf } from '../shared/schema.js';
import { seed, renewSample } from './seed.mjs';
import { planWorld } from './ai/world.mjs';
import { editSheet, getCreator, makeCharacter, meet, restart } from './ai/creator.mjs';
import { choose, editPlan, getSetup, interview, makePlan, quote } from './ai/setup.mjs';
import { build, decide } from './ai/build.mjs';
import { readMap, readPrompt, parseRead, writePlaces, drawPlaces } from './ai/atlas.mjs';
import { suggestNames, sayName } from './ai/names.mjs';
import { suggestStats, rateCast } from './ai/stats.mjs';
import * as director from './ai/director.mjs';
import { makeEpisode } from './ai/episode.mjs';
import { block, blockAll } from './ai/blocking.mjs';
import { savePack } from './ai/pack.mjs';
import * as voicebox from './ai/voicebox.mjs';
import { aloud } from './ai/aloud.mjs';
import { narrator, uses } from './ai/voiceuse.mjs';
import { cleanUses } from '../shared/voiceuse.js';
import { cleanRequest, cleanVoice, request, voicesOf } from '../shared/voices.js';
import { MODELS, SAMPLES } from '../shared/narrator.js';
import { writeVoices } from './ai/voices.mjs';
import { estimateFor, spend, sheetRate } from './ai/costs.mjs';
import { Jobs } from './jobs.mjs';
import { bill } from './meter.mjs';
import { moveOut } from './browser.mjs';
import { spending, wallet } from './ai/spending.mjs';
import { cutout } from '../shared/workflow.js';
import { samplePrompt } from '../shared/style.js';
import { LINKS } from '../shared/links.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const WEB = join(ROOT, '..', 'web', 'dist');
const TOKEN = process.env.INKFRAME_TOKEN || randomBytes(24).toString('base64url');
const PORT = Number(process.env.PORT || 0) || (process.env.INKFRAME_DESKTOP ? 0 : 8797);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.json': 'application/json' };

const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
const fail = (res, e) => send(res, e.status && e.status < 600 ? (e.status >= 500 ? 502 : e.status === 401 ? 424 : e.status) : e.code === 'no_provider' ? 412 : 500, { error: e.message, code: e.code, why: e.why, guard: e.guard });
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

const nameOf = (x) => String(x?.name || 'this').replace(/\s+/g, ' ').slice(0, 80);
const wayOf = (req) => req.headers['x-guard-way'];
// A series made here a moment ago has nothing to ask about.
const mine = (s) => { guard.unlock(s.id); return s; };

Wipe.onSound = voicebox.forget;
voicebox.tidy();

const routes = [];
const on = (m, p, h) => routes.push([m, new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), h]);

// --- Library
// Each series comes with full-body cutouts of its cast for the cover, and how much has been made.
on('GET', '/api/series', () => Series.list().map((s) => ({ ...s, cast: Entities.byType(s.id, 'character').map(cutout).filter(Boolean).slice(0, 5) })));
on('POST', '/api/series', async ({ b }) => mine(b.sample ? await seed() : Series.create(b.name || 'Untitled series', b.data || {})));
on('POST', '/api/series/:id/open', async ({ p, req }) => { if (guard.locked(p.id)) { await guard.check('open', `Open ${nameOf(Series.get(p.id))}`, wayOf(req)); guard.unlock(p.id); } return { ok: true }; });
on('GET', '/api/series/:id', ({ p }) => ({ series: Series.get(p.id), entities: Entities.all(p.id) }));
// keys: only these fields changed here. The rest stays as the server has it, since tasks write to the series too.
on('PUT', '/api/series/:id', ({ p, b }) => {
  const cur = Array.isArray(b.keys) && Series.get(p.id); if (!cur) return Series.update(p.id, b);
  const data = { ...cur.data }; for (const k of b.keys) if (b.data?.[k] === undefined) delete data[k]; else data[k] = b.data[k];
  return Series.update(p.id, { name: b.name, data });
});
on('DELETE', '/api/series/:id', async ({ p, req }) => { await guard.check('remove', `Delete ${nameOf(Series.get(p.id))}`, wayOf(req)); Wipe.series(p.id); return { ok: true }; });

// --- Records
on('POST', '/api/series/:id/entities', ({ p, b }) => Entities.create(p.id, b.type, b.name, b.data));
on('GET', '/api/entities/:id', ({ p, res }) => Entities.get(p.id) || (send(res, 404, { error: 'missing' }), undefined));
on('PUT', '/api/entities/:id', ({ p, b, res }) => { const r = Entities.update(p.id, b, { expect: b.expect }); if (r.error === 'conflict') { send(res, 409, r); return; } return r; });
on('POST', '/api/entities/:id/rename', ({ p, b, res }) => { const r = Entities.update(p.id, { name: String(b.name || '') }); if (r.error) { send(res, 404, { error: 'missing' }); return; } return r; });
on('DELETE', '/api/entities/:id', async ({ p, req }) => { await guard.check('remove', `Delete ${nameOf(Entities.get(p.id))}`, wayOf(req)); return { ok: true, files: Wipe.record(p.id) }; });
// Undoing something just made. Nothing is wiped, so Windows is not asked.
on('POST', '/api/entities/:id/unmake', ({ p }) => (Entities.remove(p.id), { ok: true }));
on('GET', '/api/entities/:id/history', ({ p }) => Entities.history(p.id));
on('POST', '/api/entities/:id/restore/:hid', async ({ p, req }) => { await guard.check('restore', `Restore ${nameOf(Entities.get(p.id))}`, wayOf(req)); return Entities.restore(p.id, +p.hid); });
on('GET', '/api/series/:id/search', ({ p, q }) => search(p.id, q.get('q') || '', q.get('type') || undefined));

// --- Assets
on('POST', '/api/series/:id/assets', async ({ p, req }) => {
  const buf = await body(req, true);
  const mime = req.headers['content-type'] || 'application/octet-stream';
  if (!/^(image|audio|video)\//.test(mime)) throw Object.assign(new Error('Unsupported file type'), { status: 415 });
  return Assets.add(p.id, { kind: mime.split('/')[0], mime, buf, name: decodeURIComponent(req.headers['x-name'] || '') });
});
// Deleting files takes two steps when a page is still editing the record: Windows says yes, the page lets go of them, then they are wiped.
const several = (ids, name) => (name ? `Delete ${nameOf({ name })}` : `Delete ${ids.length} file${ids.length === 1 ? '' : 's'}`);
const listed = (b) => (Array.isArray(b.ids) ? b.ids.filter((x) => typeof x === 'string') : []);
on('POST', '/api/series/:id/assets/pass', async ({ b, req }) => { const ids = listed(b); await guard.check('remove', several(ids, b.name), wayOf(req)); return { pass: guard.pass(ids) }; });
on('POST', '/api/series/:id/assets/wipe', ({ p, b }) => { const ids = guard.spendPass(b.pass), own = new Set(Assets.list(p.id).map((a) => a.id)); return { gone: Wipe.unused(ids.filter((x) => own.has(x))) }; });
on('POST', '/api/series/:id/assets/remove', async ({ p, b, req }) => { const ids = listed(b); await guard.check('remove', several(ids), wayOf(req)); return { gone: Wipe.everywhere(p.id, ids) }; });
on('GET', '/api/series/:id/leftovers', ({ p }) => Wipe.leftovers(p.id));
on('POST', '/api/series/:id/leftovers', async ({ p, b, req }) => { const ids = listed(b); await guard.check('remove', several(ids), wayOf(req)); return { gone: Wipe.clean(p.id, ids, !!b.records) }; });
on('GET', '/api/series/:id/assets', ({ p, q }) => Assets.list(p.id, q.get('kind')));
on('GET', '/api/assets/:id', ({ p, req, res }) => {
  const a = Assets.get(p.id); if (!a) return send(res, 404, { error: 'missing' });
  const size = a.size, range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  if (range && size) {
    const s = Math.min(+range[1] || 0, size - 1), e = Math.min(range[2] ? +range[2] : size - 1, size - 1);
    if (e < s) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { 'content-type': a.mime, 'cache-control': 'no-store', 'content-range': `bytes ${s}-${e}/${size}`, 'accept-ranges': 'bytes', 'content-length': e - s + 1 });
    return Assets.stream(a.id, s, e).pipe(res);
  }
  res.writeHead(200, { 'content-type': a.mime, 'content-length': size, 'cache-control': 'no-store', 'accept-ranges': 'bytes' });
  if (!size) return res.end();
  Assets.stream(a.id, 0, size - 1).pipe(res);
});

// --- Settings & providers
on('GET', '/api/settings', async () => ({ routing: cleanRouting(Settings.get('routing', { mode: 'balanced' })), providers: await status(), tasks: TASKS, voices: uses(), prefs: Settings.get('prefs', {}), chatgpt: await chatgpt.session(), guard: guard.settings() }));
on('GET', '/api/wallet', ({ q }) => wallet(q.get('fresh')));
on('GET', '/api/spending', ({ q }) => { const sid = q.get('sid') || ''; if (sid && guard.locked(sid)) throw Object.assign(new Error('This series is locked.'), { status: 423 }); return spending({ range: q.get('range') || 'month', sid, from: +q.get('from') || 0, to: +q.get('to') || 0, kind: q.get('kind') || '', limit: Math.min(2000, +q.get('limit') || 40) }); });
on('PUT', '/api/settings', ({ b }) => { if (b.routing) Settings.set('routing', cleanRouting(b.routing)); if (b.prefs) Settings.set('prefs', b.prefs); if (b.voices) Settings.set('voiceUses', cleanUses(b.voices)); return { ok: true }; });
on('GET', '/api/guard', () => guard.settings());
on('PUT', '/api/guard', ({ b, req }) => guard.change(b, wayOf(req)));
on('POST', '/api/guard/edit', async ({ b, req }) => { await guard.check('edit', `Edit ${b.name || 'page'}`, wayOf(req)); return { ok: true }; });
on('POST', '/api/guard/change', async ({ req }) => { await guard.check('change', 'Change your PIN', wayOf(req)); return { pass: guard.pass(['pin']) }; });
on('PUT', '/api/guard/pin', ({ b }) => guard.setPin(b.pin, b.pass));
on('POST', '/api/guard/later', () => { guard.notNow(); return { ok: true }; });
on('POST', '/api/guard/forgot', async ({ req }) => { await guard.forgot(wayOf(req)); return { ok: true }; });
on('GET', '/api/update', () => update.status());
on('POST', '/api/update/check', async () => { await update.check(); return update.status(); });
on('GET', '/api/update/news', () => update.whatsNew());
on('POST', '/api/update/look', () => update.look());
on('POST', '/api/update/install', () => update.install());
on('POST', '/api/update/restart', ({ b }) => update.restart(b.force === true));
on('POST', '/api/update/seen', () => (update.seen(), { ok: true }));
const justAdded = new Map(); // a key that turns out not to work can be taken back right away
on('PUT', '/api/providers/:id', async ({ p, b, req }) => {
  if (!PROVIDERS[p.id]) throw Object.assign(new Error('Unknown provider'), { status: 404 });
  if ('key' in b) {
    if (!Secrets.get('key:' + p.id)) justAdded.set(p.id, Date.now());
    else if (Date.now() - (justAdded.get(p.id) || 0) > 60e3) await guard.check('keys', `Change ${PROVIDERS[p.id].name}`, wayOf(req));
    Secrets.set('key:' + p.id, (b.key || '').trim());
  }
  const all = Settings.get('providers', {}); const { key, ...rest } = b;
  all[p.id] = { ...(all[p.id] || {}), ...rest }; Settings.set('providers', all);
  return { ok: true };
});
on('GET', '/api/providers/:id/models', ({ p, q }) => listModels(p.id, q.get('refresh'), TASKS[q.get('task')]?.cap || q.get('cap') || 'text'));
on('POST', '/api/providers/:id/test', async ({ p }) => { if (p.id === 'openrouter') await openrouter.check(); const caps = PROVIDERS[p.id]?.caps || ['text']; const all = await Promise.all(caps.map((c, i) => listModels(p.id, true, c).catch((e) => (i ? [] : Promise.reject(e))))); return { ok: true, models: all.reduce((a, l) => a + l.length, 0) }; });
on('GET', '/api/comfy', () => comfy.view());
on('PUT', '/api/comfy', ({ b }) => comfy.connect(String(b.url || '').trim()));
on('POST', '/api/comfy/flows', ({ b }) => comfy.add(b.name, b.graph));
on('DELETE', '/api/comfy/flows/:id', ({ p }) => comfy.remove(p.id));
on('GET', '/api/sheet-price', () => sheetRate());
on('GET', '/api/place-price', () => sheetRate('imageWorld'));
on('GET', '/api/style-price', () => sheetRate('imageStyle'));
on('GET', '/api/title-price', () => sheetRate('imageItem'));
on('GET', '/api/cover-price', () => sheetRate('imageCover'));
on('GET', '/api/style-scene', ({ res }) => { const p = styleScene(); res.writeHead(200, { 'content-type': p.mime, 'content-length': p.buf.length, 'cache-control': 'private, max-age=86400' }); res.end(p.buf); });
on('GET', '/api/series/:id/style-prompt', ({ p, q }) => ({ prompt: samplePrompt(Series.get(p.id), q.get('slot') || 'anime') }));
on('GET', '/api/route/:task', ({ p }) => route(p.task));
on('POST', '/api/chatgpt/signin', ({ b }) => chatgpt.signIn(b.inside));
on('POST', '/api/chatgpt/cancel', async () => (await chatgpt.cancel(), { ok: true }));
on('POST', '/api/openrouter/signin', async ({ b }) => { Secrets.set('key:openrouter', await openrouter.signIn({ inside: !!b.inside })); return { ok: true }; });
on('POST', '/api/openrouter/credits', ({ b }) => openrouter.credits(!!b.inside));
on('POST', '/api/browser/out', () => moveOut());
on('POST', '/api/openrouter/cancel', () => (openrouter.cancel(), { ok: true }));
on('POST', '/api/chatgpt/signout', async ({ req }) => (await guard.check('keys', 'Sign out of ChatGPT', wayOf(req)), await chatgpt.signOut(), { ok: true }));
on('GET', '/api/voicebox', () => voicebox.status());
on('DELETE', '/api/voicebox', () => voicebox.remove());
on('GET', '/api/voicebox/engines', () => voicebox.engines());
on('DELETE', '/api/voicebox/engines/:id', ({ p }) => voicebox.removeModel(p.id));
on('DELETE', '/api/voicebox/card', () => voicebox.dropCard());
const wav = (res, buf, mime = 'audio/wav') => { res.writeHead(200, { 'content-type': mime, 'content-length': buf.length, 'cache-control': 'no-store' }); res.end(buf); };
on('POST', '/api/voicebox/export', async ({ b, res }) => { wav(res, await voicebox.exportVoice(request(cleanVoice(b))), 'application/zip'); });
on('POST', '/api/series/:id/voicebox/import', async ({ p, req }) => voicebox.importVoice(p.id, await body(req, true)));
// The narrator reading the page. Turning the page off stops the voice being made.
on('POST', '/api/series/:id/aloud', async ({ p, b, res }) => {
  const ac = new AbortController(); res.on('close', () => ac.abort());
  const buf = await aloud(p.id, b, ac.signal).catch((e) => { if (!ac.signal.aborted) throw e; }); if (buf && !ac.signal.aborted) wav(res, buf);
});
// Tries that were thrown away. A take that became a voice's recording stays.
on('DELETE', '/api/series/:id/takes/:asset', ({ p }) => {
  const a = Assets.get(p.asset), s = Series.get(p.id);
  if (a?.meta?.take && a.series_id === p.id && !voicesOf(s).some((v) => v.samples.some((x) => x.asset === a.id))) Wipe.unused([a.id]);
  return { ok: true };
});

// --- Checks
// have: the version of the starting point the page already holds, which is only sent when it is another one.
const checks = (sid, have) => { startFrom(sid); const { seen, ...a } = Audits.get(sid), f = Audits.facts(sid); return { ...a, due: due(sid), v: f?.v || 0, ...(f && f.v !== +have ? { base: f.of } : {}) }; };
on('GET', '/api/series/:id/audit', ({ p, q }) => checks(p.id, q.get('v')));
on('POST', '/api/series/:id/audit/settle', ({ p, b }) => { settle(p.id, { ai: !!b.ai, quiet: b.quiet }); return checks(p.id, b.v); });
on('POST', '/api/series/:id/audit/ignore', ({ p, b }) => { Audits.change(p.id, (v) => { if (b.off) delete v.ignored[b.id]; else v.ignored[String(b.id)] = { sig: b.sig || '', text: String(b.text || '').slice(0, 200), about: b.about || '' }; }); return checks(p.id, b.v); });

// --- AI
on('GET', '/api/series/:id/chat', ({ p }) => Chats.get(p.id));
on('DELETE', '/api/series/:id/chat', async ({ p, req }) => (await guard.check('remove', 'Clear the chat', wayOf(req)), Chats.set(p.id, []), { ok: true }));
on('POST', '/api/series/:id/chat', async ({ p, b, req, res }) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  const ac = new AbortController(); req.on('close', () => ac.abort());
  const emit = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  const history = Chats.get(p.id);
  const msg = { role: 'user', content: b.text, images: b.images, at: Date.now() };
  try {
    const turn = [...history.slice(-16).map(({ role, content }) => ({ role, content })), { role: 'user', content: b.text, images: b.images }];
    const r = await runAgent({ seriesId: p.id, messages: turn, focus: b.focus, emit, signal: ac.signal });
    Chats.set(p.id, [...history, { role: 'user', content: b.text, at: msg.at }, { role: 'assistant', content: r.text, cues: r.cues, changes: r.changes, at: Date.now() }]);
  } catch (e) { emit({ type: 'error', error: e.message, code: e.code }); }
  res.end();
});
on('POST', '/api/series/:id/estimate', ({ p, b }) => estimateFor(Series.get(p.id), b.id, b.data));
on('POST', '/api/series/:id/spot', ({ p, b }) => director.spot(p.id, b));
on('POST', '/api/undo', ({ b }) => (undo(b.changes || []), { ok: true }));
on('POST', '/api/series/:id/draft', ({ p, b }) => draft(p.id, b));
on('POST', '/api/series/:id/names', ({ p, b }) => suggestNames(p.id, b));
on('POST', '/api/series/:id/stats/suggest', ({ p }) => suggestStats(p.id));
on('POST', '/api/series/:id/say', ({ p, b }) => sayName(p.id, b));
on('POST', '/api/series/:id/quick', async ({ b }) => ({ text: await quick(b.prompt) }));
on('POST', '/api/series/:id/image/preview', ({ p, b }) => buildImageJob(p.id, b));
on('POST', '/api/series/:id/attach', ({ b }) => (attach(b, b.asset), { ok: true }));
on('POST', '/api/series/:id/world/plan', ({ p, b }) => planWorld(p.id, b));
on('POST', '/api/series/:id/world/read-prompt', ({ p, b }) => ({ prompt: readPrompt(p.id, b) }));
on('POST', '/api/series/:id/world/read-answer', ({ b }) => parseRead(b));
// --- Background AI tasks. Every slow AI call runs through the queue so pages never wait on it.
const WORK = {
  image: { lane: 'image', run: async (sid, b, x) => { if (b.slot === 'Emblem') return drawEmblem(sid, b, x.signal); if (b.slot === 'Sheet' && !b.part) return drawSheet(sid, b, x.signal); let r = await generateFor(sid, b, x.signal); if (b.frame) { r = await director.looked(sid, b, 'image', r, x.signal); spend(b.id, r.cost); } return r; } },
  style: { lane: 'image', run: (sid, b, x) => drawSample(sid, b, x.signal) },
  title: { lane: 'image', run: (sid, b, x) => drawTitle(sid, b, x.signal) },
  cover: { lane: 'image', run: (sid, b, x) => drawCover(sid, b, x.signal) },
  plate: { lane: 'image', run: async (sid, b, x) => { const r = await drawPlate(sid, b, x.signal); spend(b.id, r.cost); return r; } },
  map: { lane: 'image', run: async (sid, b, x) => {
    const { image } = await import('./ai/providers.mjs');
    const r = await image({ task: 'imageWorld', prompt: b.prompt, aspect: b.aspect || '16:9', signal: x.signal });
    return Assets.add(sid, { kind: 'image', mime: r.images[0].mime, buf: r.images[0].buf, name: 'Map', meta: { prompt: b.prompt, model: r.model } });
  } },
  video: { lane: 'video', run: async (sid, b, x) => {
    const r = await director.looked(sid, b, 'video', await director.makeClip(sid, { id: b.id, frame: b.frame, frameId: b.frameId }, x.signal), x.signal);
    spend(b.id, r.cost);
    return r;
  } },
  // A line of the narrator's, or a try of any voice.
  voice: { lane: 'audio', run: async (sid, b, x) => {
    const voice = b.voice ? cleanRequest(b.voice) : narrator(Series.get(sid), 'line');
    if (!voice) throw new Error('This voice is not finished yet.');
    const r = await voicebox.speak({ text: b.text, direction: b.direction, voice, signal: x.signal, note: (note) => x.step({ note }) });
    return Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: `${b.voice ? 'Take' : 'Narrator'}: ${b.text.slice(0, 40)}`, meta: { text: b.text, provider: r.provider, model: r.model, ...(b.voice ? { take: true } : {}) } });
  } },
  // A voice made from its description, to be chosen or thrown away.
  audition: { lane: 'audio', run: (sid, b, x) => {
    const text = String(b.text || '').trim().slice(0, 300), save = (r, said) => Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: `Audition: ${said.slice(0, 40)}`, meta: { text: said, provider: r.provider, model: r.model, take: true } }).id;
    return voicebox.audition({ traits: b.traits, text: text.length >= 20 ? text : SAMPLES[b.traits?.lang] || SAMPLES.English, seed: Math.abs(Math.round(+b.seed)) || 7, save, signal: x.signal, note: (note) => x.step({ note }) });
  } },
  voices: { lane: 'text', run: (sid, b, x) => writeVoices(sid, b, x) },
  hear: { lane: 'audio', run: (sid, b, x) => voicebox.hear({ ...b, signal: x.signal, note: (note) => x.step({ note }) }) },
  engine: { lane: 'audio', run: async (sid, b, x) => { const all = MODELS[b.model]; if (!all) throw new Error('Unknown engine'); await voicebox.start(); await voicebox.fetchModel(b.model, { signal: x.signal, note: (n) => x.step({ total: all, done: Math.min(all - 1, Math.round(n / 1e6)), note: `${Math.round(n / 1e6)} of ${all} MB` }) }); return voicebox.engines(); } },
  card: { lane: 'audio', run: (sid, b, x) => voicebox.useCard({ kind: b.kind, signal: x.signal, step: x.step }) },
  voicebox: { lane: 'audio', run: (sid, b, x) => voicebox.setup({ signal: x.signal, step: x.step }) },
  sound: { lane: 'audio', run: async (sid, b, x) => {
    const { sound } = await import('./ai/providers.mjs');
    const r = await sound({ kind: b.kind, prompt: b.prompt, seconds: b.seconds, signal: x.signal });
    return Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: b.label || String(b.prompt).slice(0, 40), meta: { prompt: b.prompt, cue: b.kind, provider: r.provider, model: r.model } });
  } },
  draft: { lane: 'text', run: (sid, b, x) => draft(sid, { ...b, signal: x.signal, onStep: (st) => x.step({ ...st, current: st.done < st.total ? 'part' : '', itemStarted: Date.now() }) }) },
  story: { lane: 'text', run: (sid, b, x) => writeStory(sid, { ...b, signal: x.signal }) },
  interview: { lane: 'text', run: (sid, b, x) => interview(sid, { ...b, signal: x.signal }) },
  blueprint: { lane: 'text', run: (sid, b, x) => makePlan(sid, { ...b, signal: x.signal }) },
  creator: { lane: 'text', run: (sid, b, x) => meet(sid, { ...b, signal: x.signal }) },
  build: { lane: 'build', run: (sid, b, x) => build(sid, b, x) },
  plan: { lane: 'text', run: (sid, b, x) => planUnits(sid, { ...b, signal: x.signal }) },
  summary: { lane: 'text', run: (sid, b, x) => writeSummary(sid, { ...b, signal: x.signal }) },
  text: { lane: 'text', run: (sid, b, x) => writeText(sid, { ...b, signal: x.signal }) },
  cast: { lane: 'text', run: (sid, b, x) => writeCast(sid, b, x) },
  faces: { lane: 'text', run: (sid, b, x) => fillFaces(sid, b, x) },
  stats: { lane: 'text', run: (sid, b, x) => rateCast(sid, b, x) },
  profile: { lane: 'text', run: (sid, b, x) => writeProfile(sid, b, x) },
  research: { lane: 'text', run: (sid, b, x) => research(sid, b, x) },
  audit: { lane: 'text', run: (sid, b, x) => auditSeries(sid, b, x) },
  dress: { lane: 'text', run: (sid, b, x) => finishDressed(sid, b, x) },
  worldplan: { lane: 'text', run: (sid, b, x) => planWorld(sid, { ...b, signal: x.signal }) },
  mapread: { lane: 'text', run: (sid, b, x) => readMap(sid, { ...b, signal: x.signal }) },
  places: { lane: 'text', run: (sid, b, x) => writePlaces(sid, b, x) },
  mockups: { lane: 'image', run: (sid, b, x) => drawPlaces(sid, b, x) },
  // Scenes as code: write them, or change one the way a comment asks.
  block: { lane: 'text', run: async (sid, b, x) => { const pay = (cost) => spend(b.id, cost); if (b.key) { const r = await block(sid, b, x); pay(r.cost); return r; } const r = await blockAll(sid, b, { ...x, spent: pay }); if (r.failed && !r.ok) throw new Error(r.error); return r; } },
  // The motion film of a scene, or everything about it, saved as files.
  film: { lane: 'text', run: (sid, b, x) => savePack(sid, b, join(EXPORTS, clean(Series.get(sid)?.name)), x) },
  spot: { lane: 'text', run: (sid, b, x) => director.spot(sid, { ...b, signal: x.signal }) },
  // Script to finished episode in one task.
  episode: { lane: 'image', run: (sid, b, x) => { alone(b.id, x); return makeEpisode(sid, { id: b.id, until: b.until, signal: x.signal, step: x.step }); } },
  direct: { lane: 'image', run: async (sid, b, x) => {
    alone(b.id, x);
    const r = await director.run(sid, { id: b.id, only: b.only, signal: x.signal, emit: (ev) => {
      if (ev.type === 'plan') x.step({ total: ev.total, done: 0, note: '' });
      if (ev.type === 'note') x.step({ note: ev.note });
      if (ev.type === 'more') x.step({ total: x.job().total + ev.total });
      if (ev.type === 'job' && ev.state === 'running') x.step({ current: ev.id, itemStarted: Date.now() });
      if (ev.type === 'job' && ev.state !== 'running') x.step({ current: '', done: x.job().done + 1, failed: x.job().failed + (ev.state === 'error' ? 1 : 0), note: ev.error || x.job().note });
    } });
    if (r.failed && !r.ok) throw new Error(r.error);
    return r;
  } },
};
// Two runs over the same episode would buy the same pictures twice.
const alone = (id, x) => { if (Jobs.list().some((j) => ['direct', 'episode'].includes(j.kind) && j.state === 'running' && j.target?.id === id && j.id !== x.job().id)) throw new Error('Already in production'); };
const KIND = { block: 'Scene', film: 'Motion film', audit: 'Checks', style: 'Art style sample', title: 'Title art', cover: 'Cover', episode: 'Make episode', image: 'Image', map: 'Map', plate: 'Set', video: 'Clip', voice: 'Voice', audition: 'Audition', voicebox: 'Voice setup', voices: 'Character voices', hear: 'Listening', engine: 'Voice engine', card: 'Graphics card', sound: 'Sound', draft: 'Writing', profile: 'Profile', stats: 'Character stats', cast: 'New characters', faces: 'New people', dress: 'Outfits', research: 'Web research', story: 'Story script', interview: 'Interview', creator: 'New character', blueprint: 'Series plan', build: 'Building your series', plan: 'Story plan', summary: 'Summary', worldplan: 'World plan', mapread: 'Reading map', places: 'Places', mockups: 'Scenes', spot: 'Music and sound', direct: 'Produce' };
function labelOf(kind, a) {
  const id = a.id || a.where?.id || a.character || a.world, e = id ? Entities.get(id) : null;
  const [x, y] = String(a.frame || '').match(/\d+/g) || [];
  const where = a.frame && e ? (e.type === 'chapter' ? ` p${+x + 1} panel ${+y + 1}` : ` s${+x + 1} shot ${+y + 1}`) : '';
  if (kind === 'text') return `${textSpec(a.where)?.label || KIND.draft}${e ? ` · ${e.name}` : ''}`;
  if (kind === 'draft' && a.only?.length === 1 && e) return `${fieldOf(e.type, a.only[0])?.label || KIND.draft} · ${e.name}`;
  if (kind === 'draft' && e) {
    const what = a.kind === 'section' ? (String(a.section).includes('+') ? 'Profile' : TYPES[e.type]?.sections.find((s) => s.id === a.section)?.label) : { script: 'Script', pages: 'Storyboard', scenes: 'Shots' }[a.kind];
    if (what) return `${what} · ${e.name}`;
  }
  if (kind === 'research') return `Web research · ${a.ids?.length === 1 ? Entities.get(a.ids[0])?.name || '' : `${a.ids?.length || 0} entries`}`;
  if (kind === 'plan') return a.type === 'episode' ? 'Episode plan' : 'Chapter plan';
  const what = kind === 'image' && a.slot ? (a.slot === 'Sheet' ? 'Model sheet' : a.slot === 'Emblem' ? 'Emblem' : `${a.slot} view`) : kind === 'sound' && a.label ? a.label : KIND[kind];
  return `${what}${e ? ` · ${e.name}${where}` : ''}`;
}
on('POST', '/api/series/:id/jobs', ({ p, b }) => {
  const w = WORK[b.kind]; if (!w) throw Object.assign(new Error('Unknown task'), { status: 400 });
  const args = b.args || {};
  // Asking again for work already waiting or running returns that task instead of a duplicate.
  const same = Jobs.list().find((j) => j.sid === p.id && j.kind === b.kind && ['queued', 'running'].includes(j.state) && j.key === JSON.stringify(args) && j.keep === !!b.keep);
  if (same) return same;
  return Jobs.submit({ sid: p.id, kind: b.kind, lane: b.front && w.lane === 'text' ? 'front' : w.lane, label: b.label || labelOf(b.kind, args), key: JSON.stringify(args), keep: b.keep, target: args.id ? { id: args.id, frame: args.frame, frameId: args.frameId, slot: args.slot, place: args.place } : null }, (ctx) => w.run(p.id, args, ctx));
});
// --- New series: the interview, its plan and the build
const setupOf = async (sid) => {
  const s = getSetup(sid), live = Jobs.list().some((j) => j.sid === sid && j.kind === 'build' && ['queued', 'running'].includes(j.state));
  // Closed in the middle of a build: it waits to be carried on.
  if (s.build?.state === 'running' && !live) s.build.state = 'paused';
  return { ...s, price: s.plan ? await quote(sid) : null };
};
on('GET', '/api/series/:id/setup', ({ p }) => setupOf(p.id));
on('POST', '/api/series/:id/setup', async ({ p, b }) => { if (b.pick) await choose(p.id, b); else if (b.answer != null) decide(p.id, b.answer); else editPlan(p.id, b); return setupOf(p.id); });
// --- The guided character creator
on('GET', '/api/series/:id/creator', ({ p }) => getCreator(p.id));
on('POST', '/api/series/:id/creator', ({ p, b }) => (b.restart ? restart(p.id) : b.make ? makeCharacter(p.id) : editSheet(p.id, b)));
on('GET', '/api/jobs', () => Jobs.list());
on('GET', '/api/jobs/events', ({ res }) => { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' }); Jobs.subscribe(res); });
on('POST', '/api/jobs/:id/close', ({ p }) => ({ ok: Jobs.close(p.id) }));
on('DELETE', '/api/jobs/:id', ({ p }) => ({ ok: Jobs.cancel(p.id) }));
on('DELETE', '/api/jobs', () => (Jobs.clear(), { ok: true }));

// --- Renders: finished videos, captions and stills land in Documents/InkFrame Studio/Exports/<series>
const clean = (s) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled';
const free = (dir, name) => { const ext = extname(name), stem = name.slice(0, name.length - ext.length); let path = join(dir, name); for (let i = 2; existsSync(path); i++) path = join(dir, `${stem} (${i})${ext}`); return path; };
// Long videos arrive in pieces while they render: open=1 starts a file, at=<byte> writes, end=1 finishes, drop=1 discards.
const rendering = new Map(); update.watch.exports = rendering;
on('POST', '/api/series/:id/renders', async ({ p, q, req }) => {
  const r = q.get('file') && rendering.get(q.get('file'));
  if (q.get('file') && !r) throw Object.assign(new Error('That export is no longer open'), { status: 410 });
  if (r) {
    if (q.has('at')) { const b = await body(req, true), at = +q.get('at'); for (let n = 0; n < b.length;) n += writeSync(r.fd, b, n, b.length - n, at + n); return { ok: true }; }
    rendering.delete(q.get('file')); closeSync(r.fd);
    if (q.has('drop')) { rmSync(r.tmp, { force: true }); return { ok: true }; }
    const path = free(r.dir, r.name); renameSync(r.tmp, path);
    return { path, dir: r.dir };
  }
  const s = Series.get(p.id); if (!s) throw Object.assign(new Error('not found'), { status: 404 });
  const dir = join(EXPORTS, clean(s.name)); mkdirSync(dir, { recursive: true });
  const name = clean(q.get('name'));
  if (q.has('open')) { const file = randomBytes(9).toString('hex'), tmp = join(dir, `${file}.part`); rendering.set(file, { fd: openSync(tmp, 'w'), tmp, dir, name }); return { file }; }
  const path = free(dir, name);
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

// Links in the footer open in the user's own browser. Only these addresses, never one the page sends.
on('POST', '/api/open', async ({ b }) => {
  const url = Object.hasOwn(LINKS, b.to || '') && LINKS[b.to];
  if (!url) throw Object.assign(new Error('Unknown page'), { status: 400 });
  const c = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  await new Promise((ok, no) => { const x = spawn(c[0], c[1], { detached: true, stdio: 'ignore', windowsHide: true }); x.on('error', no); x.on('spawn', ok); x.unref(); });
  return { ok: true };
});

// --- Backup
// Made when the PIN is entered, then downloaded with a pass that counts once.
async function backUp(ids, message, req) {
  await guard.check(guard.protects('open') && ids.some(guard.locked) ? 'open' : 'backup', message, wayOf(req));
  const path = await backup.makeBackup(ids);
  setTimeout(() => rmSync(path, { force: true }), 600e3).unref();
  return { pass: guard.pass([path]) };
}
const handOver = (res, pass, name) => {
  const [path] = guard.spendPass(pass); if (!path || !existsSync(path)) throw Object.assign(new Error('Start the backup from the app.'), { status: 403 });
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': statSync(path).size, 'cache-control': 'no-store', 'content-disposition': `attachment; filename="${name.replace(/[^\w -]/g, '').trim() || 'Series'}.inkframe"; filename*=UTF-8''${encodeURIComponent(`${clean(name)}.inkframe`)}` });
  createReadStream(path).pipe(res).on('close', () => rmSync(path, { force: true }));
};
on('POST', '/api/series/:id/export', ({ p, req }) => backUp([p.id], `Back up ${nameOf(Series.get(p.id))}`, req));
on('GET', '/api/series/:id/export', ({ p, q, res }) => handOver(res, q.get('pass'), Series.get(p.id)?.name || ''));
on('POST', '/api/backup', ({ b, req }) => { const ids = listed(b); if (!ids.length) throw Object.assign(new Error('Pick a series first.'), { status: 400 }); return backUp(ids, `Back up ${ids.length} series`, req); });
on('GET', '/api/backup', ({ q, res }) => handOver(res, q.get('pass'), `Inkframe backup ${new Date().toLocaleDateString('sv')}`));
// Looking into a backup changes nothing. What comes in, and whether it replaces what is here, is picked after.
on('POST', '/api/import', ({ req }) => backup.look(req));
on('DELETE', '/api/import/:id', ({ p }) => (backup.drop(p.id), { ok: true }));
on('POST', '/api/import/:id', async ({ p, b, req }) => {
  const w = backup.waitingFor(p.id), picks = Array.isArray(b.picks) ? b.picks : [], over = picks.filter((x) => x.replace === true && Series.get(x.id));
  if (over.length && (guard.protects('restore') || !w.device)) await guard.check('restore', `Replace ${over.length === 1 ? nameOf(Series.get(over[0].id)) : `${over.length} series`}`, wayOf(req));
  else if (w.device) await guard.check('open', 'Import a series file', wayOf(req)); // a copied series file is no way around the PIN
  const r = await backup.take(p.id, picks); r.ids.forEach(guard.unlock);
  return r;
});
on('GET', '/api/library', () => ({ trouble: troubles() }));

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
      // Saves, chats and uploads in progress hold back an update's restart.
      const work = m !== 'GET' && !url.pathname.startsWith('/api/update/');
      if (work) update.watch.begin();
      try {
        // A locked series can be opened or deleted, and nothing else.
        const sid = url.pathname.match(/^\/api\/series\/([^/]+)/)?.[1] || (url.pathname.startsWith('/api/entities/') && Entities.get(match.groups.id)?.seriesId);
        if (sid && guard.locked(sid) && !(m === 'DELETE' && url.pathname === `/api/series/${sid}`) && !url.pathname.endsWith('/open')) return send(res, 423, { error: 'This series is locked.', code: 'locked', name: Series.get(sid)?.name });
        const b = ['POST', 'PUT'].includes(m) && !/assets$|import$|renders$/.test(url.pathname) ? await body(req) : {};
        const chat = url.pathname.endsWith('/chat');
        const out = await bill({ sid, work: randomBytes(8).toString('hex'), label: chat ? 'Assistant' : '' }, () => h({ p: match.groups || {}, q: url.searchParams, b, req, res }));
        if (!res.headersSent && out !== undefined) send(res, 200, out ?? null);
      } catch (e) { if (!res.headersSent) fail(res, e); else res.end(); } finally { if (work) update.watch.end(); }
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

try { Settings.set('routing', cleanRouting(Settings.get('routing', { mode: 'balanced' }))); } catch {}
try { const n = repairEntities(); if (n) console.log(`Repaired ${n} record(s)`); } catch (e) { console.error('Record repair failed:', e.message); }
try { linkAllRelations(); wordRelations(); } catch (e) { console.error('Relationship linking failed:', e.message); }
try { renewSample(); } catch (e) { console.error('Example series failed:', e.message); }

Usage.onSpend = (cost) => Jobs.tell({ type: 'spent', cost });

server.listen(PORT, '127.0.0.1', () => {
  update.start();
  const url = `http://127.0.0.1:${server.address().port}/?t=${TOKEN}`;
  console.log(`INKFRAME_URL ${url}`);
  console.log(`Data: ${dirname(VAULT)}`);
  if (!process.env.INKFRAME_DESKTOP && !process.env.INKFRAME_NO_OPEN) {
    const c = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    try { spawn(c[0], c[1], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); } catch {}
  }
});
// Desktop shell closes our stdin to ask us to exit.
if (process.env.INKFRAME_DESKTOP) { process.stdin.on('end', () => { setTimeout(() => process.exit(0), 2000); Promise.allSettled([voicebox.stop(), filmLinks()]).finally(() => process.exit(0)); }); 
  let said = '';
  process.stdin.on('data', (d) => { said += d; let i; while ((i = said.indexOf('\n')) >= 0) { guard.answer(said.slice(0, i)); update.answer(said.slice(0, i)); said = said.slice(i + 1); } });
}
