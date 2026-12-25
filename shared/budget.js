// Production plan: quality level, clip model choice and what work costs.
// Prices: live catalog first, then this snapshot (OpenRouter, Nov-Dec 2026, USD).
import { mediumOf } from './director.js';

export const TIERS = {
  saver: { label: 'Saver', res: '720p', video: [/veo-[\d.]+-lite$/, /seedance-[\d.]+-mini$/] },
  standard: { label: 'Standard', res: '720p', video: [/seedance-[\d.]+-flash$/, /seedance-[\d.]+-mini$/, /seedance-[\d.]+-fast$/, /wan-[\d.]+$/] },
  showcase: { label: 'Showcase', res: '1080p', video: [/seedance-[\d.]+$/, /kling-v[\d.]+-pro$/, /veo-[\d.]+$/] },
};

// e.data.plan: { tier, model, sound, speech, grid, limit, thrift }  thrift: plan shots the way TV anime saves drawings
// block: stage new scenes as code before drawing them. guide: clips of coded scenes follow their motion film
// together: neighbouring shots are filmed as one clip that cuts between them. pace: how fast the cutting is. cadence: drawings a second
// check: look at every finished picture and clip. reshoot: buy a new clip when one comes out broken
const PACE = ['slow', 'steady', 'fast', 'rapid'], CADENCE = ['ones', 'twos', 'threes'];
export function planOf(e) {
  const p = e?.data?.plan || {}, anime = mediumOf(e) === 'anime';
  const tier = TIERS[p.tier] ? p.tier : 'standard';
  return { tier, res: TIERS[tier].res, model: p.model || '', sound: p.sound !== false, speech: anime && p.sound !== false && p.speech !== false, grid: p.grid ?? (anime && tier !== 'showcase'), limit: Math.max(0, +p.limit || 0), thrift: p.thrift !== false, check: p.check !== false, reshoot: p.reshoot === true, guide: p.guide !== false, block: p.block !== false, together: anime && p.together !== false, pace: PACE.includes(p.pace) ? p.pace : 'auto', cadence: CADENCE.includes(p.cadence) ? p.cadence : 'auto' };
}

// USD per second: [without sound, with sound]
const VIDEO = {
  'bytedance/seedance-2.6': { '720p': [0.2527, 0.2527], '1080p': [0.6221, 0.6221] },
  'bytedance/seedance-2.6-flash': { '720p': [0.1015, 0.1015], '1080p': [0.2041, 0.2041] },
  'bytedance/seedance-2.5': { '480p': [0.1028, 0.1028], '720p': [0.2311, 0.2311], '1080p': [0.5686, 0.5686] },
  'bytedance/seedance-2.0': { '480p': [0.0673, 0.0673], '720p': [0.1512, 0.1512], '1080p': [0.3742, 0.3742] },
  'bytedance/seedance-2.0-fast': { '480p': [0.0538, 0.0538], '720p': [0.121, 0.121] },
  'bytedance/seedance-2.0-mini': { '480p': [0.0336, 0.0336], '720p': [0.0756, 0.0756] },
  'alibaba/wan-3.0': { '480p': [0.05, 0.05], '720p': [0.1, 0.1], '1080p': [0.2, 0.2] },
  'alibaba/wan-3.0-prime': { '480p': [0.068, 0.068], '720p': [0.14, 0.14], '1080p': [0.28, 0.28] },
  'alibaba/wan-2.7': { '720p': [0.1, 0.1], '1080p': [0.1, 0.1] },
  'alibaba/wan-2.6': { '720p': [0.08, 0.08], '1080p': [0.12, 0.12] },
  'kwaivgi/kling-v3.0-pro': { '720p': [0.112, 0.168] },
  'kwaivgi/kling-v3.0-std': { '720p': [0.084, 0.126] },
  'google/veo-3.1': { '720p': [0.2, 0.4], '1080p': [0.2, 0.4] },
  'google/veo-3.1-fast': { '720p': [0.08, 0.1], '1080p': [0.1, 0.12] },
  'google/veo-3.1-lite': { '720p': [0.03, 0.05], '1080p': [0.05, 0.08] },
  'google/gemini-omni-1.2-flash': { '720p': [0.0695, 0.0695], '1080p': [0.1043, 0.1043] },
  'runway/gen-4.5': { '720p': [0.12, 0.12] },
};
// USD per standard (1K) image.
// A release newer than this list is priced like the one before it until its first real bill.
const IMAGE = {
  'google/gemini-3.1-flash-image': 0.0672, 'google/gemini-3.1-flash-lite-image': 0.0336, 'google/gemini-3-pro-image': 0.1344,
  'openai/gpt-image-2': 0.0135, 'openai/gpt-image-1-mini': 0.0333, 'bytedance-seed/seedream-5-0-lite': 0.035, 'bytedance-seed/seedream-5-0-pro': 0.045,
  'black-forest-labs/flux.2-pro': 0.03, 'black-forest-labs/flux.2-max': 0.07, 'qwen/qwen-image-3': 0.03,
};
// OpenAI's Sunburst and Flare cost the same; how finely they draw sets the price (landscape or portrait, 1.5K).
const GPT_IMAGE = { low: 0.02, medium: 0.034, high: 0.0412, xhigh: 0.074, max: 0.165 };
// A 2K image against a 1K one: token-priced Gemini grows slowly, per-megapixel models by area.
const bigger = (id) => (/gemini/.test(id) ? 1.5 : /seedream-5-0-lite/.test(id) ? 1 : /flux/.test(id) ? 4 : /^openai/.test(id) ? 1.4 : 2);
export function imagePrice(id, res = '1K', quality) {
  const one = IMAGE[id] ?? (/^openai\/gpt-image-/.test(id) ? GPT_IMAGE[quality || 'high'] : /^google\/gemini.*flash-image$/.test(id) ? IMAGE['google/gemini-3.1-flash-image'] : null);
  return one == null ? null : one * (res === '2K' ? bigger(id) : 1);
}

