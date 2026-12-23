// Prop art for weapons, tools and other items: the object alone, never a person holding or wearing it.
import { colorText } from './compile.js';
import { ISOLATE, NO_PERSON, designNotes } from './charprompt.js';
import { crestOf } from './emblem.js';
import { rankName } from './uniforms.js';

const bare = (t) => String(t || '').trim().replace(/[.;,\s]+$/, '');
export const NO_CHARACTER = 'The object only: no character, no person, no hands, no body parts, no mannequin, nobody holding or wearing it';

// A uniform: the garments alone, front and back, so emblems on the back are fixed too.
export function uniformJob(e, g, series, { brief, notes } = {}) {
  const s = series?.data || {}, d = e.data || {};
  const style = [bare(s.artStyle) || 'anime character design, clean lineart, flat cel colors', s.lineWork && `line work: ${bare(s.lineWork)}`, s.coloring && `coloring: ${bare(s.coloring)}`].filter(Boolean).join('; ');
  const groups = (d.factions || []).map((id) => g[id]).filter(Boolean), places = (d.places || []).map((id) => g[id]).filter(Boolean);
  const ranks = (d.ranks || []).map((r) => rankName(r, g));
  const design = [
    d.description && bare(d.description),
    d.accessories && `Headwear and accessories: ${bare(d.accessories)}`,
    d.insignia && `Emblem: ${bare(d.insignia)}`,
    d.materials && `Materials: ${bare(d.materials)}`,
    d.palette?.length && `Colors: ${d.palette.map(colorText).join(', ')}`,
    ...groups.filter((f) => f.data.emblem).map((f) => `Emblem of ${f.name}: ${bare(f.data.emblem)}`),
    !d.palette?.length && groups[0]?.data.palette?.length && `Colors of ${groups[0].name}: ${groups[0].data.palette.map(colorText).join(', ')}`,
    d.occasion && `Worn: ${d.occasion.toLowerCase()}`,
  ].filter(Boolean).join('\n');
  const own = (d.images || []).map((x) => x.asset).filter(Boolean).slice(0, 1);
  // The real emblems go along, so the mark on the clothes is the group's own.
  const refs = [...own, ...groups.filter(crestOf).slice(0, 2).map((f) => ({ asset: crestOf(f), note: `the emblem of ${f.name}. Copy it exactly wherever the emblem appears` }))];
  const whose = [ranks.join(' and '), [...groups, ...places].map((x) => x.name).join(' and ')].filter(Boolean);
  const prompt = [
    `Create a uniform design of "${e.name}"${whose.length ? `, worn by ${ranks.length ? `the ${whose[0]} rank${whose[1] ? ` of ${whose[1]}` : ''}` : whose[0]}` : ''}: the complete uniform from headwear to shoes, shown twice side by side at the same scale, front view on the left and back view on the right.`,
    series?.name && `Series: ${series.name}${s.genre?.length ? ` (${[].concat(s.genre).join(', ')})` : ''}.`,
    `Art style: ${style}.`,
    design && `Design:\n${design}`,
    brief && `This image: ${brief}`,
    designNotes(notes),
    own.length && 'The attached image is the current design of this uniform. Keep its cut, details and colors unless told otherwise.',
    `${NO_PERSON}.`,
    `Background: uniform only, ${ISOLATE}.`,
    'Canvas: square 1:1.',
    `Avoid: ${[...new Set([s.negative, 'people, faces, hands, mannequin, text, captions, labels, watermark, UI'].filter(Boolean).join(', ').split(/\s*,\s*/).map(bare).filter(Boolean))].join(', ')}.`,
  ].filter(Boolean).join('\n');
  return { prompt, refs, aspect: '1:1', transparent: true };
}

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
