// Context compiler + lossless prompt optimizer.
// Picks only the facts a task needs (relevance), then packs them densely (compaction),
// then proves nothing selected was dropped (verification).
import { soundOf } from './onoma.js';
import { TYPES, fieldsOf, isEmpty, revealed } from './schema.js';
import { colorFacts, isMono } from './palette.js';
import { paramText } from './params.js';
import { relationText } from './relations.js';
import { autoLines, bondLines } from './bonds.js';
import { wearing, uniformText, givenTo, groupsOf, ranksOf, rankName, dressed } from './uniforms.js';
import { traitFacts } from './kin.js';
import { placeArt } from './world.js';
import { extraLines, extraLabel } from './filler.js';
import { styleWords } from './style.js';
import { lifeText, statusAt, storyOf } from './life.js';
import { growthOf, statGuide, statText } from './stats.js';
import { awake, giftGuide, giftLines, giftLook, groupGifts, lit, paramsWith } from './gifts.js';

export const tokens = (s) => Math.ceil(String(s || '').length / 4);

const flat = (v, g) => {
  if (isEmpty(v)) return '';
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? colorText(x) : refName(g, x))).filter(Boolean).join(', ');
  if (typeof v === 'object') return v.hex || '';
  return refName(g, v);
};
export const colorText = (c) => (c.name && /#[0-9a-f]{3,8}\b/i.test(c.name) ? c.name : [c.name, c.hex].filter(Boolean).join(' '));
const refName = (g, v) => (typeof v === 'string' && g?.[v] ? g[v].name : String(v));

// facts: [[label, value]] restricted to fields tagged for the given focus
export function entityFacts(e, g, { focus = 'story', point, outfit, form, abilities, mono } = {}) {
  if (!e) return [];
  const d = e.data || {};
  const want = (f) => focus === 'all' || f[focus];
  const out = [], who = e.type === 'character' && g && Object.values(g);
  for (const f of fieldsOf(e.type)) {
    // Status and events as they are at this point of the story, chapters' own entries included.
    if (who && f.k === 'status') { const s = want(f) && statusAt(e, who, point); if (s) out.push([f.label, s]); continue; }
    if (who && f.k === 'life') {
      if (want(f)) for (const x of storyOf(e, who, point).filter((x) => x.event)) { const at = [x.at.manga && `chapter ${x.at.manga}`, x.at.anime && `episode ${x.at.anime}`].filter(Boolean).join(', '); out.push(['Life event', `${at ? `${at}: ` : ''}${lifeText(x, g)}`]); }
      continue;
    }
    if (who && f.k === 'stats') { const s = want(f) && statText(e, g, point); if (s) out.push(['Stats', s]); continue; }
    if (who && f.k === 'growth') { if (focus === 'all') for (const x of growthOf(e, g)) out.push(['Stats grow', [[x.unlock?.manga && `chapter ${x.unlock.manga}`, x.unlock?.anime && `episode ${x.unlock.anime}`].filter(Boolean).join(', '), x.detail].filter(Boolean).join(': ')]); continue; }
    if (who && f.k === 'gifts') { if (want(f)) for (const x of giftLines(e, g, point)) out.push(['Special ability', x]); continue; }
    if (f.t === 'stats') { if (want(f)) { const v = Object.entries(d[f.k] || {}).filter(([k, n]) => g?.[k] && n).map(([k, n]) => `${g[k].name} +${n}`).join(', '); if (v) out.push([f.label, v]); } continue; }
    if (!want(f) || isEmpty(d[f.k]) || f.t === 'images' || f.k === 'unlock') continue;
    if (f.t === 'list') {
      let items = (d[f.k] || []).filter((x) => revealed(x.unlock, point));
      if (f.k === 'outfits') { const w = wearing(e, g, { outfit, point }); if (focus === 'all') items = items.slice(0, 1); else items = w?.kind === 'own' ? [w.item] : []; }
      if (f.k === 'forms') { if (!form) continue; items = items.filter((x) => x.name === form); }
      if (f.k === 'abilities' && abilities?.length) items = items.filter((x) => abilities.includes(x.name));
      if (f.k === 'relations') { // a scene lists only the relationships between the characters in it
        if (focus === 'all') for (const r of items) if (g?.[r.target]) out.push(['Relationship', relationText(r, e.name, g[r.target].name)]);
        continue;
      }
      for (const it of items) {
        const sub = f.of.filter((s) => s.t !== 'images' && s.t !== 'unlock' && !isEmpty(it[s.k]) && (focus !== 'visual' || ['name', 'description', 'appearance', 'visual', 'colors'].includes(s.k)));
        const name = it.name || it.rule || it.fact || '';
        const rest = sub.filter((s) => s.k !== 'name' && s.k !== 'rule').map((s) => flat(it[s.k], g)).filter(Boolean).join('; ');
        out.push([TYPES[e.type].sections.find((s) => s.fields.includes(f)).label.replace(/s$/, ''), [name, rest].filter(Boolean).join(': ')]);
      }
      continue;
    }
    if (f.parts) { out.push(...colorFacts(d, { mono, form })); continue; }
    const v = f.ranks ? d[f.k].map((r) => rankName(r, g)).join(', ') : flat(d[f.k], g);
    if (v) out.push([f.label, v]);
  }
  if (g && e.type === 'character') {
    if (focus === 'all' || focus === 'visual') out.push(...traitFacts(e, g, { mono }));
    if (focus === 'visual' && abilities?.length) { const now = awake(e, g, point); for (const x of awake(e, g)) if (abilities.includes(x.p.name)) { const look = giftLook(now.find((y) => y.p === x.p) || x, mono); if (look) out.push([`${x.p.name} in use`, look]); } }
    if (focus === 'visual') { const w = wearing(e, g, { outfit, point }); if (w?.kind === 'uniform') out.push(['Uniform', uniformText(w.u, e, g, { mono })]); }
    if (focus === 'all') for (const x of autoLines(e, g, point)) out.push(['Automatic relationship', x]);
    if (focus === 'all') for (const u of givenTo(e, g, point)) out.push(['Uniform', uniformText(u, e, g)]);
    const ran = new Set(groupsOf(e, g).flatMap((x) => groupGifts(x.e, g)).concat(awake(e, g).map((x) => x.p)).map((p) => p.id));
    if (focus !== 'visual') for (const p of Object.values(g)) {
      if (p?.type !== 'power' || ran.has(p.id) || !revealed(p.data?.unlock, point)) continue;
      const from = (p.data.factions || []).filter((id) => (d.affiliation || []).includes(id)).map((id) => g[id]?.name).filter(Boolean), uses = (p.data.users || []).includes(e.id);
      if (uses) out.push(['Power', [p.name, p.data.summary].filter(Boolean).join(': ')]);
      else if (from.length) out.push(['Known in their group', `${p.name} (${from.join(', ')})`]);
    }
    if (focus === 'all' || focus === 'story') for (const r of ranksOf(e, g)) if (r.group) out.push(['Rank', `${r.name} of ${r.group.name}`]);
  }
  if (g && (focus === 'all' || focus === 'story' || focus === 'visual')) {
    for (const { p, value } of paramsWith(e, g, point)) if (focus !== 'visual' || p.data.visual) out.push([p.name, paramText(value)]);
  }
  return out;
}

const packFacts = (facts) => {
  // merge repeated labels: "Ability: A; Ability: B" -> "Abilities: A | B"
  const m = new Map();
  for (const [k, v] of facts) m.set(k, m.has(k) ? m.get(k) + ' | ' + v : v);
  return [...m].map(([k, v]) => `${k}: ${v}`).join('\n');
};

export function entityBlock(e, g, opts) {
  const facts = entityFacts(e, g, opts);
  const head = e.name + (e.data?.epithet ? ` "${e.data.epithet}"` : '') + ` (${TYPES[e.type]?.label || e.type})`;
  return `## ${head}\n${packFacts(facts)}`.trim();
}

export function locationChain(id, g) {
  const chain = [];
  let cur = g[id]; const seen = new Set();
  while (cur && !seen.has(cur.id)) { seen.add(cur.id); chain.push(cur); cur = g[cur.data?.parent]; }
  return chain;
}

// Build context for any scene-like task.
// cast: [{id, outfit, form, abilities}], loc: id, focus, point
export function sceneContext(g, { series, cast = [], loc, focus = 'story', point, extra = [] }) {
  const parts = [];
  if (series?.data) {
    const s = series.data;
    const bits = focus === 'visual' ? [s.artStyle, s.lineWork, s.coloring] : [s.logline, s.tone, s.genre?.join?.(', ')];
    const line = bits.filter(Boolean).join(' | ');
    if (line) parts.push(`# ${series.name}\n${line}`);
  }
  const present = new Set(cast.map((c) => c.id));
  for (const c of cast) if (g[c.id]) parts.push(entityBlock(g[c.id], g, { focus, point, ...c }));
  if (focus !== 'visual') {
    const rel = bondLines([...present], g, point);
    if (rel.length) parts.push(`## Relationships\n${rel.join('\n')}`);
    if (focus === 'story' && series) parts.push(statGuide(cast.map((c) => g[c.id]).filter(Boolean), g, point), giftGuide(cast.map((c) => g[c.id]).filter(Boolean), g, point));
  }
  if (loc && g[loc]) {
    const [here, ...up] = locationChain(loc, g);
    parts.push(entityBlock(here, g, { focus, point }) + (up.length ? `\nWithin: ${up.map((x) => x.name).join(' › ')}` : ''));
    const world = g[here.data?.world] || up.map((x) => g[x.data?.world]).find(Boolean);
    if (world && focus !== 'voice') parts.push(entityBlock(world, g, { focus, point }));
  }
  for (const id of extra) if (g[id]) parts.push(entityBlock(g[id], g, { focus, point }));
  return parts.filter(Boolean).join('\n\n');
}

// ---------- Lossless optimizer ----------
const FILLER = [
  /\b(please|kindly)\b[,]?\s*/gi,
  /\b(i want you to|i would like you to|i need you to|can you|could you|make sure (to|that)|be sure to|try to)\s+/gi,
  /\b(very|really|extremely|super|highly) (detailed)\b/gi,
  /\b(basically|actually|just|simply)\s+/gi,
];
const STOP = new Set('a an the and or of to in on at for with by from is are be as it its this that these those into over under very really just please kindly basically actually simply i you we can could would like want need make sure try'.split(' '));
const words = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}#'-]+/gu) || []).filter((w) => !STOP.has(w));

