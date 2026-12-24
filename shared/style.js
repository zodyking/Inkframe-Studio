// The look of a series: words the author writes, and a sample picture drawn from them.
// The sample is one fixed scene redrawn in the series style. It goes along with later pictures, so the look is
// shown as well as described.
// series.data.styleArt = { off, anime: { asset, of, takes: [{ asset, of, own }] }, manga: the same }
// series.data.mangaInk = 'color' | 'bw', or unset: the style words decide.
// of: the words the picture was drawn from (styleSig). own: brought in by the user.
import { isMono } from './palette.js';

export const SLOTS = { anime: { label: 'Anime', finish: 'animeStyle' }, manga: { label: 'Manga', finish: 'mangaStyle' } };
export const STYLE_KEYS = ['artStyle', 'coloring', 'mangaStyle', 'animeStyle'];
const text = (v) => String(v || '').trim();

// ---------- Words ----------
const ANIME = 'anime key visual, cel shading, cinematic lighting', COLOR = 'full color manga, clean inked lineart', INK = 'black and white manga, screentone shading, clean inked lineart';
const IN_COLOR = /\b(full|in|flat|bright|rich|vivid|soft)[\s-]+colou?rs?\b|\bcolou?red\b/i, NOT_COLOR = /\b(no|without|not)\b[^,.;]*\bcolou?r/i;
const saysMono = (t) => isMono(t) && (NOT_COLOR.test(t) || !IN_COLOR.test(t));
// Finishes the app wrote for a starting point, in either ink, are not the author asking for black and white.
const ours = (t) => PRESETS.find((p) => p.bw === t || p.mangaStyle === t) || (t === SAMPLE_BW ? { bw: t, mangaStyle: SAMPLE_FINISH } : null);
// Are the manga pages black and white? The author's pick (mangaInk), else what the style words say. Color unless they ask.
export function mangaMono(d = {}) {
  if (d.mangaInk === 'bw' || d.mangaInk === 'color') return d.mangaInk === 'bw';
  const own = text(d.mangaStyle);
  if (own && !ours(own)) return saysMono(own) || (!IN_COLOR.test(own) && saysMono(text(d.artStyle)));
  return saysMono(text(d.artStyle)) || saysMono(text(d.coloring));
}
// The manga finish in the ink the pages use.
export function mangaFinish(d = {}) {
  const t = text(d.mangaStyle), p = ours(t), bw = mangaMono(d);
  if (p) return bw ? p.bw : p.mangaStyle;
  if (bw) return !t || isMono(t) ? t : `Black and white. ${t}`;
  if (!saysMono(t)) return t;
  const kept = t.split(/(?<=[,.;])\s+/).filter((x) => !isMono(x)).join(' ').replace(/[,;]$/, '.');
  return kept && kept[0].toUpperCase() + kept.slice(1);
}
// The style line that opens a picture prompt. webtoon: a manga page in full color.
export function styleWords(d = {}, medium = 'anime', { webtoon } = {}) {
  if (medium !== 'manga') return [d.animeStyle || ANIME, d.artStyle, d.coloring];
  if (webtoon) return ['full color webtoon panel, clean lineart, soft cel shading', d.artStyle, d.coloring];
  const finish = mangaFinish(d);
  return mangaMono(d) ? [finish || INK, d.artStyle] : [finish ? (IN_COLOR.test(finish) ? finish : `Full color manga. ${finish}`) : COLOR, d.artStyle, d.coloring];
}
const mono = (d, slot) => slot === 'manga' && mangaMono(d);
export const styleSig = (d = {}, slot = 'anime') => JSON.stringify([...styleWords(d, slot), ...(slot === 'manga' && !mono(d, slot) ? [] : ['']), d.lineWork, d.negative].map(text));

// ---------- Sample pictures ----------
// Pictures deleted on the Media page vanish from here too; the newest one left takes over.
export const takesOf = (d, slot = 'anime') => (d?.styleArt?.[slot]?.takes || []).filter((x) => x?.asset);
export const sampleOf = (d, slot = 'anime') => (d?.styleArt?.[slot]?.asset ? d.styleArt[slot] : takesOf(d, slot)[0] || null);
// A sample drawn from words that have changed since no longer matches the prompt, so it is not sent.
export const isCurrent = (d, slot = 'anime') => { const s = sampleOf(d, slot); return !!s && s.of === styleSig(d, slot); };
export const staleSlots = (d) => (d?.styleArt?.off ? [] : Object.keys(SLOTS).filter((k) => sampleOf(d, k) && !isCurrent(d, k)));
const MAX_TAKES = 8;
// All of these return a new styleArt.
export function addTake(art = {}, slot, take) {
  const takes = [take, ...(art[slot]?.takes || []).filter((x) => x?.asset && x.asset !== take.asset)].slice(0, MAX_TAKES);
  return { ...art, [slot]: { asset: take.asset, of: take.of, takes } };
}
// Picking a take, or keeping one after the words changed, is the author saying that it fits.
export const chooseTake = (d, slot, asset) => ({ ...d.styleArt, [slot]: { ...d.styleArt[slot], asset, of: styleSig(d, slot) } });
export function dropTake(art, slot, asset) {
  const { [slot]: cur, ...rest } = art, takes = (cur?.takes || []).filter((x) => x?.asset && x.asset !== asset);
  if (!takes.length) return rest;
  return { ...rest, [slot]: cur.asset === asset ? { asset: takes[0].asset, of: takes[0].of, takes } : { ...cur, takes } };
}

