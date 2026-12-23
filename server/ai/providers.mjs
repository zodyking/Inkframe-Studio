import { Secrets, Settings, Usage } from '../db.mjs';
import * as chatgpt from './chatgpt.mjs';
import { pickSeconds, pickRes } from '../../shared/budget.js';

// The two connections. caps decides which tasks can route to each.
export const PROVIDERS = {
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', caps: ['text', 'image', 'video', 'voice', 'music', 'sfx'], key: 'https://openrouter.ai/settings/keys' },
  chatgpt: { name: 'ChatGPT', caps: ['text'], signin: true },
};

// Every AI task the app runs. group/sub lay out Settings; like: a task with no pick of its own
// follows its parent's choice (and its parent's, up to a root task with presets).
export const TASKS = {
  agent: { label: 'Assistant chat', cap: 'text', group: 'Assistant', sub: 'Chat' },
  write: { label: 'All writing', cap: 'text', group: 'Writing', sub: 'Defaults' },
  quick: { label: 'Small helpers', cap: 'text', group: 'Writing', sub: 'Defaults' },
  storyScript: { label: 'Story script and arcs', cap: 'text', like: 'write', group: 'Writing', sub: 'Story' },
  storyPlan: { label: 'Chapter and episode summaries', cap: 'text', like: 'write', group: 'Writing', sub: 'Story' },
  scriptOutline: { label: 'Scene outline', cap: 'text', like: 'write', group: 'Writing', sub: 'Scripts' },
  scriptScenes: { label: 'Scene writing', cap: 'text', like: 'write', group: 'Writing', sub: 'Scripts', parts: true },
  scriptRevise: { label: 'Revisions and rewrites', cap: 'text', like: 'write', group: 'Writing', sub: 'Scripts' },
  storyboard: { label: 'Manga storyboard', cap: 'text', like: 'write', group: 'Writing', sub: 'Storyboards' },
  shotlist: { label: 'Anime shot list', cap: 'text', like: 'write', group: 'Writing', sub: 'Storyboards' },
  check: { label: 'Checking pictures and clips', cap: 'text', group: 'Images', sub: 'Production' },
  spot: { label: 'Music and sound spotting', cap: 'text', like: 'write', group: 'Writing', sub: 'Storyboards' },
  records: { label: 'Character and wiki fill', cap: 'text', like: 'write', group: 'Writing', sub: 'Records' },
  worldplan: { label: 'World builder', cap: 'text', like: 'write', group: 'Writing', sub: 'Records' },
  names: { label: 'Name ideas', cap: 'text', like: 'quick', group: 'Writing', sub: 'Records' },
  say: { label: 'Pronunciation', cap: 'text', like: 'quick', group: 'Writing', sub: 'Records' },
  image: { label: 'All images', cap: 'image', group: 'Images', sub: 'Defaults' },
  imageChar: { label: 'Character art', cap: 'image', like: 'image', group: 'Images', sub: 'Characters' },
  imageItem: { label: 'Items and outfits', cap: 'image', like: 'image', group: 'Images', sub: 'Characters' },
  imageWorld: { label: 'Locations and maps', cap: 'image', like: 'image', group: 'Images', sub: 'World' },
  imagePanel: { label: 'Manga panels', cap: 'image', like: 'image', group: 'Images', sub: 'Production' },
  imageBulk: { label: 'Manga pages (bulk)', cap: 'image', like: 'imagePanel', group: 'Images', sub: 'Production' },
  imageShot: { label: 'Anime stills', cap: 'image', like: 'image', group: 'Images', sub: 'Production' },
  video: { label: 'Anime clips', cap: 'video', group: 'Video', sub: 'Clips' },
  videoBulk: { label: 'Anime clips (bulk)', cap: 'video', like: 'video', group: 'Video', sub: 'Clips' },
  voice: { label: 'Character voices', cap: 'voice', group: 'Audio', sub: 'Voice' },
  music: { label: 'Music', cap: 'music', group: 'Audio', sub: 'Score and effects' },
  sfx: { label: 'Sound effects', cap: 'sfx', group: 'Audio', sub: 'Score and effects' },
};
export const rootOf = (t) => { for (let i = 0; TASKS[t]?.like && i < 5; i++) t = TASKS[t].like; return t; };
// Fine-tuning saved with a task's own pick: creativity (temperature), reply length (max tokens), scenes per request.
export function tuning(task) {
  const r = Settings.get('routing', {});
  const out = {};
  for (let t = task, i = 0; t && i < 6; t = TASKS[t]?.like, i++) for (const k of ['temperature', 'maxTokens', 'parts']) if (out[k] == null && r[t]?.[k] != null && r[t][k] !== '') out[k] = +r[t][k];
  return out;
}