export function optimizePrompt(input) {
  // Quoted text is lettering or a line of dialogue: it passes through word for word.
  const quotes = [];
  let s = String(input || '').replace(/\r/g, '').replace(/"[^"\n]*"/g, (q) => `\uE000${quotes.push(q) - 1}\uE001`);
  for (const re of FILLER) s = s.replace(re, (m, a, b, c) => (/detailed/i.test(m) ? 'highly detailed' : ''));
  // dedupe identical lines, then identical comma phrases within a line
  const seenLine = new Set();
  s = s.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter((l) => {
    const key = l.toLowerCase();
    if (!l) return true;
    if (seenLine.has(key)) return false;
    seenLine.add(key); return true;
  }).map((l) => {
    const seen = new Set();
    return l.split(/,\s*/).filter((p) => { const k = p.trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }).join(', ');
  }).join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+([.,;:])/g, '$1').trim().replace(/\uE000(\d+)\uE001/g, (m, i) => quotes[i]);
  const before = new Set(words(input)), after = new Set(words(s));
  const missing = [...before].filter((w) => !after.has(w));
  if (missing.length) return { text: String(input).trim(), before: tokens(input), after: tokens(input), lossless: true, missing: [] };
  return { text: s, before: tokens(input), after: tokens(s), lossless: true, missing };
}

