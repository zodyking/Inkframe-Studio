import { Secrets, Settings, Usage } from '../db.mjs';
import * as chatgpt from './chatgpt.mjs';
import { pickSeconds, pickRes } from '../../shared/budget.js';

// Catalog. kind decides the wire protocol; caps decides which tasks can route here.
export const PROVIDERS = {
  openrouter: { name: 'OpenRouter', kind: 'openai', base: 'https://openrouter.ai/api/v1', caps: ['text', 'image', 'video', 'voice', 'music'], key: 'https://openrouter.ai/settings/keys' },
  anthropic: { name: 'Anthropic', kind: 'anthropic', base: 'https://api.anthropic.com/v1', caps: ['text'], key: 'https://console.anthropic.com/settings/keys' },
  openai: { name: 'OpenAI', kind: 'openai', base: 'https://api.openai.com/v1', caps: ['text', 'image', 'voice'], key: 'https://platform.openai.com/api-keys' },
  chatgpt: { name: 'ChatGPT', kind: 'chatgpt', caps: ['text'], signin: true },
  gemini: { name: 'Google Gemini', kind: 'openai', base: 'https://generativelanguage.googleapis.com/v1beta/openai', native: 'https://generativelanguage.googleapis.com/v1beta', caps: ['text', 'image', 'voice'], key: 'https://aistudio.google.com/apikey' },
  elevenlabs: { name: 'ElevenLabs', kind: 'elevenlabs', base: 'https://api.elevenlabs.io/v1', caps: ['voice', 'music', 'sfx'], key: 'https://elevenlabs.io/app/settings/api-keys' },
  fal: { name: 'fal', kind: 'fal', base: 'https://queue.fal.run', caps: ['image', 'video', 'music', 'sfx'], key: 'https://fal.ai/dashboard/keys' },
  ollama: { name: 'Ollama', kind: 'openai', base: 'http://127.0.0.1:11434/v1', caps: ['text'], local: true },
  lmstudio: { name: 'LM Studio', kind: 'openai', base: 'http://127.0.0.1:1234/v1', caps: ['text'], local: true },
  comfyui: { name: 'ComfyUI', kind: 'comfy', base: 'http://127.0.0.1:8188', caps: ['image'], local: true },
  custom: { name: 'Custom (OpenAI-compatible)', kind: 'openai', base: '', caps: ['text'], custom: true },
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
const PRESETS = {
  anthropic: {
    agent: { best: P(/^claude-fable/, 'claude-fable-5-2'), balanced: P(/^claude-sonnet/, 'claude-sonnet-5-5'), cheap: P(/^claude-haiku/, 'claude-haiku-5-5') },
    write: { best: P(/^claude-opus/, 'claude-opus-5-5'), balanced: P(/^claude-sonnet/, 'claude-sonnet-5-5'), cheap: P(/^claude-haiku/, 'claude-haiku-5-5') },
    quick: { best: P(/^claude-haiku/, 'claude-haiku-5-5'), balanced: P(/^claude-haiku/, 'claude-haiku-5-5'), cheap: P(/^claude-haiku/, 'claude-haiku-5-5') },
  },
  openrouter: {
    agent: { best: P(/^anthropic\/claude-fable/, 'anthropic/claude-fable-5.2'), balanced: P(/^anthropic\/claude-sonnet/, 'anthropic/claude-sonnet-5.5'), cheap: P(/^google\/gemini-[\d.]+-flash$/, 'google/gemini-3.8-flash') },
    write: { best: P(/^anthropic\/claude-opus/, 'anthropic/claude-opus-5.5'), balanced: P(/^anthropic\/claude-sonnet/, 'anthropic/claude-sonnet-5.5'), cheap: P(/^deepseek\/deepseek-chat|^google\/gemini-[\d.]+-flash$/, 'deepseek/deepseek-chat') },
    quick: { best: P(/^anthropic\/claude-haiku/, 'anthropic/claude-haiku-5.5'), balanced: P(/flash-lite/, 'google/gemini-3.5-flash-lite'), cheap: P(/flash-lite/, 'google/gemini-3.5-flash-lite') },
    image: { best: P(/^openai\/gpt-image/, 'openai/gpt-image-2'), balanced: P(/^google\/gemini.*flash-image/, 'google/gemini-3.1-flash-image'), cheap: P(/^google\/gemini.*image/, 'google/gemini-3.1-flash-lite-image') },
    video: { best: P(/seedance-[\d.]+$/, 'bytedance/seedance-2.5'), balanced: P(/seedance-[\d.]+-(mini|fast)$/, 'bytedance/seedance-2.0-mini'), cheap: P(/veo-[\d.]+-lite$/, 'google/veo-3.1-lite') },
    voice: { best: P(/gemini-[\d.]+-flash-tts$/, 'google/gemini-3.8-flash-tts'), balanced: P(/gemini-[\d.]+-flash-tts$/, 'google/gemini-3.8-flash-tts'), cheap: P(/gemini-[\d.]+-flash-lite-tts$/, 'google/gemini-3.8-flash-lite-tts') },
    music: { best: P(/lyria-[\d.]+(-pro.*)?$/, 'google/lyria-4'), balanced: P(/lyria-[\d.]+(-pro.*)?$/, 'google/lyria-4'), cheap: P(/lyria-.*clip/, 'google/lyria-3-clip-preview') },
  },
  openai: {
    agent: { best: P(/^gpt-6\.\d+-astra$/, 'gpt-6.3-astra'), balanced: P(/^gpt-6-luna$/, 'gpt-6-luna'), cheap: P(/^gpt-6-luna$/, 'gpt-6-luna') },
    write: { best: P(/^gpt-6\.\d+-astra$/, 'gpt-6.3-astra'), balanced: P(/^gpt-6-luna$/, 'gpt-6-luna'), cheap: P(/^gpt-6-luna$/, 'gpt-6-luna') },
    quick: { best: P(/^gpt-6-luna$/, 'gpt-6-luna'), balanced: P(/^gpt-6-luna$/, 'gpt-6-luna'), cheap: P(/^gpt-6-luna$/, 'gpt-6-luna') },
    image: { best: P(/^gpt-image-[\d.]+-sunburst$/, 'gpt-image-2.6-sunburst'), balanced: P(/^gpt-image-[\d.]+-flare$/, 'gpt-image-2.6-flare'), cheap: P(/^gpt-image-[\d.]+-flare$/, 'gpt-image-2.6-flare') },
    voice: { best: P(/tts/, 'gpt-4o-mini-tts'), balanced: P(/tts/, 'gpt-4o-mini-tts'), cheap: P(/tts/, 'gpt-4o-mini-tts') },
  },
  gemini: {
    agent: { best: P(/^gemini-4/, 'gemini-4-argon'), balanced: P(/^gemini-[\d.]+-flash$/, 'gemini-3.8-flash'), cheap: P(/flash-lite$/, 'gemini-3.5-flash-lite') },
    write: { best: P(/^gemini-4/, 'gemini-4-argon'), balanced: P(/^gemini-[\d.]+-flash$/, 'gemini-3.8-flash'), cheap: P(/flash-lite$/, 'gemini-3.5-flash-lite') },
    quick: { best: P(/^gemini-[\d.]+-flash$/, 'gemini-3.8-flash'), balanced: P(/flash-lite$/, 'gemini-3.5-flash-lite'), cheap: P(/flash-lite$/, 'gemini-3.5-flash-lite') },
    image: { best: P(/nano-banana|image/, 'gemini-nano-banana-2.1'), balanced: P(/nano-banana|image/, 'gemini-nano-banana-2.1'), cheap: P(/nano-banana|image/, 'gemini-nano-banana-2.1') },
    voice: { best: P(/flash-tts$/, 'gemini-3.8-flash-tts'), balanced: P(/lite-tts$/, 'gemini-3.8-flash-lite-tts'), cheap: P(/lite-tts$/, 'gemini-3.8-flash-lite-tts') },
  },
  chatgpt: { agent: {}, write: {}, quick: {} },
  elevenlabs: {
    voice: { best: P(/^eleven_v\d$/, 'eleven_v3'), balanced: P(/multilingual_v2/, 'eleven_multilingual_v2'), cheap: P(/flash_v2_5/, 'eleven_flash_v2_5') },
    music: { best: P(/^music_v2_5$/, 'music_v2_5'), balanced: P(/^music_v2$/, 'music_v2'), cheap: P(/^music_v1$/, 'music_v1') },
    sfx: { best: P(/^eleven_text_to_sound/, 'eleven_text_to_sound_v2'), balanced: P(/^eleven_text_to_sound/, 'eleven_text_to_sound_v2'), cheap: P(/^eleven_text_to_sound/, 'eleven_text_to_sound_v2') },
  },
  fal: {
    image: { best: P(/flux.*pro/, 'fal-ai/flux-pro/kontext'), balanced: P(/flux.*dev/, 'fal-ai/flux/dev'), cheap: P(/schnell/, 'fal-ai/flux/schnell') },
    video: { best: P(/kling.*master|veo/, 'fal-ai/kling-video/v2.1/master/image-to-video'), balanced: P(/kling/, 'fal-ai/kling-video/v2.1/standard/image-to-video'), cheap: P(/wan|ltx/, 'fal-ai/wan-i2v') },
    music: { best: P(/stable-audio/, 'fal-ai/stable-audio'), balanced: P(/stable-audio/, 'fal-ai/stable-audio'), cheap: P(/stable-audio/, 'fal-ai/stable-audio') },
    sfx: { best: P(/stable-audio/, 'fal-ai/stable-audio'), balanced: P(/stable-audio/, 'fal-ai/stable-audio'), cheap: P(/stable-audio/, 'fal-ai/stable-audio') },
  },
};
// Order to try when the user hasn't pinned a provider. Cost-first in cheap mode.
const ORDER = {
  best: ['anthropic', 'openrouter', 'openai', 'chatgpt', 'gemini', 'elevenlabs', 'fal', 'custom', 'ollama', 'lmstudio', 'comfyui'],
  balanced: ['openrouter', 'anthropic', 'chatgpt', 'gemini', 'openai', 'elevenlabs', 'fal', 'custom', 'ollama', 'lmstudio', 'comfyui'],
  cheap: ['ollama', 'lmstudio', 'chatgpt', 'openrouter', 'gemini', 'openai', 'anthropic', 'fal', 'elevenlabs', 'custom', 'comfyui'],
};

const cfg = (id) => ({ ...PROVIDERS[id], ...(Settings.get('providers', {})[id] || {}) });
export const keyOf = (id) => Secrets.get('key:' + id);

export async function connected(id) {
  const p = cfg(id);
  if (p.signin) return (await chatgpt.session()).status === 'connected';
  if (p.local) return !!p.enabled;
  if (p.custom) return !!p.base && !!p.enabled;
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
const MAKERS = [[/^(gpt|o\d|chatgpt|dall-e|tts|sora)/i, 'OpenAI'], [/^claude/i, 'Anthropic'], [/^(gemini|gemma|imagen|veo)/i, 'Google'], [/^(llama|meta)/i, 'Meta'], [/^(mistral|mixtral|codestral|pixtral)/i, 'Mistral'], [/^(qwen|wan)/i, 'Alibaba'], [/^deepseek/i, 'DeepSeek'], [/^(eleven|music_|eleven_)/i, 'ElevenLabs'], [/^fal-ai\//i, 'fal']];
function makerOf(id, name) {
  const m = String(name || '').match(/^([^:]{2,40}):\s+(.+)$/);
  if (m) return { maker: m[1].trim(), short: m[2].trim() };
  const slug = String(id).includes('/') ? String(id).split('/')[0] : '';
  const fam = MAKERS.find(([re]) => re.test(String(id).split('/').pop()))?.[1];
  return { maker: fam || (slug ? slug[0].toUpperCase() + slug.slice(1) : 'Other'), short: name || id };
}
const expired = (m) => m.expiration_date && Date.parse(m.expiration_date) < Date.now();
const OPENAI_CAP = {
  text: (id) => /^(gpt-|o\d|chatgpt-)/.test(id) && !/image|tts|audio|realtime|transcribe|search|embedding|moderation|instruct|codex|deep-research|-pro\b|sora/.test(id),
  image: (id) => /^(gpt-image|chatgpt-image|dall-e)/.test(id),
  voice: (id) => /tts/.test(id),
};
const GEMINI_CAP = {
  text: (id, m) => m.supportedGenerationMethods?.includes('generateContent') && /^gemini/.test(id) && !/image|tts|embedding|live|native-audio|robotics|computer-use/.test(id),
  image: (id) => /image|nano-banana/.test(id) && !/imagen/.test(id),
  voice: (id) => /tts/.test(id),
};
const presetList = (id, cap) => [...new Set(Object.entries(PRESETS[id] || {}).filter(([t]) => (TASKS[t]?.cap || t) === cap).flatMap(([, t]) => Object.values(t).map(([, f]) => f)))].map((f) => ({ id: f, name: f }));

export async function listModels(id, force, cap = 'text') {
  const ck = `${id}:${cap}`, hit = modelCache.get(ck);
  if (hit && !force && Date.now() - hit.at < 36e5) return hit.list;
  const p = cfg(id), key = keyOf(id);
  let list = [];
  if (!p.caps?.includes(cap)) list = [];
  else if (p.kind === 'chatgpt') list = (await chatgpt.models()).map((m) => ({ id: m.slug, name: m.displayName }));
  else if (p.kind === 'anthropic') {
    const r = await jfetch(`${p.base}/models?limit=100`, { headers: anthHeaders(key) });
    list = r.data.map((m) => ({ id: m.id, name: m.display_name || m.id }));
  } else if (p.kind === 'elevenlabs') {
    if (cap === 'voice') {
      const r = await jfetch(`${p.base}/models`, { headers: { 'xi-api-key': key } });
      list = r.filter((m) => m.can_do_text_to_speech).map((m) => ({ id: m.model_id, name: m.name }));
    } else list = presetList(id, cap);
  } else if (id === 'gemini') {
    const r = await jfetch(`${p.native}/models?pageSize=200&key=${encodeURIComponent(key)}`);
    list = r.models.map((m) => ({ ...m, id: m.name.replace('models/', '') })).filter((m) => GEMINI_CAP[cap]?.(m.id, m)).map((m) => ({ id: m.id, name: m.displayName || m.id }));
  } else if (id === 'openrouter') {
    const path = { text: '/models', image: '/images/models', video: '/videos/models', voice: '/models?output_modalities=speech', music: '/models?output_modalities=audio' }[cap];
    const r = path ? await jfetch(`${p.base}${path}`, { headers: bearer(key) }) : { data: [] };
    list = (r.data || []).filter((m) => !OR_VARIANT.test(m.id) && !expired(m) && (cap !== 'music' || /lyria|music/i.test(m.id)) && (cap !== 'text' || !m.architecture?.output_modalities || m.architecture.output_modalities.includes('text')))
      .map((m) => ({ id: m.id, name: m.name || m.id, created: m.created, params: m.supported_parameters, durations: m.supported_durations, aspects: m.supported_aspect_ratios, frames: m.supported_frame_images, resolutions: m.supported_resolutions, skus: m.pricing_skus, audio: m.generate_audio, voices: m.supported_voices }));
  } else if (p.kind === 'openai') {
    const r = await jfetch(`${p.base}/models`, { headers: bearer(key) });
    list = (r.data || []).map((m) => ({ id: m.id, name: m.name || m.id }));
    if (id === 'openai') list = list.filter((m) => OPENAI_CAP[cap]?.(m.id));
  } else if (p.kind === 'fal') list = presetList(id, cap);
  else if (p.kind === 'comfy') list = [{ id: 'workflow', name: 'Your workflow' }];
  // Grouped by maker, newest first inside each maker.
  list = list.map((m) => ({ ...m, ...makerOf(m.id, m.name) }));
  list.sort((a, b) => a.maker.localeCompare(b.maker) || (b.created || 0) - (a.created || 0) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }));
  modelCache.set(ck, { at: Date.now(), list });
  return list;
}
const modelInfo = async (id, cap, model) => (await listModels(id, false, cap).catch(() => [])).find((m) => m.id === model);

// Saved picks from older versions may name a :batch variant; keep the model, drop the variant.
export function cleanRouting(r = {}) {
  const out = { ...r };
  for (const [k, v] of Object.entries(out)) if (v && typeof v === 'object' && v.model) out[k] = { ...v, model: cleanModel(v.model) };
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
  // Voices and music go to a dedicated service when one is connected, so casting done there keeps working.
  const order = ['voice', 'music'].includes(cap) ? [...ORDER[mode].filter((x) => x !== 'openrouter'), 'openrouter'] : ORDER[mode];
  const candidates = pin.provider ? [pin.provider] : order;
  for (const id of candidates) {
    if (!cfg(id).caps?.includes(cap) || !(await connected(id))) continue;
    const rich = await listModels(id, false, cap).catch(() => []);
    const live = rich.map((x) => x.id);
    const newest = (re) => rich.filter((x) => re.test(x.id)).sort((a, b) => (b.created || 0) - (a.created || 0) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }))[0]?.id;
    // A pinned model is used only while the provider still offers it for this task.
    if (pin.model && OR_VARIANT.test(pin.model)) pin.model = cleanModel(pin.model);
    if (pin.provider === id && pin.model && (!live.length || live.includes(pin.model) || cfg(id).local || cfg(id).custom)) return { provider: id, model: pin.model, mode };
    const pre = PRESETS[id]?.[task]?.[mode] || PRESETS[id]?.[rootOf(task)]?.[mode];
    let model = '';
    if (pre) model = live.includes(pre[1]) ? pre[1] : newest(pre[0]) || (live.length ? '' : pre[1]);
    if (!model) model = cfg(id).model && (!live.length || live.includes(cfg(id).model)) ? cfg(id).model : live[0] || '';
    if (model) return { provider: id, model, mode };
  }
  return null;
}