// Preferred models per provider/task/mode: [regex against live list, fallback id]
const P = (re, id) => [re, id];
// Speech-catalog models that also make effects and ambience from a description.
const SOUND_MODEL = /seed-audio/;
const PRESETS = {
  openrouter: {
    agent: { best: P(/^anthropic\/claude-fable/, 'anthropic/claude-fable-5.2'), balanced: P(/^anthropic\/claude-sonnet/, 'anthropic/claude-sonnet-5.5'), cheap: P(/^google\/gemini-[\d.]+-flash$/, 'google/gemini-3.8-flash') },
    write: { best: P(/^anthropic\/claude-opus/, 'anthropic/claude-opus-5.5'), balanced: P(/^anthropic\/claude-sonnet/, 'anthropic/claude-sonnet-5.5'), cheap: P(/^deepseek\/deepseek-chat|^google\/gemini-[\d.]+-flash$/, 'deepseek/deepseek-chat') },
    quick: { best: P(/^anthropic\/claude-haiku/, 'anthropic/claude-haiku-5.5'), balanced: P(/flash-lite/, 'google/gemini-3.5-flash-lite'), cheap: P(/flash-lite/, 'google/gemini-3.5-flash-lite') },
    check: { best: P(/^google\/gemini-[\d.]+-flash$/, 'google/gemini-3.8-flash'), balanced: P(/^google\/gemini-[\d.]+-flash$/, 'google/gemini-3.8-flash'), cheap: P(/^google\/gemini-[\d.]+-flash-lite$/, 'google/gemini-3.5-flash-lite') },
    image: { best: P(/^openai\/gpt-image/, 'openai/gpt-image-2'), balanced: P(/^google\/gemini.*flash-image/, 'google/gemini-3.1-flash-image'), cheap: P(/^google\/gemini.*image/, 'google/gemini-3.1-flash-lite-image') },
    video: { best: P(/seedance-[\d.]+$/, 'bytedance/seedance-2.5'), balanced: P(/seedance-[\d.]+-(mini|fast)$/, 'bytedance/seedance-2.0-mini'), cheap: P(/veo-[\d.]+-lite$/, 'google/veo-3.1-lite') },
    voice: { best: P(/gemini-[\d.]+-flash-tts$/, 'google/gemini-3.8-flash-tts'), balanced: P(/gemini-[\d.]+-flash-tts$/, 'google/gemini-3.8-flash-tts'), cheap: P(/gemini-[\d.]+-flash-lite-tts$/, 'google/gemini-3.8-flash-lite-tts') },
    music: { best: P(/lyria-[\d.]+(-pro.*)?$/, 'google/lyria-4'), balanced: P(/lyria-[\d.]+(-pro.*)?$/, 'google/lyria-4'), cheap: P(/lyria-.*clip/, 'google/lyria-3-clip-preview') },
    sfx: { best: P(SOUND_MODEL, 'bytedance-seed/seed-audio-1-5'), balanced: P(SOUND_MODEL, 'bytedance-seed/seed-audio-1-5'), cheap: P(SOUND_MODEL, 'bytedance-seed/seed-audio-1-5') },
  },
  chatgpt: { agent: {}, write: {}, quick: {} },
};
// Order to try when the user hasn't pinned a provider. Cost-first in cheap mode.
const ORDER = {
  best: ['openrouter', 'chatgpt'],
  balanced: ['openrouter', 'chatgpt'],
  cheap: ['chatgpt', 'openrouter'],
};

