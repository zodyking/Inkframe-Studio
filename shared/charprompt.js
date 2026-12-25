// Character art prompts: one builder for API generation and for copy-to-ChatGPT.
// Carries the series look (style, line work, coloring, avoid list) and the character's visual canon,
// and always asks for a transparent background.
import { entityBlock, colorText } from './compile.js';
import { lockedOf } from './palette.js';
import { likenessOf } from './seen.js';
import { wearing, uniformPic } from './uniforms.js';

export const NO_PERSON = 'The outfit only: no character, no person, no face, no head, no hands, no skin, no mannequin; garments shaped as if worn by an invisible body (ghost mannequin)';

const bare = (t) => String(t || '').trim().replace(/[.;,\s]+$/, '');

// Model sheet panels, left to right. The splitter uses the same order.
export const SHEET_ORDER = ['Front', 'Left', 'Right', 'Three-quarter', 'Back', 'Close-up'];
export const EXPRESSIONS = ['neutral', 'happy', 'laughing', 'sad', 'crying', 'angry', 'furious', 'scared', 'surprised', 'shocked', 'embarrassed', 'smug', 'determined', 'disgusted', 'tired', 'confused'];
export const CHIBI = ['neutral', 'happy', 'laughing', 'crying', 'angry', 'scared', 'shocked', 'embarrassed'];
export const SHEET_FRAMING = {
  Front: 'full body, front view, neutral A-pose',
  Left: 'full body, true 90-degree side profile showing the character\'s LEFT side, nose pointing to the left edge of the image, face and chest seen from the side (not the back)',
  Right: 'full body, true 90-degree side profile showing the character\'s RIGHT side, nose pointing to the right edge of the image, face and chest seen from the side (not the back)',
  'Three-quarter': 'full body, three-quarter front view, body turned about 45 degrees, both eyes visible',
  Back: 'full body, back view, seen directly from behind, face not visible',
  'Close-up': 'face close-up, head and shoulders, front view, larger scale than the full-body views',
  Expressions: `expression sheet: close-up head shots only (head and neck, front view, same size and eye line), in an even grid of 6 columns and 4 rows read left to right, top to bottom. Every head is centered in its own cell with all of its hair, ears, horns and accessories inside, filling at most 70% of the cell, with clear empty space on every side: no hair touches or overlaps a neighbour. First the standard-proportion heads, starting with neutral: ${EXPRESSIONS.join(', ')}. Then the full chibi (super-deformed) set of the same character: ${CHIBI.join(', ')}. No bodies, no labels`,
};
const NEUTRAL = 'Neutral expression, relaxed closed mouth, eyes forward.';
export const ISOLATE = 'isolated on a transparent background (PNG with alpha channel). No scenery, no floor, no cast shadow, no frame, no border';
const CANVAS = { '16:9': 'landscape 16:9', '3:2': 'landscape 3:2', '2:3': 'portrait 2:3', '1:1': 'square 1:1' };

const TRUE_WIDTH = 'The body keeps its real proportions in every view: a long or wide body (four legs, wings, a tail, big hair, wide clothes) takes all the width it needs and is never shortened, squeezed or bent to fit.';
// Bodies longer or wider than they are tall, which a portrait canvas would squeeze. A wrong guess only leaves empty space.
const WIDE = /\b(horse|pony|stallion|mare|foal|unicorn|pegasus|centaur|kirin|qilin|donkey|mule|zebra|camel|cow|bull|ox|bison|buffalo|yak|deer|stag|elk|moose|antelope|goat|sheep|ram|boar|pig|hog|elephant|mammoth|rhino\w*|hippo\w*|wolf|wolves|dog|hound|fox|kitsune|cat|lion|lioness|tiger|panther|leopard|jaguar|bear|dragon|wyvern|drake|wyrm|serpent|snake|naga|lamia|lizard|gecko|crocodile|alligator|turtle|tortoise|dinosaur|raptor|griffin|gryphon|hippogriff|chimera|manticore|sphinx|cerberus|bird|eagle|hawk|falcon|raven|crow|owl|phoenix|swan|crane|bat|spider|scorpion|crab|insect|beetle|moth|whale|shark|dolphin|fish|quadruped\w*|four[- ]legged|on all fours|winged|wings|wingspan|long[- ]bodied)s?\b/i;
const wideBody = (...text) => WIDE.test(text.filter(Boolean).join(' '));

