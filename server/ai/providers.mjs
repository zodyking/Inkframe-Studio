import { Secrets, Settings, Usage } from '../db.mjs';
import { share } from './host.mjs';
import * as comfy from './comfy.mjs';
import * as chatgpt from './chatgpt.mjs';
import { payer } from '../meter.mjs';
import { pickSeconds, pickRes } from '../../shared/budget.js';

// The two connections, and ComfyUI for people who run it, which is never used unless picked. caps decides which tasks can route to each.
export const PROVIDERS = {
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', caps: ['text', 'image', 'video', 'music', 'sfx'], key: 'https://openrouter.ai/settings/keys' },
  chatgpt: { name: 'ChatGPT', caps: ['text'], signin: true },
  comfyui: { name: 'ComfyUI', caps: ['image', 'video'], local: true },
};

// Every AI task the app runs. group/sub lay out Settings; like: a task with no pick of its own
// follows its parent's choice (and its parent's, up to a root task with presets). sees: works from pictures, which
// ChatGPT sign-in can't read.
export const TASKS = {
  agent: { label: 'Assistant chat', cap: 'text', group: 'Assistant', sub: 'Chat' },
  write: { label: 'All writing', cap: 'text', group: 'Writing', sub: 'Defaults' },
  quick: { label: 'Small helpers', cap: 'text', group: 'Writing', sub: 'Defaults' },
  interview: { label: 'New series interview', cap: 'text', like: 'write', group: 'Writing', sub: 'Story' },
  audit: { label: 'Checking records', cap: 'text', like: 'quick', group: 'Assistant', sub: 'Checks' },
  auditPlot: { label: 'Checking the story', cap: 'text', like: 'check', group: 'Assistant', sub: 'Checks' },
  auditChange: { label: 'Finding what an edit breaks', cap: 'text', like: 'check', group: 'Assistant', sub: 'Checks' },
  storyScript: { label: 'Story script and arcs', cap: 'text', like: 'write', group: 'Writing', sub: 'Story' },
  storyPlan: { label: 'Chapter and episode summaries', cap: 'text', like: 'write', group: 'Writing', sub: 'Story' },
  scriptOutline: { label: 'Scene outline', cap: 'text', like: 'write', group: 'Writing', sub: 'Scripts' },
  scriptScenes: { label: 'Scene writing', cap: 'text', like: 'write', group: 'Writing', sub: 'Scripts', parts: true },
  scriptRevise: { label: 'Revisions and rewrites', cap: 'text', like: 'write', group: 'Writing', sub: 'Scripts' },
  storyboard: { label: 'Manga storyboard', cap: 'text', like: 'write', group: 'Writing', sub: 'Storyboards' },
  shotlist: { label: 'Anime shot list', cap: 'text', like: 'write', group: 'Writing', sub: 'Storyboards' },
  blocking: { label: 'Scene code', cap: 'text', sees: true, like: 'write', group: 'Writing', sub: 'Storyboards' },
  spot: { label: 'Music and sound spotting', cap: 'text', like: 'write', group: 'Writing', sub: 'Storyboards' },
  records: { label: 'Character and wiki fill', cap: 'text', like: 'write', group: 'Writing', sub: 'Records' },
  research: { label: 'Web research', cap: 'text', like: 'records', group: 'Writing', sub: 'Records' },
  worldplan: { label: 'World builder', cap: 'text', like: 'write', group: 'Writing', sub: 'Records' },
  mapread: { label: 'Reading imported maps', cap: 'text', sees: true, like: 'check', group: 'Writing', sub: 'Records' },
  names: { label: 'Name ideas', cap: 'text', like: 'quick', group: 'Writing', sub: 'Records' },
  say: { label: 'Pronunciation', cap: 'text', like: 'quick', group: 'Writing', sub: 'Records' },
  image: { label: 'All images', cap: 'image', group: 'Images', sub: 'Defaults' },
  imageStyle: { label: 'Art style sample', cap: 'image', like: 'image', group: 'Images', sub: 'Defaults' },
  imageChar: { label: 'Character art', cap: 'image', like: 'image', group: 'Images', sub: 'Characters' },
  imageCover: { label: 'Series covers', cap: 'image', like: 'imageChar', group: 'Images', sub: 'Characters' },
  imageItem: { label: 'Items and outfits', cap: 'image', like: 'image', group: 'Images', sub: 'Characters' },
  imageWorld: { label: 'Locations and maps', cap: 'image', like: 'image', group: 'Images', sub: 'World' },
  imagePanel: { label: 'Manga panels', cap: 'image', like: 'image', group: 'Images', sub: 'Production' },
  imageBulk: { label: 'Manga pages (bulk)', cap: 'image', like: 'imagePanel', group: 'Images', sub: 'Production' },
  imageShot: { label: 'Anime stills', cap: 'image', like: 'image', group: 'Images', sub: 'Production' },
  check: { label: 'Checking pictures and clips', cap: 'text', sees: true, group: 'Images', sub: 'Production' },
  video: { label: 'Anime clips', cap: 'video', group: 'Video', sub: 'Clips' },
  videoBulk: { label: 'Anime clips (bulk)', cap: 'video', like: 'video', group: 'Video', sub: 'Clips' },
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

// What automatic picks use: families in order of preference, always at their newest release on sale. A name here is a
// family, not a version, so a new release is picked up the day OpenRouter lists it.
// OpenAI's text families (developers.openai.com model guide, December 2026): Astra for the hardest work, Sol for most
// work, Terra for reading pictures, Luna for small quick jobs. "-pro", "-cyber" and dated variants don't match.
const gpt = (family) => new RegExp(`^(openai/)?gpt-[\\d.]+-${family}$`);
const ASTRA = gpt('astra'), SOL = gpt('sol'), TERRA = gpt('terra'), LUNA = gpt('luna'), GPT = /^(openai\/)?gpt-[\d.]+(-mini)?$/;
// Sunburst is the careful one of OpenAI's two picture models, Flare the quick one.
const SUNBURST = /^openai\/gpt-image-[\d.]+-sunburst$/, FLARE = /^openai\/gpt-image-[\d.]+-flare$/, GPT_IMAGE = /^openai\/gpt-image-[\d.]+$/;
// Only when OpenRouter lists none of OpenAI's.
const LITE = /^google\/gemini-[\d.]+-flash-lite$/, BANANA = /^google\/gemini.*flash-image$/;
// Speech-catalog models that also make effects and ambience from a description.
const SOUND_MODEL = /seed-audio/;
const LYRIA = /lyria-[\d.]+(-pro.*)?$/;
// effort: how long a text model thinks. quality: how finely a picture is drawn.
const pick = (families, extra) => ({ families, ...extra });
const PRESETS = {
  agent: { best: pick([ASTRA, SOL, GPT], { effort: 'medium' }), balanced: pick([SOL, TERRA, GPT], { effort: 'low' }), cheap: pick([LUNA, GPT, LITE], { effort: 'low' }) },
  write: { best: pick([ASTRA, SOL, GPT], { effort: 'medium' }), balanced: pick([SOL, TERRA, GPT], { effort: 'medium' }), cheap: pick([LUNA, GPT, LITE], { effort: 'medium' }) },
  quick: { best: pick([SOL, TERRA, GPT], { effort: 'low' }), balanced: pick([LUNA, GPT, LITE], { effort: 'low' }), cheap: pick([LUNA, GPT, LITE], { effort: 'low' }) },
  check: { best: pick([SOL, TERRA, GPT], { effort: 'low' }), balanced: pick([TERRA, SOL, GPT], { effort: 'low' }), cheap: pick([LUNA, GPT, LITE], { effort: 'low' }) },
  image: { best: pick([SUNBURST, GPT_IMAGE, BANANA], { quality: 'xhigh' }), balanced: pick([SUNBURST, GPT_IMAGE, BANANA], { quality: 'high' }), cheap: pick([FLARE, /^google\/gemini.*lite-image$/, GPT_IMAGE], { quality: 'low' }) },
  video: { best: pick([/seedance-[\d.]+$/]), balanced: pick([/seedance-[\d.]+-flash$/, /seedance-[\d.]+-(mini|fast)$/]), cheap: pick([/veo-[\d.]+-lite$/]) },
  music: { best: pick([LYRIA]), balanced: pick([LYRIA]), cheap: pick([/lyria-.*clip/, LYRIA]) },
  sfx: { best: pick([SOUND_MODEL]), balanced: pick([SOUND_MODEL]), cheap: pick([SOUND_MODEL]) },
};
// While the live list can't be read, the newest one known when this was written.
const KNOWN = new Map([[ASTRA, 'openai/gpt-6.3-astra'], [SOL, 'openai/gpt-6.2-sol'], [TERRA, 'openai/gpt-6.1-terra'], [LUNA, 'openai/gpt-6-luna'], [SUNBURST, 'openai/gpt-image-2.6-sunburst'], [FLARE, 'openai/gpt-image-2.6-flare'], [LYRIA, 'google/lyria-4'], [SOUND_MODEL, 'bytedance-seed/seed-audio-1-5']]);
// OpenAI's models can't watch a clip yet; Google's Flash can.
export const WATCHES = /^google\/gemini-[\d.]+-flash$/;
// Order to try when the user hasn't pinned a provider. Cost-first in cheap mode.
const ORDER = {
  best: ['openrouter', 'chatgpt'],
  balanced: ['openrouter', 'chatgpt'],
  cheap: ['chatgpt', 'openrouter'],
};
// With both connected, balanced lets the ChatGPT plan pay for the writing it can do as well, and keeps OpenRouter's
// credit for pictures, clips and whatever has to look at one.
const orderOf = (mode, cap, sees) => (mode === 'balanced' && cap === 'text' && !sees ? ORDER.cheap : ORDER[mode] || ORDER.balanced);

const cfg = (id) => ({ ...PROVIDERS[id], ...(Settings.get('providers', {})[id] || {}) });
export const keyOf = (id) => Secrets.get('key:' + id);

export async function connected(id) {
  const p = cfg(id);
  if (p.local) return comfy.connected();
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
  if (PROVIDERS[id]?.local) return comfy.models(cap);
  const ck = `${id}:${cap}`, hit = modelCache.get(ck);
  if (hit && !force && Date.now() - hit.at < 36e5) return hit.list;
  const p = cfg(id), key = keyOf(id);
  let list = [];
  if (!p.caps?.includes(cap)) list = [];
  else if (p.signin) list = (await chatgpt.models()).map((m) => ({ id: m.slug, name: m.displayName }));
  else {
    const path = { text: '/models', image: '/images/models', video: '/videos/models', sfx: '/models?output_modalities=speech', music: '/models?output_modalities=audio' }[cap];
    const r = path ? await jfetch(`${p.base}${path}`, { headers: bearer(key) }) : { data: [] };
    list = (r.data || []).filter((m) => !OR_VARIANT.test(m.id) && !expired(m) && (cap !== 'music' || /lyria|music/i.test(m.id)) && (cap !== 'sfx' || SOUND_MODEL.test(m.id)) && (cap !== 'text' || !m.architecture?.output_modalities || m.architecture.output_modalities.includes('text')))
      .map((m) => ({ id: m.id, name: m.name || m.id, created: m.created, params: m.supported_parameters, durations: m.supported_durations, aspects: m.supported_aspect_ratios, frames: m.supported_frame_images, resolutions: m.supported_resolutions, skus: m.pricing_skus, tasks: m.supported_tasks, audio: m.generate_audio, takes: m.architecture?.input_modalities, voices: m.supported_voices }));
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

export const newest = (list, re) => list.filter((x) => re.test(x.id)).sort((a, b) => (b.created || 0) - (a.created || 0) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }))[0]?.id;

// Resolve provider + model for a task: the user's own pick, else the newest of the families this quality level uses.
// An automatic pick also says how hard to think (effort) or how finely to draw (quality); the user's own pick runs as its maker set it.
export async function route(task, override = {}, sees = false) {
  const r = cleanRouting(Settings.get('routing', {}));
  const mode = override.mode || r.mode || 'balanced';
  const like = TASKS[task]?.like;
  sees ||= !!TASKS[task]?.sees;
  if (like && !r[task]?.provider && !override.provider) return route(like, override, sees);
  const pin = { ...(r[task] || {}), ...override };
  const cap = TASKS[task]?.cap || 'text';
  const candidates = pin.provider ? [pin.provider] : orderOf(mode, cap, sees);
  for (const id of candidates) {
    if (!cfg(id).caps?.includes(cap) || !(await connected(id))) continue;
    const rich = await listModels(id, false, cap).catch(() => []);
    const live = rich.map((x) => x.id);
    // A pinned model is used only while the provider still offers it for this task.
    if (pin.model && OR_VARIANT.test(pin.model)) pin.model = cleanModel(pin.model);
    if (pin.provider === id && pin.model && (!live.length || live.includes(pin.model))) return { provider: id, model: pin.model, mode };
    const { families = [], ...how } = PRESETS[rootOf(task)]?.[mode] || {};
    const known = live.length ? '' : KNOWN.get(families[0]) || '';
    const model = families.map((re) => newest(rich, re)).find(Boolean) || live[0] || (id === 'chatgpt' ? known.replace('openai/', '') : known);
    if (model) return { provider: id, model, mode, ...how };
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

// Whether the user chose who does this task, on it or on one it follows.
const picked = (task) => { const r = cleanRouting(Settings.get('routing', {})); for (let t = task, i = 0; t && i < 6; t = TASKS[t]?.like, i++) if (r[t]?.provider) return true; return false; };
const spentPlan = (e) => e?.status === 429 || /usage_limit_exceeded/.test(e?.code || '');

// messages: [{role:'user'|'assistant'|'tool', content, toolCalls?, toolCallId?, images?:[dataUrl], videos?:[dataUrl]}]
// tools: [{name, description, parameters}] -> { text, toolCalls:[{id,name,args}] }
export async function chat({ task = 'write', provider, model, effort, system, messages, tools, json, signal, maxTokens = 4096 }) {
  const tune = tuning(task);
  if (tune.maxTokens) maxTokens = tune.maxTokens;
  const temperature = tune.temperature;
  const auto = !provider && !picked(task), looks = messages.some((m) => m.images?.length || m.videos?.length);
  const rt = provider ? { provider, model, effort } : await route(task, {}, looks);
  if (!rt) { const e = new Error('Connect ChatGPT or OpenRouter in Settings to use this.'); e.code = 'no_provider'; throw e; }
  rt.model = cleanModel(rt.model);
  const p = cfg(rt.provider), key = keyOf(rt.provider);
  let out;
  try {
    const thinks = !p.signin && !!(await modelInfo(rt.provider, 'text', rt.model))?.params?.includes?.('reasoning');
    const call = (temp) => p.signin ? chatgptChat(rt.model, { system, messages, tools, signal })
      : openrouterChat(p, key, rt.model, { system, messages, tools, json, signal, maxTokens, temperature: temp, effort: thinks ? rt.effort : undefined, thinks });
    // Some models refuse a creativity setting; drop it rather than fail.
    out = await call(temperature).catch((e) => (temperature != null && /temperature/i.test(e.message) ? call(undefined) : Promise.reject(e)));
  } catch (e) {
    // The plan is used up for now: OpenRouter carries on, unless the task was given to ChatGPT on purpose.
    const next = auto && rt.provider === 'chatgpt' && !signal?.aborted && spentPlan(e) && (await route(task, { provider: 'openrouter' }));
    if (next) return chat({ task, provider: next.provider, model: next.model, effort: next.effort, system, messages, tools, json, signal, maxTokens });
    tag(rt, e);
  }
  Usage.log({ task, provider: rt.provider, model: rt.model, ...out.usage });
  return { ...out, provider: rt.provider, model: rt.model };
}

async function openrouterChat(p, key, model, { system, messages, tools, json, signal, maxTokens, temperature, effort, thinks }) {
  const msgs = [];
  if (system) msgs.push({ role: 'system', content: system });
  for (const m of messages) {
    if (m.role === 'tool') msgs.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content });
    else if (m.role === 'assistant') msgs.push({ role: 'assistant', content: m.content || null, ...(m.toolCalls?.length ? { tool_calls: m.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args) } })) } : {}) });
    else msgs.push({ role: 'user', content: m.images?.length || m.videos?.length ? [{ type: 'text', text: m.content }, ...(m.images || []).map((u) => ({ type: 'image_url', image_url: { url: u } })), ...(m.videos || []).map((u) => ({ type: 'video_url', video_url: { url: u } }))] : m.content });
  }
  // Thinking counts against max_tokens, so OpenAI's models get room for it on top of the reply.
  const room = thinks && /^openai\//.test(model) ? (effort === 'low' ? 4000 : 12000) : 0;
  const body = { model, messages: msgs, max_tokens: maxTokens + room };
  if (effort) body.reasoning = { effort };
  if (temperature != null) body.temperature = temperature;
  if (tools?.length) body.tools = tools.map((t) => ({ type: 'function', function: t }));
  if (json && !tools?.length) {
    body.response_format = { type: 'json_object' };
    // OpenAI refuses this format unless the word is somewhere in the messages.
    if (!/json/i.test(JSON.stringify([system, messages.map((m) => m.content)]))) body.messages = [{ role: 'system', content: `${system || ''}\nReply with JSON only.`.trim() }, ...msgs.filter((m) => m.role !== 'system')];
  }
  const send = () => jfetch(`${p.base}/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...bearer(key), 'X-Title': 'Inkframe Studio' }, body: JSON.stringify(body) });
  // Near the end of the credit OpenRouter refuses the longest possible reply. The room for thinking can shrink; the reply can't.
  const r = await send().catch((e) => { const can = e.status === 402 && +e.message.match(/afford (\d+)/)?.[1]; if (!(can >= maxTokens && can < body.max_tokens)) throw e; body.max_tokens = can; return send(); });
  const msg = r.choices?.[0]?.message || {};
  return {
    cut: r.choices?.[0]?.finish_reason === 'length',
    text: msg.content || '',
    toolCalls: (msg.tool_calls || []).map((t) => ({ id: t.id, name: t.function.name, args: safeJSON(t.function.arguments) })),
    usage: tokens(r.usage),
  };
}

// Search through OpenRouter, for when the free engines turn the app away. Empty when it is not connected.
export async function webSearch(query, signal) {
  const rt = await route('quick', { provider: 'openrouter' }); if (!rt) return [];
  const r = await jfetch(`${cfg('openrouter').base}/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...bearer(keyOf('openrouter')), 'X-Title': 'Inkframe Studio' },
    body: JSON.stringify({ model: rt.model, max_tokens: 300 + (/^openai\//.test(rt.model) ? 2000 : 0), ...(rt.effort ? { reasoning: { effort: rt.effort } } : {}), plugins: [{ id: 'web', engine: 'parallel', mode: 'turbo', max_results: 6 }], messages: [{ role: 'user', content: query }] }) });
  Usage.log({ task: 'research', provider: 'openrouter', model: rt.model, ...tokens(r.usage) });
  return (r.choices?.[0]?.message?.annotations || []).map((x) => x.url_citation).filter((x) => x?.url).map((x) => ({ title: x.title || x.url, url: x.url, text: x.content || '' }));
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

const tokens = (u) => ({ tin: u?.prompt_tokens, tout: u?.completion_tokens, cached: u?.prompt_tokens_details?.cached_tokens, cost: +u?.cost || 0 });

// Name the model in provider errors so a bad pick in Settings is easy to spot.
const tag = (rt, e) => {
  if (rt.provider === 'openrouter' && (e?.status === 402 || (e?.status === 403 && /limit/i.test(e.message)))) throw Object.assign(new Error(e.status === 402 ? 'No OpenRouter credits left' : 'This OpenRouter key has reached its spending limit'), { status: e.status, code: 'no_credit' });
  if (e?.status && !String(e.message).startsWith(rt.model)) e.message = `${rt.model}: ${e.message}`;
  throw e;
};

const safeJSON = (s) => { try { return typeof s === 'string' ? JSON.parse(s || '{}') : s || {}; } catch { const m = String(s).match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : {}; } catch { return {}; } } };
export { safeJSON };

// ---------------- Images ----------------
// refs: [{mime, b64}] reference images for consistency. Returns [{mime, buf}]
export async function image({ task = 'image', prompt, refs = [], aspect = '1:1', transparent, plain = 'flat pure white #FFFFFF background', resolution, provider, model, quality, signal }) {
  const rt = provider ? { provider, model, quality } : await route(task);
  if (!rt) throw Object.assign(new Error('Connect OpenRouter in Settings, or copy the prompt to use elsewhere.'), { code: 'no_provider' });
  rt.model = cleanModel(rt.model);
  const p = cfg(rt.provider), key = keyOf(rt.provider);
  let out = [], use = {}, drawn;
  const info = await modelInfo('openrouter', 'image', rt.model);
  const alpha = !!info?.params?.background?.values?.includes?.('transparent');
  // Models without real alpha get a flat white backdrop that the importer keys out.
  if (transparent && !alpha) prompt = prompt.replace(/isolated on a transparent background( \(PNG with alpha channel\))?/g, `isolated on a ${plain} (no checkerboard pattern)`);
  if (rt.provider === 'comfyui') {
    const layout = refs.find((x) => x.layout), images = await comfy.run(rt.model, { prompt, layout, depth: layout?.depth?.(), references: refs.filter((x) => x !== layout), aspect }, signal);
    Usage.log({ task, provider: rt.provider, model: rt.model, cost: 0 });
    return { images, cost: 0, provider: rt.provider, model: rt.model };
  }
  // Tell the model what each reference is for, counting only the ones it will receive.
  const explain = (n) => { const notes = refs.slice(0, n).map((x, i) => x.note && `Reference image ${i + 1}: ${x.note}.`).filter(Boolean); if (notes.length) prompt += `\n${notes.join('\n')}`; };
  try {
    const prm = info?.params || {};
    const maxRefs = prm.input_references ? +prm.input_references.max || 0 : info ? 0 : refs.length;
    explain(maxRefs);
    const body = { model: rt.model, prompt, response_format: 'b64_json' };
    if (resolution && prm.resolution?.values?.includes?.(resolution)) body.resolution = resolution;
    const ar = pickAspect(aspect, prm.aspect_ratio?.values); if (ar) body.aspect_ratio = ar;
    drawn = rt.quality && pickQuality(rt.quality, prm.quality?.values); if (drawn) body.quality = drawn;
    // OpenAI's models have no 2K setting but take a size in pixels, which stands in for the ratio.
    const px = resolution === '2K' && !body.resolution && takesSize(rt.model) && bigSize(aspect); if (px) { body.size = px; delete body.aspect_ratio; }
    if (refs.length && maxRefs) body.input_references = refs.slice(0, maxRefs).map((x) => ({ type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.b64}` } }));
    if (transparent && alpha) Object.assign(body, { background: 'transparent', output_format: 'png' });
    else if (transparent && prm.output_format?.values?.includes?.('png')) body.output_format = 'png';
    const send = () => jfetch(`${p.base}/images`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...bearer(key), 'X-Title': 'Inkframe Studio' }, body: JSON.stringify(body) });
    const r = await send().catch((e) => { if (!px || e.status !== 400) throw e; delete body.size; if (ar) body.aspect_ratio = ar; return send(); });
    use = tokens(r.usage);
    for (const d of r.data || []) out.push(d.b64_json ? { mime: d.media_type || 'image/png', buf: Buffer.from(d.b64_json, 'base64') } : await fetchMedia(d.url));
  } catch (e) { tag(rt, e); }
  Usage.log({ task, provider: rt.provider, model: rt.model, ...use });
  if (!out.length) throw new Error('The image service returned no image. Try again or switch model.');
  return { images: out, cost: use.cost, quality: drawn || undefined, provider: rt.provider, model: rt.model };
}

export const takesSize = (id) => /^openai\/gpt-image-(2|[3-9])/.test(id);
// About 2560x1440 pixels in any shape, on the 16-pixel steps OpenAI asks for.
function bigSize(aspect) { const [a, b] = String(aspect).split(':').map(Number), r = a && b ? a / b : 1, at = (x) => Math.round(x / 16) * 16; return `${at(Math.sqrt(3686400 * r))}x${at(Math.sqrt(3686400 / r))}`; }
// The finest the model offers that is no finer than asked for.
const FINE = ['low', 'medium', 'high', 'xhigh', 'max'];
const pickQuality = (want, values) => (Array.isArray(values) ? FINE.slice(0, FINE.indexOf(want) + 1).findLast((q) => values.includes(q)) : undefined);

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
// refs without a still or a guide: pictures of who and what is in the clip. tag: how the prompt points at one.
// guide: a film to take the movement from, with refs: pictures of how it looks (the first is the opening frame). Only for models that follow one.
export async function video({ task = 'video', prompt, image: still, last, guide, refs = [], tag: point, duration = 5, aspect = '16:9', resolution, sound = true, provider, model, signal }) {
  const rt = provider ? { provider, model } : await route(task);
  if (!rt) throw Object.assign(new Error('Connect OpenRouter in Settings to make clips.'), { code: 'no_provider' });
  rt.model = cleanModel(rt.model);
  const key = keyOf(rt.provider);
  if (rt.provider === 'comfyui') {
    const [r] = await comfy.run(rt.model, { prompt, start: still || refs[0], film: guide, references: still ? refs : refs.slice(1), aspect, seconds: duration }, signal);
    Usage.log({ task, provider: rt.provider, model: rt.model, cost: 0 });
    return { ...r, cost: 0, seconds: duration, provider: rt.provider, model: rt.model };
  }
  const first = still ? `data:${still.mime};base64,${still.b64}` : null;
  let res, cost = 0, seconds, link;
  try {
    const info = await modelInfo('openrouter', 'video', rt.model);
    seconds = pickSeconds(duration, info?.durations);
    const body = { model: rt.model, prompt, duration: seconds };
    const size = resolution && pickRes(resolution, info?.resolutions); if (size) body.resolution = size;
    if (info?.audio != null) body.generate_audio = !!(sound && info.audio);
    const ar = pickAspect(aspect, info?.aspects); if (ar) body.aspect_ratio = ar;
    const inline = (x) => `data:${x.mime};base64,${x.b64}`;
    // Frame pictures would turn it into a plain picture-to-video job, so with a film everything goes in as a reference.
    if (guide?.link) link = await share(guide.buf, guide.mime);
    const plain = !guide && !first && refs.length > 0;
    if (guide || plain) { const notes = refs.map((x, i) => x.note && `${point ? `${point}${i + 1}` : `Reference image ${i + 1}`}: ${x.note}.`).filter(Boolean); body.prompt = notes.length ? `${prompt}\n${notes.join('\n')}` : prompt; }
    if (plain) { if (info?.tasks?.includes('generate')) body.task = 'generate'; body.input_references = refs.map((x) => ({ type: 'image_url', image_url: { url: inline(x) } })); }
    if (guide) { if (!guide.link || info?.tasks?.includes('generate')) body.task = 'generate'; body.input_references = [{ type: 'video_url', video_url: { url: link?.url || `data:${guide.mime};base64,${guide.buf.toString('base64')}` } }, ...refs.map((x) => ({ type: 'image_url', image_url: { url: inline(x) } }))]; }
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
      if (['failed', 'cancelled', 'expired'].includes(s.status)) throw Object.assign(new Error(s.error?.message || s.error || `Video ${s.status}`), { refused: s.status === 'failed' });
    }
  } catch (e) { if (e.code === 'no_link') throw e; tag(rt, e); } finally { link?.done(); }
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
  let res, cost = 0, gen;
  const len = Math.round(Math.max(1, +seconds || (task === 'music' ? 30 : 3)));
  try {
    if (task === 'music') ({ cost, ...res } = await orMusic(key, rt.model, `${prompt}\n${instrumental ? 'Instrumental, no vocals. ' : ''}About ${len} seconds long.`, signal));
    // These models read the text as a description of the sound, so no voice is sent.
    else ({ gen, ...res } = await orSpeech(key, rt.model, { text: `${kind === 'ambience' ? 'Steady background ambience, even from start to end' : 'One isolated sound effect'}, no speech, no music: ${prompt}\nExactly ${Math.min(120, len)} seconds long.`, signal }));
  } catch (e) { tag(rt, e); }
  const row = Usage.log({ task, provider: rt.provider, model: rt.model, cost });
  if (!cost && gen) priceLater(row, gen, key);
  return { ...res, cost, provider: rt.provider, model: rt.model };
}
// Speech answers with the sound alone. Its price can be looked up a moment later.
function priceLater(row, gen, key, waits = [3e3, 20e3, 90e3]) {
  const to = payer();
  setTimeout(async () => {
    const d = await jfetch(`${cfg('openrouter').base}/generation?id=${encodeURIComponent(gen)}`, { headers: bearer(key), timeout: 20e3 }).catch(() => null);
    if (+d?.data?.total_cost > 0) Usage.price(row, +d.data.total_cost, to); else if (waits.length > 1) priceLater(row, gen, key, waits.slice(1));
  }, waits[0]).unref();
}

// OpenRouter music models answer a streamed chat request with base64 audio in pieces.
async function orMusic(key, model, prompt, signal) {
  const r = await fetch(`${PROVIDERS.openrouter.base}/chat/completions`, { method: 'POST', signal: signal || AbortSignal.timeout(300000), headers: { 'content-type': 'application/json', ...bearer(key), 'X-Title': 'Inkframe Studio' },
    body: JSON.stringify({ model, modalities: ['text', 'audio'], audio: { format: 'mp3' }, stream: true, messages: [{ role: 'user', content: prompt }] }) });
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
  const gen = r.headers.get('x-generation-id') || '', type = r.headers.get('content-type') || '', buf = Buffer.from(await r.arrayBuffer());
  return /pcm|l16/i.test(type) ? { gen, mime: 'audio/wav', buf: wav(buf, +type.match(/rate=(\d+)/)?.[1] || 24000) } : { gen, mime: 'audio/mpeg', buf };
}

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