const cfg = (id) => ({ ...PROVIDERS[id], ...(Settings.get('providers', {})[id] || {}) });
export const keyOf = (id) => Secrets.get('key:' + id);

export async function connected(id) {
  const p = cfg(id);
  if (p.signin) return (await chatgpt.session()).status === 'connected';
  return !!keyOf(id);
}

export async function status() {
  const out = {};
  for (const id of Object.keys(PROVIDERS)) out[id] = { ...cfg(id), connected: await connected(id), hasKey: !!keyOf(id) };
  return out;
}

// Live model lists, per capability, holding only models that the app can call for that kind of work.
const modelCache = new Map();
// OpenRouter catalog variants other than :free are batch-only or retired: never offered, never sent.
const OR_VARIANT = /:(?!free$)[\w-]+$/;
export const cleanModel = (id) => String(id || '').replace(OR_VARIANT, '');
// Maker shown in pickers: OpenRouter names read "Maker: Model"; direct ids are matched by family.
const MAKERS = [[/^(gpt|o\d|chatgpt|dall-e|tts|sora)/i, 'OpenAI'], [/^claude/i, 'Anthropic'], [/^(gemini|gemma|imagen|veo)/i, 'Google'], [/^(llama|meta)/i, 'Meta'], [/^(mistral|mixtral|codestral|pixtral)/i, 'Mistral'], [/^(qwen|wan)/i, 'Alibaba'], [/^deepseek/i, 'DeepSeek']];
function makerOf(id, name) {
  const m = String(name || '').match(/^([^:]{2,40}):\s+(.+)$/);
  if (m) return { maker: m[1].trim(), short: m[2].trim() };
  const slug = String(id).includes('/') ? String(id).split('/')[0] : '';
  const fam = MAKERS.find(([re]) => re.test(String(id).split('/').pop()))?.[1];
  return { maker: fam || (slug ? slug[0].toUpperCase() + slug.slice(1) : 'Other'), short: name || id };
}
const expired = (m) => m.expiration_date && Date.parse(m.expiration_date) < Date.now();

export async function listModels(id, force, cap = 'text') {
  const ck = `${id}:${cap}`, hit = modelCache.get(ck);
  if (hit && !force && Date.now() - hit.at < 36e5) return hit.list;
  const p = cfg(id), key = keyOf(id);
  let list = [];
  if (!p.caps?.includes(cap)) list = [];
  else if (p.signin) list = (await chatgpt.models()).map((m) => ({ id: m.slug, name: m.displayName }));
  else {
    const path = { text: '/models', image: '/images/models', video: '/videos/models', voice: '/models?output_modalities=speech', sfx: '/models?output_modalities=speech', music: '/models?output_modalities=audio' }[cap];
    const r = path ? await jfetch(`${p.base}${path}`, { headers: bearer(key) }) : { data: [] };
    list = (r.data || []).filter((m) => !OR_VARIANT.test(m.id) && !expired(m) && (cap !== 'music' || /lyria|music/i.test(m.id)) && (cap !== 'sfx' || SOUND_MODEL.test(m.id)) && (cap !== 'voice' || !SOUND_MODEL.test(m.id)) && (cap !== 'text' || !m.architecture?.output_modalities || m.architecture.output_modalities.includes('text')))
      .map((m) => ({ id: m.id, name: m.name || m.id, created: m.created, params: m.supported_parameters, durations: m.supported_durations, aspects: m.supported_aspect_ratios, frames: m.supported_frame_images, resolutions: m.supported_resolutions, skus: m.pricing_skus, audio: m.generate_audio, takes: m.architecture?.input_modalities, voices: m.supported_voices }));
  }
  // Grouped by maker, newest first inside each maker.
  list = list.map((m) => ({ ...m, ...makerOf(m.id, m.name) }));
  list.sort((a, b) => a.maker.localeCompare(b.maker) || (b.created || 0) - (a.created || 0) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }));
  modelCache.set(ck, { at: Date.now(), list });
  return list;
}
export const modelInfo = async (id, cap, model) => (await listModels(id, false, cap).catch(() => [])).find((m) => m.id === model);

