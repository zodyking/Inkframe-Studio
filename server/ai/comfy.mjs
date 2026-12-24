// ComfyUI, for people who run it: pictures and clips made by their own workflows on their own machine. Entirely optional
// and never picked automatically; a task uses it only when the user chooses one of their workflows for it in Settings.
//
// A workflow is the file ComfyUI saves with "Export (API)". Its nodes are matched by title: Prompt, Layout (the 3D scene),
// Depth, Start (opening picture), Reference (character art), Film (the motion film). Untitled ones are worked out.
import { randomUUID } from 'node:crypto';
import { Settings } from '../db.mjs';

const fail = (message, status) => Object.assign(new Error(message), { code: 'comfy', status });
const saved = () => Settings.get('comfy', {});
export const flows = () => saved().flows || [];
export const connected = () => !!saved().url && flows().length > 0;
export const view = () => ({ url: saved().url || '', flows: flows().map(({ id, name, kind, graph }) => ({ id, name, kind, takes: takes(graph, kind) })) });

const clean = (url) => { let u; try { u = new URL(/^[a-z]+:\/\//i.test(url) ? url : `http://${url}`); } catch { throw fail('That is not an address', 400); } if (!/^https?:$/.test(u.protocol)) throw fail('That is not an address', 400); return u.origin + u.pathname.replace(/\/+$/, ''); };
async function ask(path, opt = {}, base = saved().url) {
  let r; try { r = await fetch(base + path, { ...opt, signal: opt.signal ? AbortSignal.any([opt.signal, AbortSignal.timeout(60e3)]) : AbortSignal.timeout(opt.wait || 60e3) }); } catch (e) { if (opt.signal?.aborted) throw e; throw fail(`ComfyUI is not answering at ${base}. Start it and try again.`); }
  if (r.ok) return r;
  const b = await r.json().catch(() => ({})), node = Object.values(b.node_errors || {})[0];
  throw fail(`ComfyUI: ${node ? `${node.class_type}: ${node.errors?.[0]?.details || node.errors?.[0]?.message}` : b.error?.message || b.error || `error ${r.status}`}`);
}
export async function connect(url) {
  if (!url) { Settings.set('comfy', { ...saved(), url: '' }); return view(); }
  const base = clean(url), r = await ask('/system_stats', { wait: 6000 }, base).then((x) => x.json(), () => null);
  if (!r?.system) throw fail(`ComfyUI is not answering at ${base}. Start it and try again.`, 400);
  Settings.set('comfy', { ...saved(), url: base }); return view();
}

// ---------- Workflows ----------
const nodes = (g) => Object.entries(g).map(([id, n]) => ({ id, n, type: n.class_type || '', title: (n._meta?.title || '').toLowerCase() }));
const VIDEO_OUT = /savevideo|videocombine|savewebm|saveanimated/i, IMAGE_OUT = /saveimage|previewimage/i, IMAGE_IN = /^loadimage(?!mask)/i, VIDEO_IN = /loadvideo/i;
const TEXTS = ['text', 'prompt', 'value', 'string', 'positive'];
const textOf = (n) => TEXTS.find((k) => typeof n.inputs?.[k] === 'string');
// Which node gets what.
export function mapOf(graph) {
  const all = nodes(graph), map = { prompt: [], layout: [], depth: [], start: [], reference: [], film: [], filmDepth: false };
  map.prompt = all.filter((x) => /prompt/.test(x.title) && !/negative/.test(x.title) && textOf(x.n)).map((x) => x.id);
  if (!map.prompt.length) {
    // The text a sampler is told to follow, however many nodes lie between.
    const seek = (ref, hops = 0) => { const n = Array.isArray(ref) && graph[ref[0]]; if (!n || hops > 8) return null; if (textOf(n)) return String(ref[0]); for (const k of ['text', 'positive', 'conditioning', 'conditioning_1', 'conditioning_to', 'prompt']) { const hit = seek(n.inputs?.[k], hops + 1); if (hit) return hit; } return null; };
    const hit = all.map((x) => seek(x.n.inputs?.positive) || seek(x.n.inputs?.conditioning)).find(Boolean) || all.find((x) => /textencode/i.test(x.type) && !/negative/.test(x.title) && textOf(x.n))?.id; if (hit) map.prompt = [hit];
  }
  const spare = [];
  for (const x of all.filter((y) => IMAGE_IN.test(y.type))) {
    if (/depth/.test(x.title)) map.depth.push(x.id); else if (/layout|guide|scene|blocking/.test(x.title)) map.layout.push(x.id);
    else if (/start|first|opening/.test(x.title)) map.start.push(x.id); else if (/reference|character|style/.test(x.title)) map.reference.push(x.id); else spare.push(x.id);
  }
  const film = all.filter((x) => VIDEO_IN.test(x.type)); map.film = film.map((x) => x.id); map.filmDepth = film.some((x) => /depth/.test(x.title));
  const video = all.some((x) => VIDEO_OUT.test(x.type));
  for (const id of spare) (video && !map.start.length ? map.start : !video && !map.layout.length && !map.depth.length ? map.layout : map.reference).push(id);
  return map;
}
const kindOf = (g) => { const all = nodes(g); return all.some((x) => VIDEO_OUT.test(x.type)) ? 'video' : all.some((x) => IMAGE_OUT.test(x.type)) ? 'image' : ''; };
const takes = (g, kind) => { const m = mapOf(g); return [m.film.length && 'Scene film', (m.layout.length || m.depth.length) && 'Scene layout', kind === 'video' && m.start.length && 'Opening picture', m.reference.length && 'Character art'].filter(Boolean); };
export function add(name, graph) {
  if (Array.isArray(graph?.nodes)) throw fail('In ComfyUI choose Export (API) and add that file', 400);
  if (!graph || typeof graph !== 'object' || !Object.values(graph).length || !Object.values(graph).every((n) => n && typeof n === 'object' && typeof n.class_type === 'string')) throw fail('That is not a ComfyUI workflow', 400);
  const kind = kindOf(graph); if (!kind) throw fail('This workflow saves no picture or video', 400);
  if (!mapOf(graph).prompt.length) throw fail('Name one text node "Prompt" and export it again', 400);
  const f = { id: `flow-${randomUUID().slice(0, 8)}`, name: String(name || 'Workflow').replace(/\.json$/i, '').slice(0, 60), kind, graph };
  Settings.set('comfy', { ...saved(), flows: [...flows(), f] }); return view();
}
export function remove(id) { Settings.set('comfy', { ...saved(), flows: flows().filter((f) => f.id !== id) }); return view(); }
// The user's workflows, listed the way models are.
export const models = (cap) => flows().filter((f) => f.kind === cap).map((f) => { const m = mapOf(f.graph); return { id: f.id, name: f.name, maker: 'ComfyUI', short: f.name, frames: m.start.length ? ['first_frame'] : undefined, ...(f.kind === 'video' ? { audio: false } : {}), ...(m.film.length ? { follows: { by: 'file', ...(m.filmDepth ? { look: 'depth' } : {}) } } : {}) }; });

// ---------- Running one ----------
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4' };
async function upload(x, signal) {
  const form = new FormData(), buf = x.buf || Buffer.from(x.b64, 'base64');
  form.append('image', new Blob([buf], { type: x.mime }), `${randomUUID()}.${EXT[x.mime] || 'png'}`); form.append('subfolder', 'inkframe'); form.append('type', 'input');
  const r = await (await ask('/upload/image', { method: 'POST', body: form, signal })).json(); return r.subfolder ? `${r.subfolder}/${r.name}` : r.name;
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// give: { prompt, layout, depth, start, references: [], film, aspect, seconds }. Pictures are { mime, b64 } or { mime, buf }.
export async function run(id, give, signal) {
  const flow = flows().find((f) => f.id === id); if (!flow) throw fail('That workflow was removed. Pick another in Settings.');
  const g = structuredClone(flow.graph), m = mapOf(g), sent = new Map(), put = async (x) => { if (!sent.has(x)) sent.set(x, await upload(x, signal)); return sent.get(x); };
  for (const n of m.prompt) g[n].inputs[textOf(g[n])] = give.prompt;
  const refs = give.references || [], any = give.layout || give.start || refs[0];
  const fill = async (list, pick) => { for (const [i, n] of list.entries()) { const x = pick(i) || any; if (!x) throw fail(`${flow.name} needs a picture this shot does not have`); g[n].inputs.image = await put(x); } };
  await fill(m.layout, () => give.layout); await fill(m.depth, () => give.depth); await fill(m.start, () => give.start); await fill(m.reference, (i) => refs[i] || refs.at(-1));
  if (m.film.length) { if (!give.film) throw fail(`${flow.name} follows a scene film. Stage this scene first.`); for (const n of m.film) g[n].inputs['video' in g[n].inputs || !('file' in g[n].inputs) ? 'video' : 'file'] = await put(give.film); }
  const [a, b] = String(give.aspect || '').split(':').map(Number), fps = Number(nodes(g).map((x) => x.n.inputs?.fps ?? x.n.inputs?.frame_rate).find((x) => typeof x === 'number')) || 16;
  for (const { n, type } of nodes(g)) {
    const i = n.inputs || {};
    for (const k of ['seed', 'noise_seed']) if (typeof i[k] === 'number') i[k] = Math.floor(Math.random() * 2 ** 48);
    // The picture keeps the workflow's own area and takes the shape of the shot.
    if (a && b && typeof i.width === 'number' && typeof i.height === 'number' && /latent|tovideo|imagetovideo/i.test(type)) { const s = Math.sqrt(i.width * i.height); i.width = Math.round((s * Math.sqrt(a / b)) / 16) * 16; i.height = Math.round((s * Math.sqrt(b / a)) / 16) * 16; }
    if (give.seconds && typeof i.length === 'number' && /latent|video/i.test(type)) i.length = Math.round((give.seconds * fps) / 4) * 4 + 1;
  }
  const { prompt_id: job } = await (await ask('/prompt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: g, client_id: randomUUID() }), signal })).json();
  const post = (path, body) => ask(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), wait: 5000 }).catch(() => {});
  let lost = 0;
  for (;;) {
    // Only this task is stopped; whatever else ComfyUI is doing goes on.
    if (signal?.aborted) { await post('/queue', { delete: [job] }); const now = await ask('/queue', { wait: 5000 }).then((r) => r.json(), () => null); if (now?.queue_running?.some((q) => q[1] === job)) await post('/interrupt', { prompt_id: job }); throw Object.assign(new Error('Cancelled'), { cancelled: true }); }
    await pause(1000);
    const h = await ask(`/history/${job}`, { wait: 15e3 }).then((r) => r.json(), () => null);
    if (!h) { if (++lost > 20) throw fail('ComfyUI stopped answering'); continue; } lost = 0;
    const done = h[job]; if (!done) continue;
    if (done.status?.status_str === 'error') throw fail(`ComfyUI: ${done.status.messages?.find((x) => x[0] === 'execution_error')?.[1]?.exception_message?.trim().slice(0, 200) || 'the workflow failed'}`);
    const files = Object.values(done.outputs || {}).flatMap((o) => Object.values(o).filter(Array.isArray).flat()).filter((f) => f?.filename && (flow.kind === 'video' ? /\.(mp4|webm|mov|mkv)$/i : /\.(png|jpe?g|webp)$/i).test(f.filename)), keep = files.filter((f) => f.type === 'output');
    const pick = (keep.length ? keep : files).slice(flow.kind === 'video' ? -1 : 0);
    if (!pick.length) { if (done.status?.completed === false) continue; throw fail(`${flow.name} finished without a ${flow.kind === 'video' ? 'video' : 'picture'}`); }
    return Promise.all(pick.map(async (f) => { const r = await ask(`/view?${new URLSearchParams({ filename: f.filename, subfolder: f.subfolder || '', type: f.type || 'output' })}`, { signal }); return { mime: (r.headers.get('content-type') || '').split(';')[0] || 'application/octet-stream', buf: Buffer.from(await r.arrayBuffer()) }; }));
  }
}
