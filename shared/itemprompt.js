// Prop art for weapons, tools and other items: the object alone, never a person holding or wearing it.
import { colorText } from './compile.js';
import { ISOLATE, designNotes } from './charprompt.js';

const bare = (t) => String(t || '').trim().replace(/[.;,\s]+$/, '');
export const NO_CHARACTER = 'The object only: no character, no person, no hands, no body parts, no mannequin, nobody holding or wearing it';

export function itemJob(e, g, series, { brief, notes } = {}) {
  const s = series?.data || {}, d = e.data || {};
  const kind = (d.kind || 'item').toLowerCase();
  const owner = g[d.owner] || Object.values(g).find((c) => c.type === 'character' && (c.data.gear || []).includes(e.id));
  const style = [bare(s.artStyle) || 'anime prop design, clean lineart, flat cel colors', s.lineWork && `line work: ${bare(s.lineWork)}`, s.coloring && `coloring: ${bare(s.coloring)}`].filter(Boolean).join('; ');
  const design = [
    d.appearance && bare(d.appearance),
    d.materials && `Materials: ${bare(d.materials)}`,
    d.size && `Size: ${bare(d.size)}`,
    d.palette?.length && `Colors: ${d.palette.map(colorText).join(', ')}`,
    d.summary && `What it is: ${bare(d.summary)}`,
    !d.appearance && d.description && `Description: ${bare(d.description).slice(0, 400)}`,
  ].filter(Boolean).join('\n');
  const refs = (d.images || []).map((x) => x.asset).filter(Boolean).slice(0, 1);
  const prompt = [
    `Create a prop design of ${e.name}, a ${kind}: the full object, centered, three-quarter view, every detail readable.`,
    series?.name && `Series: ${series.name}${s.genre?.length ? ` (${[].concat(s.genre).join(', ')})` : ''}.`,
    `Art style: ${style}.`,
    design && `Design:\n${design}`,
    owner && `Belongs to ${owner.name}; match their world and colors, but do not draw them.`,
    brief && `This image: ${brief}`,
    designNotes(notes),
    refs.length && 'The attached image is the current design of this object. Keep its shape, details and colors unless told otherwise.',
    `${NO_CHARACTER}.`,
    `Background: single object, ${ISOLATE}.`,
    'Canvas: square 1:1.',
    `Avoid: ${[...new Set([s.negative, 'people, characters, hands, text, captions, labels, watermark, UI'].filter(Boolean).join(', ').split(/\s*,\s*/).map(bare).filter(Boolean))].join(', ')}.`,
  ].filter(Boolean).join('\n');
  return { prompt, refs, aspect: '1:1', transparent: true };
}