// Saved picks from older versions may name a :batch variant (keep the model, drop the variant) or a
// connection the app no longer has (drop the pick, keep its tuning, so the task goes back to automatic).
export function cleanRouting(r = {}) {
  const out = { ...r };
  for (const [k, v] of Object.entries(out)) {
    if (!v || typeof v !== 'object') continue;
    const { provider, model, ...rest } = v;
    if (provider && !PROVIDERS[provider]) { if (Object.keys(rest).length) out[k] = rest; else delete out[k]; }
    else if (model) out[k] = { ...v, model: cleanModel(model) };
  }
  return out;
}

// Resolve provider + model for a task: user pin > mode preset (matched against live list) > fallback.
export async function route(task, override = {}) {
  const r = cleanRouting(Settings.get('routing', {}));
  const mode = override.mode || r.mode || 'balanced';
  const like = TASKS[task]?.like;
  if (like && !r[task]?.provider && !override.provider) return route(like, override);
  const pin = { ...(r[task] || {}), ...override };
  const cap = TASKS[task]?.cap || 'text';
  const candidates = pin.provider ? [pin.provider] : ORDER[mode];
  for (const id of candidates) {
    if (!cfg(id).caps?.includes(cap) || !(await connected(id))) continue;
    const rich = await listModels(id, false, cap).catch(() => []);
    const live = rich.map((x) => x.id);
    const newest = (re) => rich.filter((x) => re.test(x.id)).sort((a, b) => (b.created || 0) - (a.created || 0) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }))[0]?.id;
    // A pinned model is used only while the provider still offers it for this task.
    if (pin.model && OR_VARIANT.test(pin.model)) pin.model = cleanModel(pin.model);
    if (pin.provider === id && pin.model && (!live.length || live.includes(pin.model))) return { provider: id, model: pin.model, mode };
    const pre = PRESETS[id]?.[task]?.[mode] || PRESETS[id]?.[rootOf(task)]?.[mode];
    let model = '';
    if (pre) model = live.includes(pre[1]) ? pre[1] : newest(pre[0]) || (live.length ? '' : pre[1]);
    if (!model) model = live[0] || '';
    if (model) return { provider: id, model, mode };
  }
  return null;
}

// ---------------- Text ----------------
const bearer = (k) => (k ? { Authorization: `Bearer ${k}` } : {});
async function jfetch(url, opt = {}) {
  const res = await fetch(url, { ...opt, signal: opt.signal || AbortSignal.timeout(opt.timeout || 180000) });
  const txt = await res.text();
  let body; try { body = JSON.parse(txt); } catch { body = txt; }
  if (!res.ok) {
    const msg = body?.error?.message || body?.error || body?.detail?.message || body?.message || (typeof body === 'string' ? body.slice(0, 200) : res.statusText);
    const e = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg)); e.status = res.status; throw e;
  }
  return body;
}

// messages: [{role:'user'|'assistant'|'tool', content, toolCalls?, toolCallId?, images?:[dataUrl], videos?:[dataUrl]}]
// tools: [{name, description, parameters}] -> { text, toolCalls:[{id,name,args}] }
export async function chat({ task = 'write', provider, model, system, messages, tools, json, signal, maxTokens = 4096 }) {
  const tune = tuning(task);
  if (tune.maxTokens) maxTokens = tune.maxTokens;
  const temperature = tune.temperature;
  const rt = provider ? { provider, model } : await route(task);
  if (!rt) { const e = new Error('Connect ChatGPT or OpenRouter in Settings to use this.'); e.code = 'no_provider'; throw e; }
  rt.model = cleanModel(rt.model);
  const p = cfg(rt.provider), key = keyOf(rt.provider);
  let out;
  try {
    const call = (temp) => p.signin ? chatgptChat(rt.model, { system, messages, tools, signal })
      : openrouterChat(p, key, rt.model, { system, messages, tools, json, signal, maxTokens, temperature: temp });
    // Some models refuse a creativity setting; drop it rather than fail.
    out = await call(temperature).catch((e) => (temperature != null && /temperature/i.test(e.message) ? call(undefined) : Promise.reject(e)));
  } catch (e) { tag(rt, e); }
  Usage.log({ task, provider: rt.provider, model: rt.model, ...out.usage });
  return { ...out, provider: rt.provider, model: rt.model };
}