// ---------------- Text ----------------
const bearer = (k) => (k ? { Authorization: `Bearer ${k}` } : {});
const anthHeaders = (k) => ({ 'x-api-key': k, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' });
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

// messages: [{role:'user'|'assistant'|'tool', content, toolCalls?, toolCallId?, images?:[dataUrl]}]
// tools: [{name, description, parameters}] -> { text, toolCalls:[{id,name,args}] }
export async function chat({ task = 'write', provider, model, system, messages, tools, json, signal, maxTokens = 4096 }) {
  const tune = tuning(task);
  if (tune.maxTokens) maxTokens = tune.maxTokens;
  const temperature = tune.temperature;
  const rt = provider ? { provider, model } : await route(task);
  if (!rt) { const e = new Error('Connect an AI provider in Settings to use this.'); e.code = 'no_provider'; throw e; }
  rt.model = cleanModel(rt.model);
  const p = cfg(rt.provider), key = keyOf(rt.provider);
  let out;
  try {
    const call = (temp) => p.kind === 'anthropic' ? anthropicChat(p, key, rt.model, { system, messages, tools, signal, maxTokens, temperature: temp })
      : p.kind === 'chatgpt' ? chatgptChat(rt.model, { system, messages, tools, signal })
      : openaiChat(rt.provider, p, key, rt.model, { system, messages, tools, json, signal, maxTokens, temperature: temp });
    // Some models refuse a creativity setting; drop it rather than fail.
    out = await call(temperature).catch((e) => (temperature != null && /temperature/i.test(e.message) ? call(undefined) : Promise.reject(e)));
  } catch (e) { tag(rt, e); }
  Usage.log({ task, provider: rt.provider, model: rt.model, ...out.usage });
  return { ...out, provider: rt.provider, model: rt.model };
}

async function openaiChat(id, p, key, model, { system, messages, tools, json, signal, maxTokens, temperature }) {
  const msgs = [];
  if (system) msgs.push({ role: 'system', content: system });
  for (const m of messages) {
    if (m.role === 'tool') msgs.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content });
    else if (m.role === 'assistant') msgs.push({ role: 'assistant', content: m.content || null, ...(m.toolCalls?.length ? { tool_calls: m.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args) } })) } : {}) });
    else msgs.push({ role: 'user', content: m.images?.length ? [{ type: 'text', text: m.content }, ...m.images.map((u) => ({ type: 'image_url', image_url: { url: u } }))] : m.content });
  }
  // OpenAI's current models take max_completion_tokens; other OpenAI-compatible servers take max_tokens.
  const body = { model, messages: msgs, ...(id === 'openai' ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }) };
  if (temperature != null) body.temperature = temperature;
  if (tools?.length) body.tools = tools.map((t) => ({ type: 'function', function: t }));
  if (json && !tools?.length) body.response_format = { type: 'json_object' };
  if (id === 'openrouter') body.usage = { include: true };
  const r = await jfetch(`${p.base}/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...bearer(key), ...(id === 'openrouter' ? { 'X-Title': 'Inkframe Studio' } : {}) }, body: JSON.stringify(body) });
  const msg = r.choices?.[0]?.message || {};
  return {
    cut: r.choices?.[0]?.finish_reason === 'length',
    text: msg.content || '',
    toolCalls: (msg.tool_calls || []).map((t) => ({ id: t.id, name: t.function.name, args: safeJSON(t.function.arguments) })),
    usage: { tin: r.usage?.prompt_tokens, tout: r.usage?.completion_tokens, cost: r.usage?.cost },
  };
}

async function anthropicChat(p, key, model, { system, messages, tools, signal, maxTokens, temperature }) {
  const msgs = [];
  for (const m of messages) {
    if (m.role === 'tool') {
      const block = { type: 'tool_result', tool_use_id: m.toolCallId, content: m.content };
      const last = msgs.at(-1);
      if (last?.role === 'user' && Array.isArray(last.content) && last.content[0]?.type === 'tool_result') last.content.push(block);
      else msgs.push({ role: 'user', content: [block] });
    } else if (m.role === 'assistant') {
      const c = [];
      if (m.content) c.push({ type: 'text', text: m.content });
      for (const t of m.toolCalls || []) c.push({ type: 'tool_use', id: t.id, name: t.name, input: t.args || {} });
      msgs.push({ role: 'assistant', content: c.length ? c : [{ type: 'text', text: '…' }] });
    } else {
      const c = [{ type: 'text', text: m.content || '…' }];
      for (const u of m.images || []) { const [, mt, data] = u.match(/^data:(.+?);base64,(.+)$/) || []; if (data) c.unshift({ type: 'image', source: { type: 'base64', media_type: mt, data } }); }
      msgs.push({ role: 'user', content: c });
    }
  }
  const body = { model, max_tokens: maxTokens, messages: msgs, ...(system ? { system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] } : {}) };
  if (temperature != null) body.temperature = Math.min(1, temperature);
  if (tools?.length) body.tools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
  const r = await jfetch(`${p.base}/messages`, { method: 'POST', signal, headers: anthHeaders(key), body: JSON.stringify(body) });
  return {
    cut: r.stop_reason === 'max_tokens',
    text: r.content.filter((b) => b.type === 'text').map((b) => b.text).join(''),
    toolCalls: r.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, args: b.input })),
    usage: { tin: r.usage?.input_tokens, tout: r.usage?.output_tokens },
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
  if (!rt) throw Object.assign(new Error('Connect an image provider in Settings, or copy the prompt to use elsewhere.'), { code: 'no_provider' });
  rt.model = cleanModel(rt.model);
  const p = cfg(rt.provider), key = keyOf(rt.provider);
  let out = [], cost = 0;
  const info = rt.provider === 'openrouter' ? await modelInfo('openrouter', 'image', rt.model) : null;
  const alpha = rt.provider === 'openai' || !!info?.params?.background?.values?.includes?.('transparent');
  // Models without real alpha get a flat white backdrop that the importer keys out.
  if (transparent && !alpha) prompt = prompt.replace(/isolated on a transparent background( \(PNG with alpha channel\))?/g, 'isolated on a flat pure white #FFFFFF background (no checkerboard pattern)');
  // Tell the model what each reference is for, counting only the ones it will receive.
  const explain = (n) => { const notes = refs.slice(0, n).map((x, i) => x.note && `Reference image ${i + 1}: ${x.note}.`).filter(Boolean); if (notes.length) prompt += `\n${notes.join('\n')}`; };
  try {
  if (rt.provider === 'openrouter') {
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
  } else if (rt.provider === 'openai') {
    explain(refs.length);
    const size = { '1:1': '1024x1024', '16:9': '1536x1024', '3:2': '1536x1024', '2:3': '1024x1536', '9:16': '1024x1536' }[aspect] || 'auto';
    let r, gen;
    if (refs.length) {
      const fd = (extra) => {
        const f = new FormData();
        for (const [k, v] of Object.entries({ model: rt.model, prompt, size, ...extra })) f.set(k, v);
        refs.forEach((x, i) => f.append('image[]', new Blob([Buffer.from(x.b64, 'base64')], { type: x.mime }), `ref${i}.png`));
        return f;
      };
      gen = (extra) => jfetch(`${p.base}/images/edits`, { method: 'POST', signal, headers: bearer(key), body: fd(extra) });
    } else gen = (extra) => jfetch(`${p.base}/images/generations`, { method: 'POST', signal, headers: { 'content-type': 'application/json', ...bearer(key) }, body: JSON.stringify({ model: rt.model, prompt, size, ...extra }) });
    // Ask for real alpha; models without it fall back to an opaque image the importer keys out.
    r = transparent ? await gen({ background: 'transparent', output_format: 'png' }).catch((e) => (/background|output_format|transparen/i.test(e.message) ? gen({}) : Promise.reject(e))) : await gen({});
    out = r.data.map((d) => ({ mime: 'image/png', buf: Buffer.from(d.b64_json, 'base64') }));
  } else if (rt.provider === 'gemini') {
    explain(refs.length);
    const parts = [...refs.map((x) => ({ inline_data: { mime_type: x.mime, data: x.b64 } })), { text: prompt }];
    const r = await jfetch(`${p.native}/models/${rt.model}:generateContent`, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspect, ...(resolution ? { imageSize: resolution } : {}) } } }) });
    for (const part of r.candidates?.[0]?.content?.parts || []) { const d = part.inlineData || part.inline_data; if (d) out.push({ mime: d.mimeType || d.mime_type, buf: Buffer.from(d.data, 'base64') }); }
  } else if (rt.provider === 'fal') {
    const r = await falRun(key, rt.model, { prompt, aspect_ratio: aspect, ...(refs[0] ? { image_url: `data:${refs[0].mime};base64,${refs[0].b64}` } : {}) }, signal);
    for (const im of r.images || []) out.push(await fetchMedia(im.url));
  } else if (rt.provider === 'comfyui') {
    out = await comfyRun(p, prompt, signal);
  }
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

async function falRun(key, model, input, signal) {
  const h = { Authorization: `Key ${key}`, 'content-type': 'application/json' };
  const q = await jfetch(`https://queue.fal.run/${model}`, { method: 'POST', signal, headers: h, body: JSON.stringify(input) });
  for (let i = 0; i < 400; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    const s = await jfetch(q.status_url, { headers: h, signal });
    if (s.status === 'COMPLETED') return jfetch(q.response_url, { headers: h, signal });
    if (s.status === 'FAILED' || s.error) throw new Error(s.error || 'Generation failed');
  }
  throw new Error('Timed out waiting for fal');
}