const ONLY_LOOK = 'Take nothing it shows: its figure, setting, pose, light and composition do not belong in this picture';
// The sample as a reference for another picture. Without one for this medium, the other medium's still fixes the linework.
export function styleRef(d, slot = 'anime') {
  if (!d?.styleArt || d.styleArt.off) return null;
  const other = slot === 'anime' ? 'manga' : 'anime';
  if (isCurrent(d, slot)) return { asset: sampleOf(d, slot).asset, style: true, note: `the art style sample of this series. Match exactly how it is drawn: line weight, shading, color treatment, texture and finish. ${ONLY_LOOK}` };
  if (isCurrent(d, other)) return { asset: sampleOf(d, other).asset, style: true, note: `the art style sample of this series in another medium. Match only its line quality, shapes${slot === 'manga' && !mono(d, slot) ? ', colors' : ''} and level of detail; ${mono(d, slot) ? 'this picture is black and white' : slot === 'manga' ? 'the finish comes from the text' : 'colors, shading and finish come from the text'}. ${ONLY_LOOK}` };
  return null;
}
// Adds the sample to a picture job, last, so that people and places come first where a model takes few references.
export function withStyle(job, d, slot) {
  const ref = styleRef(d, slot); if (!ref) return job;
  // "The attached image" would now be two things.
  const prompt = job.refs.length ? job.prompt.replace(/\bThe last attached\b/g, 'The second attached').replace(/\bThe attached (image|photo)\b/g, 'The first attached $1') : job.prompt;
  return { ...job, prompt, refs: [...job.refs, ref] };
}

// ---------- Drawing the sample ----------
export function samplePrompt(series, slot = 'anime') {
  const d = series?.data || {}, bw = mono(d, slot);
  return [
    'Redraw the attached picture from scratch in the art style below',
    `Art style: ${[...styleWords(d, slot), d.lineWork && `line work: ${d.lineWork}`].map((x) => text(x).replace(/[.;,\s]+$/, '')).filter(Boolean).join('. ')}`,
    'Keep what it shows and where: the same framing, the smooth faceless jointed mannequin standing with both arms straight out to the sides, the pebble shore with tufts of grass, the lake, the wooded hills, the sky with small clouds',
    `Change how all of it is drawn: line weight, shading, texture, level of detail${bw ? '' : ', colors, light'} and finish come only from the art style, never from the attached picture. Figure and background are drawn by the same hand`,
    'The mannequin stays a plain mannequin: no face, no hair, no clothes, no skin. Where the art style speaks of those, apply its lines and shading to the mannequin instead',
    bw && 'Black, white and gray only',
    slot === 'manga' && 'One single picture, no panel borders',
    'No text, no labels, no frame. Edge to edge, square 1:1',
    text(d.negative) && `Avoid: ${text(d.negative)}`,
  ].filter(Boolean).join('\n');
}