async function openrouterChat(p, key, model, { system, messages, tools, json, signal, maxTokens, temperature }) {
  const msgs = [];
  if (system) msgs.push({ role: 'system', content: system });
  for (const m of messages) {
    if (m.role === 'tool') msgs.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content });
    else if (m.role === 'assistant') msgs.push({ role: 'assistant', content: m.content || null, ...(m.toolCalls?.length ? { tool_calls: m.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args) } })) } : {}) });
    else msgs.push({ role: 'user', content: m.images?.length || m.videos?.length ? [{ type: 'text', text: m.content }, ...(m.images || []).map((u) => ({ type: 'image_url', image_url: { url: u } })), ...(m.videos || []).map((u) => ({ type: 'video_url', video_url: { url: u } }))] : m.content });
  }
  const body = { model, messages: msgs, max_tokens: maxTokens, usage: { include: true } };
  if (temperature != null) body.temperature = temperature;
  if (tools?.length) body.tools = tools.map((t) => ({ type: 'function', function: t }));
  if (json && !tools?.length) body.response_format = { type: 'json_object' };
  const r = await jfetch(`${p.base}/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...bearer(key), 'X-Title': 'Inkframe Studio' }, body: JSON.stringify(body) });
  const msg = r.choices?.[0]?.message || {};
  return {
    cut: r.choices?.[0]?.finish_reason === 'length',
    text: msg.content || '',
    toolCalls: (msg.tool_calls || []).map((t) => ({ id: t.id, name: t.function.name, args: safeJSON(t.function.arguments) })),
    usage: { tin: r.usage?.prompt_tokens, tout: r.usage?.completion_tokens, cost: r.usage?.cost },
  };
}

// ChatGPT sign-in has no native tool calling: tools are described in the prompt and
// the model answers with a JSON envelope we parse back into tool calls.
async function chatgptChat(model, { system, messages, tools, signal }) {
  let sys = system || '';
  if (tools?.length) sys += `\n\nTOOLS. To act, reply with ONLY JSON: {"calls":[{"name":"tool","args":{...}}]}. When finished, reply with ONLY JSON: {"reply":"text for the user"}.\n` + tools.map((t) => `- ${t.name}: ${t.description} args=${JSON.stringify(t.parameters.properties)}`).join('\n');
  const input = messages.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.role === 'tool' ? `TOOL RESULT ${m.name || ''}: ${m.content}` : m.role === 'assistant' && m.toolCalls?.length ? JSON.stringify({ calls: m.toolCalls.map(({ name, args }) => ({ name, args })) }) : m.content || '',
  }));
  const { text } = await chatgpt.respond({ model, input, instructions: sys, signal });
  if (!tools?.length) return { text, toolCalls: [], usage: {} };
  const j = safeJSON(text.replace(/^```(json)?|```$/g, '').trim());
  if (j?.calls?.length) return { text: '', toolCalls: j.calls.map((c, i) => ({ id: `c${Date.now()}${i}`, name: c.name, args: c.args || {} })), usage: {} };
  return { text: j?.reply ?? text, toolCalls: [], usage: {} };
}

// Name the model in provider errors so a bad pick in Settings is easy to spot.
const tag = (rt, e) => { if (e?.status && !String(e.message).startsWith(rt.model)) e.message = `${rt.model}: ${e.message}`; throw e; };

const safeJSON = (s) => { try { return typeof s === 'string' ? JSON.parse(s || '{}') : s || {}; } catch { const m = String(s).match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : {}; } catch { return {}; } } };
export { safeJSON };

// ---------------- Images ----------------
// refs: [{mime, b64}] reference images for consistency. Returns [{mime, buf}]
export async function image({ task = 'image', prompt, refs = [], aspect = '1:1', transparent, resolution, provider, model, signal }) {
  const rt = provider ? { provider, model } : await route(task);
  if (!rt) throw Object.assign(new Error('Connect OpenRouter in Settings, or copy the prompt to use elsewhere.'), { code: 'no_provider' });
  rt.model = cleanModel(rt.model);
  const p = cfg(rt.provider), key = keyOf(rt.provider);
  let out = [], cost = 0;
  const info = await modelInfo('openrouter', 'image', rt.model);
  const alpha = !!info?.params?.background?.values?.includes?.('transparent');
  // Models without real alpha get a flat white backdrop that the importer keys out.
  if (transparent && !alpha) prompt = prompt.replace(/isolated on a transparent background( \(PNG with alpha channel\))?/g, 'isolated on a flat pure white #FFFFFF background (no checkerboard pattern)');
  // Tell the model what each reference is for, counting only the ones it will receive.
  const explain = (n) => { const notes = refs.slice(0, n).map((x, i) => x.note && `Reference image ${i + 1}: ${x.note}.`).filter(Boolean); if (notes.length) prompt += `\n${notes.join('\n')}`; };
  try {
    const prm = info?.params || {};
    const maxRefs = prm.input_references ? +prm.input_references.max || 0 : info ? 0 : refs.length;
    explain(maxRefs);
    const body = { model: rt.model, prompt, response_format: 'b64_json' };
    if (resolution && prm.resolution?.values?.includes?.(resolution)) body.resolution = resolution;
    const ar = pickAspect(aspect, prm.aspect_ratio?.values); if (ar) body.aspect_ratio = ar;
    if (refs.length && maxRefs) body.input_references = refs.slice(0, maxRefs).map((x) => ({ type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.b64}` } }));
    if (transparent && alpha) Object.assign(body, { background: 'transparent', output_format: 'png' });
    else if (transparent && prm.output_format?.values?.includes?.('png')) body.output_format = 'png';
    const r = await jfetch(`${p.base}/images`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...bearer(key), 'X-Title': 'Inkframe Studio' }, body: JSON.stringify(body) });
    cost = +r.usage?.cost || 0;
    for (const d of r.data || []) out.push(d.b64_json ? { mime: d.media_type || 'image/png', buf: Buffer.from(d.b64_json, 'base64') } : await fetchMedia(d.url));
  } catch (e) { tag(rt, e); }
  if (!out.length) throw new Error('The image service returned no image. Try again or switch model.');
  Usage.log({ task, provider: rt.provider, model: rt.model, cost });
  return { images: out, cost, provider: rt.provider, model: rt.model };
}