async function comfyRun(p, prompt, signal) {
  if (!p.workflow) throw new Error('Paste a ComfyUI API workflow in Settings › ComfyUI.');
  const wf = JSON.parse(String(p.workflow).replaceAll('{{prompt}}', JSON.stringify(prompt).slice(1, -1)).replaceAll('"{{seed}}"', String(Math.floor(Math.random() * 1e12))));
  const { prompt_id } = await jfetch(`${p.base}/prompt`, { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: wf }) });
  for (let i = 0; i < 600; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const h = (await jfetch(`${p.base}/history/${prompt_id}`, { signal }))[prompt_id];
    if (!h) continue;
    const imgs = Object.values(h.outputs || {}).flatMap((o) => o.images || []);
    return Promise.all(imgs.map((im) => fetchMedia(`${p.base}/view?filename=${encodeURIComponent(im.filename)}&subfolder=${encodeURIComponent(im.subfolder || '')}&type=${im.type}`)));
  }
  throw new Error('Timed out waiting for ComfyUI');
}

// ---------------- Video ----------------
// resolution and sound are sent only to models that offer them. Clips are bought at the shortest length that covers the shot.
export async function video({ task = 'video', prompt, image: still, duration = 5, aspect = '16:9', resolution, sound = true, provider, model, signal }) {
  const rt = provider ? { provider, model } : await route(task);
  if (!rt) throw Object.assign(new Error('Connect a video provider (OpenRouter or fal) in Settings.'), { code: 'no_provider' });
  rt.model = cleanModel(rt.model);
  const key = keyOf(rt.provider);
  const first = still ? `data:${still.mime};base64,${still.b64}` : null;
  let res, cost = 0, seconds = pickSeconds(duration, rt.provider === 'openrouter' ? null : [5, 10]);
  try {
  if (rt.provider === 'openrouter') {
    const info = await modelInfo('openrouter', 'video', rt.model);
    seconds = pickSeconds(duration, info?.durations);
    const body = { model: rt.model, prompt, duration: seconds };
    const size = resolution && pickRes(resolution, info?.resolutions); if (size) body.resolution = size;
    if (info?.audio != null) body.generate_audio = !!(sound && info.audio);
    const ar = pickAspect(aspect, info?.aspects); if (ar) body.aspect_ratio = ar;
    if (first && info?.frames?.length !== 0) body.frame_images = [{ type: 'image_url', image_url: { url: first }, frame_type: 'first_frame' }];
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
  } else {
    const r = await falRun(key, rt.model, { prompt, duration: String(seconds), aspect_ratio: aspect, ...(first ? { image_url: first } : {}) }, signal);
    const url = r.video?.url || r.videos?.[0]?.url;
    if (!url) throw new Error('No video returned');
    res = await fetchMedia(url);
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
  if (!rt) throw Object.assign(new Error(task === 'music' ? 'Connect ElevenLabs or fal in Settings to generate music, or import a track.' : 'Connect ElevenLabs or fal in Settings to generate sound effects, or import a file.'), { code: 'no_provider' });
  const key = keyOf(rt.provider);
  let res, cost = 0;
  if (rt.provider === 'elevenlabs') {
    const url = task === 'music' ? 'https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128' : 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128';
    const len = Math.max(task === 'music' ? 3 : 0.5, Math.min(task === 'music' ? 600 : 30, +seconds || (task === 'music' ? 30 : 3)));
    const payload = task === 'music'
      ? { prompt, music_length_ms: Math.round(len * 1000), model_id: rt.model, force_instrumental: !!instrumental }
      : { text: prompt, duration_seconds: len, model_id: rt.model, prompt_influence: 0.5, ...(kind === 'ambience' ? { loop: true } : {}) };
    const r = await fetch(url, { method: 'POST', signal, headers: { 'xi-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.detail?.message || `ElevenLabs error ${r.status}`);
    res = { mime: 'audio/mpeg', buf: Buffer.from(await r.arrayBuffer()) };
  } else if (rt.provider === 'fal') {
    const r = await falRun(key, rt.model, { prompt, seconds_total: Math.round(Math.min(47, +seconds || 10)), steps: 100 }, signal);
    const url = r.audio_file?.url || r.audio?.url;
    if (!url) throw new Error('No audio returned');
    res = await fetchMedia(url);
  } else if (rt.provider === 'openrouter') {
    ({ cost, ...res } = await orMusic(key, rt.model, `${prompt}\n${instrumental ? 'Instrumental, no vocals. ' : ''}About ${Math.round(+seconds || 30)} seconds long.`, signal).catch((e) => tag(rt, e)));
  } else throw new Error('This provider can\'t generate audio.');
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
  const key = keyOf(provider);
  if (provider === 'elevenlabs') {
    const r = await jfetch('https://api.elevenlabs.io/v2/voices?page_size=100', { headers: { 'xi-api-key': key } });
    return r.voices.map((v) => ({ id: v.voice_id, name: v.name, preview: v.preview_url, tags: Object.values(v.labels || {}).join(', ') }));
  }
  if (provider === 'openai') return ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }));
  if (provider === 'gemini') return ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Gacrux', 'Achernar', 'Sadachbia', 'Sulafat'].map((id) => ({ id, name: id }));
  if (provider === 'openrouter') {
    const rt = await route('voice', { provider });
    return orVoices(rt && await modelInfo('openrouter', 'voice', rt.model));
  }
  return [];
}
const orVoices = (m) => (m?.voices || []).map((v) => (typeof v === 'string' ? { id: v, name: v } : { id: v.id || v.name, name: v.name || v.id }));

// direction: delivery note e.g. "whispering, afraid"
export async function speak({ text, provider, voiceId, direction, signal }) {
  let rt = provider ? { provider } : await route('voice');
  if (!rt) throw Object.assign(new Error('Connect a voice provider in Settings.'), { code: 'no_provider' });
  if (!rt.model) rt = { ...rt, ...((await route('voice', { provider: rt.provider })) || {}) };
  const key = keyOf(rt.provider);
  let res;
  if (rt.provider === 'elevenlabs') {
    const say = direction && /v3|v4/.test(rt.model) ? `[${direction}] ${text}` : text;
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId || 'JBFqnCBsd6RMkjVDRZzb')}?output_format=mp3_44100_128`, { method: 'POST', signal, headers: { 'xi-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ text: say, model_id: rt.model }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.detail?.message || `ElevenLabs error ${r.status}`);
    res = { mime: 'audio/mpeg', buf: Buffer.from(await r.arrayBuffer()) };
  } else if (rt.provider === 'openai') {
    const r = await fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', signal, headers: { ...bearer(key), 'content-type': 'application/json' }, body: JSON.stringify({ model: rt.model, voice: voiceId || 'alloy', input: text, ...(direction ? { instructions: direction } : {}), response_format: 'mp3' }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error?.message || `OpenAI error ${r.status}`);
    res = { mime: 'audio/mpeg', buf: Buffer.from(await r.arrayBuffer()) };
  } else if (rt.provider === 'gemini') {
    const r = await jfetch(`${PROVIDERS.gemini.native}/models/${rt.model}:generateContent`, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ parts: [{ text: direction ? `Say ${direction}: ${text}` : text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceId || 'Kore' } } } } }) });
    const pcm = Buffer.from(r.candidates[0].content.parts[0].inlineData.data, 'base64');
    res = { mime: 'audio/wav', buf: wav(pcm, 24000) };
  } else if (rt.provider === 'openrouter') {
    // A voice cast on another service or model isn't on this list: use the model's first voice.
    const known = orVoices(await modelInfo('openrouter', 'voice', rt.model));
    const voice = known.some((v) => v.id === voiceId) || !known.length ? voiceId : known[0].id;
    res = await orSpeech(key, rt.model, { text, voice, direction, signal }).catch((e) => tag(rt, e));
  } else throw new Error('This voice provider is not supported for generation.');
  Usage.log({ task: 'voice', provider: rt.provider, model: rt.model, tin: text.length });
  return { ...res, provider: rt.provider, model: rt.model };
}

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