// Every selected fact must survive into the final prompt.
export function verify(prompt, facts) {
  const low = prompt.toLowerCase();
  const missing = facts.filter(([, v]) => v && !low.includes(String(v).toLowerCase().slice(0, 40)));
  return { ok: !missing.length, missing };
}

// ---------- Prompt builders ----------
export const castVisual = (g, cast, point, { mono } = {}) => cast.filter((c) => g[c.id]).map((c) => {
  const e = g[c.id];
  const f = entityFacts(e, g, { focus: 'visual', point, mono, ...c });
  return `${e.name}: ${f.map(([k, v]) => `${k.toLowerCase()} ${v}`).join(', ')}`;
});

// A panel's lines are instructions: the image model draws them into the art, word for word.
const CLEAN_ART = 'No text, no speech balloons, no sound effects, no captions, no lettering, leave clear space for balloons added later';
const letteringOf = (g, frame) => (frame.dialogue || []).filter((d) => d.text?.trim()).map((d) => {
  // A described sound is lettered as the sound itself, or left out.
  const text = `"${d.text.trim().replace(/\s+/g, ' ').replace(/["“”]/g, "'")}"`;
  if (d.kind === 'sfx') { const sound = soundOf(d.text); return sound && `Sound effect drawn as large hand-inked manga lettering that is part of the art, following the action: "${sound}"`; }
  if (d.kind === 'caption') return `Caption box: ${text}`;
  return `${d.kind === 'thought' ? 'Thought' : 'Speech'} balloon${g[d.speaker] ? ` from ${g[d.speaker].name}` : extraLabel(d.speaker) ? ` from the ${extraLabel(d.speaker)}` : ''}: ${text}`;
}).filter(Boolean);
const letteringLines = (said, rtl) => said.length
  ? [...said, ...(said.length > 1 ? [`This page reads from ${rtl ? 'right to left: place the first line highest and furthest right, each next one lower or further left' : 'left to right: place the first line highest and furthest left, each next one lower or further right'}`] : []), 'Draw this lettering into the art in reading order, spelled exactly as written, nothing else written', 'Keep balloons and boxes small, whole and inside the frame, over empty background, never covering faces, hands or the main action']
  : ['No text, no speech balloons, no sound effects'];