// Nearest ratio the model accepts; undefined when the model lists none.
function pickAspect(want, values) {
  if (!Array.isArray(values) || !values.length) return want;
  if (values.includes(want)) return want;
  const r = (x) => { const [a, b] = String(x).split(':').map(Number); return a && b ? a / b : NaN; };
  const t = r(want);
  return values.filter((v) => !isNaN(r(v))).sort((a, b) => Math.abs(Math.log(r(a) / t)) - Math.abs(Math.log(r(b) / t)))[0];
}

async function fetchMedia(url, headers) { const r = await fetch(url, { headers }); if (!r.ok) throw new Error(`Download failed (${r.status})`); return { mime: r.headers.get('content-type') || 'application/octet-stream', buf: Buffer.from(await r.arrayBuffer()) }; }

// ---------------- Video ----------------
// resolution and sound are sent only to models that offer them. Clips are bought at the shortest length that covers the shot.
// last: a picture the clip must arrive at, for models that take one.
export async function video({ task = 'video', prompt, image: still, last, duration = 5, aspect = '16:9', resolution, sound = true, provider, model, signal }) {
  const rt = provider ? { provider, model } : await route(task);
  if (!rt) throw Object.assign(new Error('Connect OpenRouter in Settings to make clips.'), { code: 'no_provider' });
  rt.model = cleanModel(rt.model);
  const key = keyOf(rt.provider);
  const first = still ? `data:${still.mime};base64,${still.b64}` : null;
  let res, cost = 0, seconds;
  try {
    const info = await modelInfo('openrouter', 'video', rt.model);
    seconds = pickSeconds(duration, info?.durations);
    const body = { model: rt.model, prompt, duration: seconds };
    const size = resolution && pickRes(resolution, info?.resolutions); if (size) body.resolution = size;
    if (info?.audio != null) body.generate_audio = !!(sound && info.audio);
    const ar = pickAspect(aspect, info?.aspects); if (ar) body.aspect_ratio = ar;
    if (first && info?.frames?.length !== 0) body.frame_images = [{ type: 'image_url', image_url: { url: first }, frame_type: 'first_frame' }];
    if (body.frame_images && last && info?.frames?.includes('last_frame')) body.frame_images.push({ type: 'image_url', image_url: { url: `data:${last.mime};base64,${last.b64}` }, frame_type: 'last_frame' });
    const h = { 'content-type': 'application/json', ...bearer(key), 'X-Title': 'Inkframe Studio' };
    const q = await jfetch(`${PROVIDERS.openrouter.base}/videos`, { method: 'POST', signal, headers: h, body: JSON.stringify(body) });
    const poll = q.polling_url || `${PROVIDERS.openrouter.base}/videos/${q.id}`;
    for (let i = 0; ; i++) {
      if (i > 720) throw new Error('Timed out waiting for the video');
      await new Promise((r) => setTimeout(r, 5000));
      if (signal?.aborted) throw new Error('Cancelled');
      const s = await jfetch(poll, { headers: bearer(key), signal });
      if (s.status === 'completed') { cost = +s.usage?.cost || 0; res = s.urls?.[0] ? await fetchMedia(s.urls[0]) : await fetchMedia(s.unsigned_urls[0], bearer(key)); break; }
      if (['failed', 'cancelled', 'expired'].includes(s.status)) throw new Error(s.error?.message || s.error || `Video ${s.status}`);
    }
  } catch (e) { tag(rt, e); }
  Usage.log({ task, provider: rt.provider, model: rt.model, cost });
  return { ...res, cost, seconds, provider: rt.provider, model: rt.model };
}