const views = (e) => (e.data?.views || []).filter((v) => v.slot !== 'Sheet' && v.asset);
// True when the Appearance section says enough to draw from without asking for a concept.
export const hasLook = (e) => {
  const d = e.data || {};
  return ['build', 'face', 'hair', 'eyes', 'skin', 'marks'].some((k) => String(d[k] || '').trim()) || !!String(d.concept || '').trim() || likenessOf(e).length > 0;
};
export const hasArt = (e) => views(e).length > 0 || !!(e.data?.views || []).find((v) => v.slot === 'Sheet');

// Optional per-generation design instructions, typed in the Generate popup.
export const designNotes = (notes) => {
  const t = String(notes || '').trim().replace(/\s*\n+\s*/g, '; ').replace(/[.;\s]+$/, '');
  return t ? `Design instructions (follow these over the defaults above): ${t}.` : '';
};

// outfit: what they wear in this picture (an outfit's name or a uniform's id); otherwise what they wear by default.
// part: { list: 'forms' | 'outfits', index, item? } for a transformation or outfit image.
export function characterJob(e, g, series, { slot, part, brief, notes, outfit: wear } = {}) {
  const s = series?.data || {}, d = e.data || {};
  const item = part ? part.item || (d[part.list] || [])[part.index] : null;
  if (part && !item) throw new Error('Item not found');
  const which = part ? 'Front' : slot || 'Front';
  // Expressions are drawn from the face close-up; everything else from the Front view.
  const want = which === 'Expressions' ? ['Close-up', 'Front'] : ['Front'];
  const front = want.map((k) => views(e).find((v) => v.slot === k)).find(Boolean) || views(e).find((v) => v.slot !== which);
  const like = likenessOf(e)[0];
  // No approved design yet: draw from the likeness photo instead.
  const refs = front && (part || which !== 'Front') ? [front.asset] : like ? [like] : [];
  const fromLike = !!like && refs[0] === like;
  // Bust shots included: collars and headbands belong to the uniform.
  const clothes = part?.list === 'outfits' ? null : wearing(e, g, { outfit: wear });
  const uniform = clothes?.kind === 'uniform' ? uniformPic(clothes.u) : null, base = refs.length;
  if (uniform) refs.push(uniform);

  let task;
  const outfit = part?.list === 'outfits';
  if (outfit) task = `Create an outfit design${item.name ? ` of "${item.name}"` : ''} for ${e.name}: the full outfit and accessories, front view, head to shoes. ${NO_PERSON}.`;
  else if (part) task = `Create a transformation design of ${e.name}${item.name ? ` in "${item.name}"` : ''}: ${SHEET_FRAMING.Front}, one character only.`;
  else if (which === 'Sheet') {
    const n = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'][SHEET_ORDER.length - 1];
    task = `Create a character turnaround model sheet of ${e.name}: exactly ${n} separate panels of the same character in ONE image, in two rows of three, each row left to right:\n${SHEET_ORDER.map((k, i) => `${i % 3 ? '' : `${i ? 'Bottom' : 'Top'} row:\n`}${i + 1}. ${k}: ${SHEET_FRAMING[k]}`).join('\n')}\nAll ${SHEET_ORDER.length} panels are required; do not skip the back view or the face close-up, and do not repeat a view. Same outfit in every panel. Full-body views share one scale; views in the same row share eye line and foot baseline. ${TRUE_WIDTH} If space is short, draw every full-body view smaller by the same amount. Wide empty space between panels, nothing touches or overlaps, and no panel borders, dividing lines, numbers or labels are drawn.`;
  }
  else task = `Create a character reference of ${e.name}: ${SHEET_FRAMING[which] || which}, ${which === 'Expressions' ? '' : 'one character only, '}consistent proportions.`;

  const wide = !outfit && wideBody(d.species, d.build, ...(part ? [item.name, item.description, item.appearance] : [d.concept, brief]));
  const upright = wide ? (['Left', 'Right', 'Three-quarter'].includes(which) ? '3:2' : '1:1') : '2:3';
  const aspect = part ? upright : ['Sheet', 'Expressions'].includes(which) ? '3:2' : which === 'Close-up' ? '1:1' : upright;
  const show = [series?.name && `Series: ${series.name}${s.logline ? ` — ${String(s.logline).replace(/[.\s]+$/, '')}` : ''}`, s.genre?.length && `Genre: ${[].concat(s.genre).join(', ')}`, s.tone && `Tone: ${s.tone}`].filter(Boolean).join('. ');
  const style = [bare(s.artStyle) || 'anime character design, clean lineart, flat cel colors', s.lineWork && `line work: ${bare(s.lineWork)}`, s.coloring && `coloring: ${bare(s.coloring)}`].filter(Boolean).join('; ');
  const canon = entityBlock(e, g, { focus: 'visual', ...(part?.list === 'forms' ? { form: item.name } : {}), ...(part?.list === 'outfits' ? { outfit: item.name } : wear ? { outfit: wear } : {}) }).split('\n').slice(1).join('\n');
  const focus = part ? [item.description, item.appearance, item.colors?.length && `Colors: ${item.colors.map(colorText).join(', ')}`].filter(Boolean).join('\n') : '';

  const fit = [d.height, d.build].map(bare).filter(Boolean).join(', ');
  const prompt = [
    task,
    show,
    `Art style: ${style}.`,
    outfit ? fit && `Sized for the wearer: ${fit}.` : canon && `Character design:\n${canon}`,
    !outfit && which !== 'Expressions' && NEUTRAL,
    wide && (part || !['Sheet', 'Close-up', 'Expressions'].includes(which)) && TRUE_WIDTH,
    focus && `${part.list === 'forms' ? 'Transformation' : 'Outfit'}:\n${focus}`,
    brief && brief !== d.concept && `${part || which !== 'Sheet' ? 'This image' : 'Concept'}: ${brief}`,
    designNotes(notes),
    outfit && refs.length && `The attached image shows ${e.name}; use it only for art style and color harmony. ${NO_PERSON}.`,
    !outfit && fromLike && `The attached photo is the likeness reference. Draw ${e.name} in its likeness: keep the recognizable face shape, features, hairstyle, hair and eye color, skin tone and build, redrawn as an original character in the art style above${part ? '' : ' with the clothing described above, or the clothing in the photo if none is described'}.`,
    !outfit && base > 0 && !fromLike && `The ${uniform ? 'first ' : ''}attached image is the approved ${front.slot} design. Keep the face, hair, body proportions and colors identical${part ? '; change only what is described above' : clothes?.kind === 'uniform' || wear ? `, but dress ${e.name} in the ${clothes?.name}` : ''}.`,
    !outfit && base > 0 && lockedOf(d).length > 0 && `Where the ${uniform ? 'first ' : ''}attached image differs from the locked colors, the locked colors win${part?.list === 'forms' ? ', except where the transformation changes them' : ''}.`,
    uniform && `The ${base ? 'last ' : ''}attached image is the ${clothes.name} uniform. ${e.name} wears exactly this: same garments, emblem and colors, and nothing else is taken from that image.`,
    `Background: ${outfit ? 'outfit only' : which === 'Sheet' ? `one character drawn ${SHEET_ORDER.length} times` : which === 'Expressions' ? 'one character, many heads' : 'single character'}, ${ISOLATE}.`,
    `Canvas: ${CANVAS[aspect]}.`,
    `Avoid: ${[...new Set([s.negative, outfit && 'people, faces, hands, mannequin', 'text, captions, labels, watermark, UI'].filter(Boolean).join(', ').split(/\s*,\s*/).map(bare).filter(Boolean))].join(', ')}.`,
  ].filter(Boolean).join('\n');
  // Six figures on one canvas need the larger size to stay sharp.
  return { prompt, refs, aspect, transparent: true, ...(!part && which === 'Sheet' ? { resolution: '2K' } : {}) };
}