const PX = { '480p': [854, 480], '720p': [1280, 720], '768p': [1366, 768], '1080p': [1920, 1080] };
// Catalog price names say what they cover ("duration_seconds_with_audio_1080p", "video_tokens"...).
// Reads the one that fits, or null when none clearly does.
export function skuRate(skus, { res = '720p', sound = true } = {}) {
  let best = null;
  for (const [name, raw] of Object.entries(skus || {})) {
    const k = name.toLowerCase(), price = +raw;
    if (!(price > 0) || !/second|token/.test(k) || /reference|input|image_to_image|upscale|continu|edit|video_to_video|4k|2k/.test(k)) continue;
    const r = k.match(/(\d{3,4})p/)?.[0];
    if (r && r !== res) continue;
    const mute = /without_audio|no_audio|silent|audio_off/.test(k), loud = !mute && /audio/.test(k);
    if ((mute && sound) || (loud && !sound)) continue;
    const [w, h] = PX[res] || PX['720p'];
    const rate = (/token/.test(k) ? (price * w * h * 24) / 1024 : price) / (/cent/.test(k) ? 100 : 1);
    const fit = (r ? 2 : 0) + (mute || loud ? 1 : 0);
    // Two prices that fit equally (quality grades): plan with the dearer one.
    if (!best || fit > best.fit || (fit === best.fit && rate > best.rate)) best = { fit, rate };
  }
  // Sold only with sound: muting it doesn't make it cheaper.
  return best?.rate ?? (sound ? null : skuRate(skus, { res, sound: true }));
}
// film: the clip follows a film as long as itself, which most makers bill as well.
export function videoPrice(m, { res = '720p', sound = true, film = false } = {}) {
  if (film) {
    const at = (re) => { const hit = Object.entries(m?.skus || {}).filter(([k]) => re.test(k)); return +(hit.find(([k]) => k.includes(res)) || hit.find(([k]) => !/\d{3,4}p|\dk/.test(k)))?.[1] || 0; };
    const token = at(/token.*with_video_input/), [w, h] = PX[res] || PX['720p'], out = videoPrice(m, { res, sound });
    return token ? (2 * token * w * h * 24) / 1024 : out == null ? null : out + at(/^(input_video_seconds|video_input_seconds)/);
  }
  const live = skuRate(m?.skus, { res, sound });
  if (live != null) return live;
  const t = VIDEO[m?.id]?.[res];
  return t ? t[sound ? 1 : 0] : null;
}

// Closest resolution the model sells, never above the one asked for unless it has nothing smaller.
export function pickRes(want, list) {
  if (!Array.isArray(list) || !list.length) return undefined;
  const h = (r) => (r === '768p' ? 720 : /k$/i.test(r) ? { 1: 1024, 2: 1440, 4: 2160 }[parseInt(r, 10)] || 1080 : parseInt(r, 10) || 0);
  const s = [...list].sort((a, b) => h(a) - h(b));
  return s.filter((r) => h(r) <= h(want)).at(-1) || s[0];
}
// Shortest clip length on sale that covers the shot (the longest one when none does).
export function pickSeconds(want, list) {
  const need = Math.max(1, Math.ceil((+want || 3) - 0.05));
  const s = (Array.isArray(list) ? list : []).map(Number).filter((x) => x > 0).sort((a, b) => a - b);
  return s.length ? s.find((x) => x >= need) || s.at(-1) : Math.max(4, need);
}
// Whether a model turns a still into a clip; the catalog also lists editors, upscalers and avatars.
export const animates = (m) => m.frames === undefined || !!m.frames?.includes('first_frame');
// The clip model a quality level uses: first family on its list that is on sale, newest first.
export function pickClipModel(tier, models) {
  const ok = (models || []).filter(animates);
  for (const re of TIERS[tier].video) {
    const hit = ok.filter((m) => re.test(m.id)).sort((a, b) => (b.created || 0) - (a.created || 0))[0];
    if (hit) return hit;
  }
  return null;
}

// Models that take their movement from a reference film. Some are handed the file; the rest only fetch it from a link.
// max: longest film in seconds. size: the only picture size taken.
const GUIDES = [
  { re: /^google\/gemini-omni-[\d.]+-flash$/, by: 'file' },
  { re: /^bytedance\/seedance-2\./, by: 'link' },
  { re: /^alibaba\/wan-3\./, by: 'link', max: 15 },
  { re: /^alibaba\/happywan/, by: 'link' },
  { re: /^minimax\/hailuo-3$/, by: 'link' },
  { re: /^meta\/muse-video-2$/, by: 'link', size: [1280, 720] },
];
export const guideOf = (m) => m?.follows || GUIDES.find((x) => x.re.test(m?.id || '')) || null;
// links: whether films may be put online for the models that need it.
export const follows = (m, links = false) => { const g = guideOf(m); return !!g && (g.by === 'file' || links); };
export const pickGuided = (models) => (models || []).filter((m) => follows(m)).sort((a, b) => (b.created || 0) - (a.created || 0) || String(b.id).localeCompare(String(a.id), undefined, { numeric: true }))[0] || null;

export const usd = (n) => (n == null ? '' : n > 0 && n < 0.01 ? 'under 1¢' : n < 100 ? `$${n.toFixed(2)}` : `$${Math.round(n)}`);