// ---------------- Music & sound effects ----------------
// kind: 'music' | 'sfx' (ambience routes as sfx). seconds: target length.
export async function sound({ kind = 'music', prompt, seconds, instrumental = true, signal }) {
  const task = kind === 'music' ? 'music' : 'sfx';
  const rt = await route(task);
  if (!rt) throw Object.assign(new Error(`Connect OpenRouter in Settings to generate ${task === 'music' ? 'music, or import a track' : 'sound effects, or import a file'}.`), { code: 'no_provider' });
  const key = keyOf(rt.provider);
  let res, cost = 0;
  const len = Math.round(Math.max(1, +seconds || (task === 'music' ? 30 : 3)));
  try {
    if (task === 'music') ({ cost, ...res } = await orMusic(key, rt.model, `${prompt}\n${instrumental ? 'Instrumental, no vocals. ' : ''}About ${len} seconds long.`, signal));
    // These models read the text as a description of the sound, so no voice is sent.
    else res = await orSpeech(key, rt.model, { text: `${kind === 'ambience' ? 'Steady background ambience, even from start to end' : 'One isolated sound effect'}, no speech, no music: ${prompt}\nExactly ${Math.min(120, len)} seconds long.`, signal });
  } catch (e) { tag(rt, e); }
  Usage.log({ task, provider: rt.provider, model: rt.model, cost });
  return { ...res, cost, provider: rt.provider, model: rt.model };
}

