// Character art prompts: one builder for API generation and for copy-to-ChatGPT.
// Carries the series look (style, line work, coloring, avoid list) and the character's visual canon,
// and always asks for a transparent background.
import { entityBlock } from './compile.js';

export const SHEET_ORDER = ['Front', 'Left', 'Right', 'Three-quarter', 'Close-up'];
export const EXPRESSIONS = ['neutral', 'happy', 'laughing', 'sad', 'crying', 'angry', 'furious', 'scared', 'surprised', 'shocked', 'embarrassed', 'smug', 'determined', 'disgusted', 'tired', 'confused'];
export const CHIBI = ['neutral', 'happy', 'laughing', 'crying', 'angry', 'scared', 'shocked', 'embarrassed'];
export const SHEET_FRAMING = {
  Front: 'full body, front view, neutral A-pose',
  Left: 'full body, left side profile, facing left',
  Right: 'full body, right side profile, facing right',
  'Three-quarter': 'full body, three-quarter perspective view',
  'Close-up': 'head and shoulders close-up, front',
  Back: 'full body, back view',
  Expressions: `expression sheet: close-up head shots only (head and neck, front view, same size and eye line), in a tidy grid read left to right, top to bottom. First the standard-proportion heads, starting with neutral: ${EXPRESSIONS.join(', ')}. Then the full chibi (super-deformed) set of the same character: ${CHIBI.join(', ')}. No bodies, no labels`,
};
const NEUTRAL = 'Neutral expression, relaxed closed mouth, eyes forward.';
export const ISOLATE = 'isolated on a transparent background (PNG with alpha channel). No scenery, no floor, no cast shadow, no frame, no border';
const CANVAS = { '16:9': 'landscape 16:9', '3:2': 'landscape 3:2', '2:3': 'portrait 2:3', '1:1': 'square 1:1' };

const views = (e) => (e.data?.views || []).filter((v) => v.slot !== 'Sheet' && v.asset);
// True when the Appearance section says enough to draw from without asking for a concept.
export const hasLook = (e) => {
  const d = e.data || {};
  return ['build', 'face', 'hair', 'eyes', 'skin', 'marks'].some((k) => String(d[k] || '').trim()) || !!String(d.concept || '').trim();
};
export const hasArt = (e) => views(e).length > 0 || !!(e.data?.views || []).find((v) => v.slot === 'Sheet');

// part: { list: 'forms' | 'outfits', index, item? } for a transformation or outfit image.
export function characterJob(e, g, series, { slot, part, brief } = {}) {
  const s = series?.data || {}, d = e.data || {};
  const item = part ? part.item || (d[part.list] || [])[part.index] : null;
  if (part && !item) throw new Error('Item not found');
  const which = part ? 'Front' : slot || 'Front';
  const front = views(e).find((v) => v.slot === 'Front') || views(e).find((v) => v.slot !== which);
  const refs = front && (part || which !== 'Front') ? [front.asset] : [];

  let task;
  if (part) task = `Create a ${part.list === 'forms' ? 'transformation' : 'outfit'} design of ${e.name}${item.name ? ` in "${item.name}"` : ''}: ${SHEET_FRAMING.Front}, one character only.`;
  else if (which === 'Sheet') task = `Create a character turnaround model sheet of ${e.name}: exactly five separate views of the same character in ONE horizontal row, left to right: ${SHEET_ORDER.map((k) => SHEET_FRAMING[k]).join('; ')}. Same outfit, same scale and eye line in every full-body view, feet on one baseline, clear empty space between views, no view overlapping another.`;
  else task = `Create a character reference of ${e.name}: ${SHEET_FRAMING[which] || which}, ${which === 'Expressions' ? '' : 'one character only, '}consistent proportions.`;

  const aspect = part ? '2:3' : which === 'Sheet' ? '16:9' : which === 'Close-up' ? '1:1' : which === 'Expressions' ? '1:1' : '2:3';
  const show = [series?.name && `Series: ${series.name}${s.logline ? ` — ${String(s.logline).replace(/[.\s]+$/, '')}` : ''}`, s.genre?.length && `Genre: ${[].concat(s.genre).join(', ')}`, s.tone && `Tone: ${s.tone}`].filter(Boolean).join('. ');
  const style = [s.artStyle || 'anime character design, clean lineart, flat cel colors', s.lineWork && `line work: ${s.lineWork}`, s.coloring && `coloring: ${s.coloring}`].filter(Boolean).join('; ');
  const canon = entityBlock(e, g, { focus: 'visual', ...(part?.list === 'forms' ? { form: item.name } : {}), ...(part?.list === 'outfits' ? { outfit: item.name } : {}) }).split('\n').slice(1).join('\n');
  const focus = part ? [item.description, item.appearance, item.colors?.length && `Colors: ${item.colors.map((c) => [c.name, c.hex].filter(Boolean).join(' ')).join(', ')}`].filter(Boolean).join('\n') : '';

  const prompt = [
    task,
    show,
    `Art style: ${style}.`,
    canon && `Character design:\n${canon}`,
    which !== 'Expressions' && NEUTRAL,
    focus && `${part.list === 'forms' ? 'Transformation' : 'Outfit'}:\n${focus}`,
    brief && brief !== d.concept && `${part || which !== 'Sheet' ? 'This image' : 'Concept'}: ${brief}`,
    refs.length && `The attached image is the approved ${front.slot} design. Keep the face, hair, body proportions and colors identical${part ? '; change only what is described above' : ''}.`,
    `Background: ${which === 'Sheet' ? 'one character drawn five times' : which === 'Expressions' ? 'one character, many heads' : 'single character'}, ${ISOLATE}.`,
    `Canvas: ${CANVAS[aspect]}.`,
    `Avoid: ${[...new Set([s.negative, 'text, captions, labels, watermark, UI'].filter(Boolean).join(', ').split(/\s*,\s*/).filter(Boolean))].join(', ')}.`,
  ].filter(Boolean).join('\n');
  return { prompt, refs, aspect, transparent: true };
}