// ---------- Starting points ----------
// swatch: colors shown on the card. bw: the manga finish for black and white pages.
export const SAMPLE_BW = 'black and white manga, fine screentones, heavy blacks for night scenes', SAMPLE_FINISH = 'Fine inking, soft shading, heavy blacks for night scenes.';
export const PRESETS = [
  { id: 'clean', name: 'Clean TV anime', swatch: ['#fbe3cf', '#f2856d', '#4c8fd6', '#26324d'], artStyle: 'Thin, even, confident outlines. Two-tone cel shading with crisp edges. Natural proportions, expressive eyes, simple readable shapes. Detailed but tidy backgrounds.', coloring: 'bright natural colors, warm skin, clear blue skies', mangaStyle: 'Fine clean inking, light even shading, plenty of white space.', bw: 'Black and white, fine clean inking, light screentones, plenty of white space.', animeStyle: 'Crisp cel shading, soft daylight, clean digital finish.' },
  { id: 'painted', name: 'Painted storybook', swatch: ['#f3e2b3', '#8fb573', '#4f8f9c', '#6b4a35'], artStyle: 'Soft colored outlines, rounded gentle shapes, modest eyes, natural proportions. Simple flat figures over lush hand-painted backgrounds full of plants, clouds and weather.', coloring: 'grass green, sky blue, cream and earth brown', mangaStyle: 'Loose pen lines, hand-hatched shadows, soft painted washes.', bw: 'Black and white, loose pen lines, hand-hatched shadows, few screentones.', animeStyle: 'Gouache backgrounds with visible brushwork, flat gentle shadows, soft afternoon light.' },
  { id: 'cel90', name: '1990s cel', swatch: ['#e9b98a', '#a83f4b', '#3b4f86', '#1d1a2b'], artStyle: 'Bold black outlines of uneven weight, angular faces, sharp hair shapes with hard highlights, tall proportions, detailed machines and folds.', coloring: 'muted reds, deep blues, warm shadows, slightly faded', mangaStyle: 'Heavy blacks, dense hatching, hard two-tone shadows.', bw: 'Black and white, heavy blacks, dense hatching, coarse screentones.', animeStyle: 'Hand-painted cel look, hard two-tone shadows, light film grain, airbrushed glow on lights.' },
  { id: 'grit', name: 'Dark and gritty', swatch: ['#c9c2b6', '#7c2b26', '#3d4648', '#111314'], artStyle: 'Rough scratchy linework, heavy black shadows, realistic proportions, small eyes, weathered textures, dense detailed backgrounds.', coloring: 'charcoal, rust, bone and cold gray-green', mangaStyle: 'Brushy inks, deep blacks, cross-hatching, gritty texture.', bw: 'Black and white, brushy inks, deep blacks, cross-hatching, gritty tones.', animeStyle: 'Low-key lighting, hard contrast, desaturated colors, subtle grain.' },
  { id: 'pastel', name: 'Soft pastel', swatch: ['#fff0f0', '#f6b8c8', '#b9d8f0', '#c9b6e4'], artStyle: 'Delicate thin outlines in soft brown, large sparkling eyes, slender rounded figures, airy backgrounds with light blooms.', coloring: 'blush pink, baby blue, lilac and cream', mangaStyle: 'Hairline inking, soft gradients, sparkles and light blooms.', bw: 'Black and white, hairline inking, soft dot tones, sparkles and gradients.', animeStyle: 'Gentle gradients, glowing highlights, light haze, very soft shadows.' },
  { id: 'action', name: 'Bold action', swatch: ['#ffd23f', '#f0542d', '#1f66cc', '#171a1b'], artStyle: 'Thick tapered outlines, strong silhouettes, athletic proportions, spiky shapes, sharp eyes, energetic speed and impact lines.', coloring: 'saturated orange, electric blue, strong yellow, black', mangaStyle: 'Thick dynamic inking, solid blacks, speed lines, high contrast.', bw: 'Black and white, thick dynamic inking, solid blacks, speed lines, high contrast tones.', animeStyle: 'High-contrast cel shading, strong rim light, vivid colors.' },
  { id: 'water', name: 'Watercolor', swatch: ['#f7f3e8', '#a9c9c4', '#d99a7c', '#5b6f8c'], artStyle: 'Loose sketchy pencil outlines, simple faces, natural proportions, paper texture, backgrounds that fade out into white.', coloring: 'pale teal, peach, washed indigo on warm paper white', mangaStyle: 'Pencil lines with loose transparent washes.', bw: 'Black and white, pencil lines with gray ink washes instead of screentones.', animeStyle: 'Transparent watercolor washes, pigment edges, soft diffuse light.' },
  { id: 'pop', name: 'Flat pop', swatch: ['#fdf4e3', '#ff5d73', '#00a6a6', '#2b2d42'], artStyle: 'Uniform thick outlines, simplified geometric shapes, stylized proportions, small graphic faces, backgrounds built from flat color blocks.', coloring: 'coral, teal, cream and navy, few colors per picture', mangaStyle: 'Solid flat blacks and flat color areas, bold patterns, no gradients.', bw: 'Black and white, solid flat blacks, bold patterns, no gradients.', animeStyle: 'Flat color, single hard shadow shape, graphic lighting, no texture.' },
];
export const presetOf = (d = {}) => PRESETS.find((p) => STYLE_KEYS.every((k) => text(d[k]) === p[k] || (k === 'mangaStyle' && text(d[k]) === p.bw)));
export const presetFields = (p) => Object.fromEntries(STYLE_KEYS.map((k) => [k, p[k]]));