// OpenRouter music models answer a streamed chat request with base64 audio in pieces.
async function orMusic(key, model, prompt, signal) {
  const r = await fetch(`${PROVIDERS.openrouter.base}/chat/completions`, { method: 'POST', signal: signal || AbortSignal.timeout(300000), headers: { 'content-type': 'application/json', ...bearer(key), 'X-Title': 'Inkframe Studio' },
    body: JSON.stringify({ model, modalities: ['text', 'audio'], audio: { format: 'mp3' }, stream: true, usage: { include: true }, messages: [{ role: 'user', content: prompt }] }) });
  if (!r.ok) { const b = await r.json().catch(() => ({})); throw Object.assign(new Error(b.error?.message || `Music error ${r.status}`), { status: r.status }); }
  const parts = []; let cost = 0;
  for (const line of (await r.text()).split('\n')) {
    if (!line.startsWith('data: {')) continue;
    const d = safeJSON(line.slice(6));
    if (d.error) throw new Error(d.error.message || 'Music failed');
    const a = d.choices?.[0]?.delta?.audio?.data; if (a) parts.push(Buffer.from(a, 'base64'));
    if (d.usage?.cost) cost = +d.usage.cost;
  }
  const buf = Buffer.concat(parts);
  if (!buf.length) throw new Error('No audio returned');
  return { buf, cost, mime: buf.subarray(0, 4).toString() === 'RIFF' ? 'audio/wav' : 'audio/mpeg' };
}

// OpenRouter speech: MP3 where the model makes it, else raw samples wrapped as WAV.
async function orSpeech(key, model, { text, voice, direction, signal }) {
  const ask = (format) => fetch(`${PROVIDERS.openrouter.base}/audio/speech`, { method: 'POST', signal: signal || AbortSignal.timeout(180000), headers: { 'content-type': 'application/json', ...bearer(key), 'X-Title': 'Inkframe Studio' },
    body: JSON.stringify({ model, input: text, ...(voice ? { voice } : {}), ...(direction ? { instructions: direction } : {}), response_format: format }) });
  const first = /gemini|heygen/.test(model) ? 'pcm' : 'mp3';
  let r = await ask(first);
  if (r.status === 400 && /format/i.test(await r.clone().text())) r = await ask(first === 'mp3' ? 'pcm' : 'mp3');
  if (!r.ok) { const b = await r.json().catch(() => ({})); throw Object.assign(new Error(b.error?.message || `Voice error ${r.status}`), { status: r.status }); }
  const type = r.headers.get('content-type') || '', buf = Buffer.from(await r.arrayBuffer());
  return /pcm|l16/i.test(type) ? { mime: 'audio/wav', buf: wav(buf, +type.match(/rate=(\d+)/)?.[1] || 24000) } : { mime: 'audio/mpeg', buf };
}

// ---------------- Voice ----------------
export async function voices(provider) {
  if (provider === 'openrouter') {
    const rt = await route('voice', { provider });
    return orVoices(rt && await modelInfo('openrouter', 'voice', rt.model));
  }
  return [];
}
const orVoices = (m) => (m?.voices || []).map((v) => (typeof v === 'string' ? { id: v, name: v } : { id: v.id || v.name, name: v.name || v.id }));

// direction: delivery note e.g. "whispering, afraid"
export async function speak({ text, provider, voiceId, direction, signal }) {
  // A voice cast on a connection the app no longer has is recorded on the one it does.
  if (!PROVIDERS[provider]?.caps.includes('voice')) provider = undefined;
  let rt = provider ? { provider } : await route('voice');
  if (!rt) throw Object.assign(new Error('Connect OpenRouter in Settings to record voices.'), { code: 'no_provider' });
  if (!rt.model) rt = { ...rt, ...((await route('voice', { provider: rt.provider })) || {}) };
  const key = keyOf(rt.provider);
  const voice = pickVoice(orVoices(await modelInfo('openrouter', 'voice', rt.model)), voiceId);
  const res = await orSpeech(key, rt.model, { text, voice, direction, signal }).catch((e) => tag(rt, e));
  Usage.log({ task: 'voice', provider: rt.provider, model: rt.model, tin: text.length });
  return { ...res, provider: rt.provider, model: rt.model };
}

// A voice cast on another service or model isn't on this list: give it one of the model's own, always the same
// one, so characters keep separate voices.
function pickVoice(known, id) {
  if (!known.length || known.some((v) => v.id === id)) return id;
  return known[[...String(id || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 0) % known.length].id;
}

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