// "Never draw text" would contradict the lettering, so those words drop out of the avoid list.
const TEXT_WORD = /^(any |no |all )?(text|words?|letters?|lettering|captions?|dialogue|typography|sound effects|sfx|((speech|thought|word|text) )?(balloons?|bubbles?))$/i;
const allowText = (list) => String(list || '').split(/\s*,\s*/).filter((x) => x && !TEXT_WORD.test(x.trim())).join(', ');

// Hand-edited panel prompts saved when balloons were laid over the art still ask for none: swap in the panel's lines.
export function reletter(g, frame, prompt, rtl) {
  if (!prompt?.includes(CLEAN_ART)) return prompt;
  const said = letteringOf(g, frame);
  const out = prompt.replace(CLEAN_ART, () => letteringLines(said, rtl).join('\n'));
  return said.length ? out.replace(/^Avoid: (.*)$/m, (m, list) => { const keep = allowText(list); return keep ? `Avoid: ${keep}` : ''; }).trim() : out;
}

export function framePrompt(g, { series, frame, medium = 'manga', point, color, staging = [], rtl }) {
  const s = series?.data || {};
  const style = styleWords(s, medium, { webtoon: color });
  const loc = frame.location && g[frame.location];
  const locFacts = loc ? entityFacts(loc, g, { focus: 'visual', point }).map(([, v]) => v) : [];
  const named = (frame.cast || []).filter((c) => g[c.id]).map((c) => g[c.id].name);
  const said = medium === 'manga' ? letteringOf(g, frame) : [];
  const avoid = said.length ? allowText(s.negative) : s.negative;
  const lines = [
    style.filter(Boolean).join(', '),
    medium === 'manga' ? 'One single panel illustration, one continuous shot filling the frame, no panel borders, no gutters, no comic page layout' : 'One single frame of a TV anime episode, filling the picture edge to edge, no borders, no split screen',
    [frame.shot && (/shot|view|pov|insert|over/i.test(frame.shot) ? frame.shot : frame.shot + ' shot'), frame.angle].filter(Boolean).join(', '),
    frame.action,
    ...staging,
    ...castVisual(g, lit(g, dressed(g, frame, point), frame.action, point), point, { mono: medium === 'manga' && !color && isMono(style[0]) }),
    ...extraLines(frame, point?.at),
    loc ? `Setting: ${loc.name}${locFacts.length ? ', ' + locFacts.join(', ') : ''}${frame.time ? ', ' + frame.time : ''}` : frame.time,
    frame.mood ? `Mood: ${frame.mood}` : '',
    named.length ? `Only named characters in this shot: ${named.join(', ')}` : 'No main characters in this shot',
    'Anyone else is an anonymous background extra: plain generic clothing, simple unremarkable faces, no distinctive hair, headbands or gear, never a character from an existing anime or manga',
    ...(medium === 'manga' ? letteringLines(said, rtl) : ['No text, no speech balloons, no captions, no lettering']),
    avoid ? `Avoid: ${avoid}` : '',
  ];
  return optimizePrompt(lines.filter(Boolean).join('\n')).text;
}

export function refImages(g, frame) {
  const out = [];
  for (const c of frame.cast || []) {
    const e = g[c.id]; if (!e) continue;
    const views = e.data?.views || [];
    const o = (e.data?.outfits || []).find((x) => x.name === c.outfit);
    const fm = (e.data?.forms || []).find((x) => x.name === c.form);
    const pick = (fm?.image?.[0]) || (o?.image?.[0]) || views.find((v) => v.slot === 'Front') || views.find((v) => v.slot !== 'Sheet');
    if (pick) out.push(pick.asset || pick);
  }
  out.push(placeArt(g[frame.location], { time: frame.time, text: [frame.action, frame.summary].filter(Boolean).join(' ') }));
  return out.filter(Boolean).slice(0, 6);
}
