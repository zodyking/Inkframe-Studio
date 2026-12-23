// The world as writers and artists need it: which places are inside, beside and tied to which, what each
// one looks like at a given moment, and what is still blank.
import { isEmpty, revealed } from './schema.js';
import { plain } from './rich.js';

const text = (v) => (typeof v === 'string' ? plain(v).replace(/\s+/g, ' ').trim() : '');
const clip = (s, n) => { const t = text(s); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };

// ---------- Which place belongs where ----------
export const inWorld = (l, wid, g) => { let c = l, n = 0; while (c && n++ < 20) { if (c.data.world === wid) return true; if (c.data.world) return false; c = g[c.data.parent]; } return false; };
export const isInside = (l, id, g) => { let c = g[l?.data.parent], n = 0; while (c && n++ < 20) { if (c.id === id) return true; c = g[c.data.parent]; } return false; };
export const worldOf = (l, g) => { let c = l, n = 0; while (c && n++ < 20) { if (g[c.data.world]) return g[c.data.world]; c = g[c.data.parent]; } return null; };
export const placesIn = (wid, g) => Object.values(g).filter((e) => e.type === 'location' && inWorld(e, wid, g));

// ---------- Maps ----------
// A world has one main map, whose pins and borders are stored on the places themselves. A map of one place
// (data.of) keeps its own, because the same shop sits somewhere else on the village map than on the world map.
export const GEO = ['pin', 'area', 'islands'];
export const mapsOf = (wid, g) => Object.values(g).filter((e) => e.type === 'map' && e.data.world === wid).sort((a, b) => !!a.data.of - !!b.data.of || a.name.localeCompare(b.name));
export const geoOf = (map, l) => (map?.data.of ? map.data.places?.[l.id] || {} : l.data);
// Every closed border of a region: its main land first, then its islands.
export const ringsOf = (d) => (d?.area?.length ? [d.area, ...(d.islands || [])] : []);

// Do two regions share a border? Points are normalized; near = how far apart still counts as touching.
export function touching(a, b, near = 0.012) {
  const A = ringsOf(a).flat(), B = ringsOf(b).flat();
  if (!A.length || !B.length) return false;
  const box = (P) => P.reduce((r, [x, y]) => [Math.min(r[0], x), Math.min(r[1], y), Math.max(r[2], x), Math.max(r[3], y)], [1, 1, 0, 0]);
  const p = box(A), q = box(B);
  if (p[0] - near > q[2] || q[0] - near > p[2] || p[1] - near > q[3] || q[1] - near > p[3]) return false;
  const some = A.filter(([x, y]) => x > q[0] - near && x < q[2] + near && y > q[1] - near && y < q[3] + near);
  return some.some(([x, y]) => B.some(([u, v], i) => {
    const [s, t] = B[(i + 1) % B.length], dx = s - u, dy = t - v, len = dx * dx + dy * dy;
    const k = len && len < 0.25 ? Math.max(0, Math.min(1, ((x - u) * dx + (y - v) * dy) / len)) : 0;
    return Math.hypot(x - u - k * dx, y - v - k * dy) < near;
  }));
}
export const bordersOf = (l, all) => all.filter((x) => x.id !== l.id && x.data.parent !== l.id && l.data.parent !== x.id && (x.data.parent || '') === (l.data.parent || '') && touching(l.data, x.data));

// ---------- The world on paper ----------
// Everything a writer needs to set a story here, most important places first, inside a size limit.
export function worldBook(g, { max = 5000, point } = {}) {
  const all = Object.values(g), places = all.filter((e) => e.type === 'location');
  if (!places.length) return '';
  const name = (id) => g[id]?.name, kids = (id) => places.filter((l) => l.data.parent === id);
  const roots = places.filter((l) => !g[l.data.parent]);
  const full = (l) => {
    const d = l.data, near = d.area?.length ? bordersOf(l, places).map((x) => x.name) : [];
    const ties = (d.ties || []).filter((t) => name(t.target) && t.is).map((t) => `${t.is} with ${name(t.target)}${t.detail ? ` (${text(t.detail)})` : ''}`);
    return [clip(d.summary, 220), d.government && `Rule: ${text(d.government)}${name(d.ruler) ? `, ${name(d.ruler)}` : ''}.`, !d.government && name(d.ruler) && `Ruler: ${name(d.ruler)}.`,
      d.culture && `Culture: ${clip(d.culture, 140)}`, d.tensions && `Tensions: ${clip(d.tensions, 200)}`, ties.length && `Ties: ${ties.join('; ')}.`, near.length && `Borders ${near.join(', ')}.`].filter(Boolean).join(' ');
  };
  const scenes = (l) => (l.data.scenes || []).filter((s) => s.name && revealed(s.unlock, point)).map((s) => `${text(s.name)}${s.hook ? ` (${clip(s.hook, 110)})` : ''}`);
  const rows = [];
  const walk = (l, depth, seen) => {
    if (seen.has(l.id)) return; seen.add(l.id);
    const pad = '  '.repeat(depth), rich = depth === 0 || kids(l.id).length || l.data.ties?.length, sc = scenes(l), kind = l.data.kind ? ` (${l.data.kind})` : '';
    const body = rich ? full(l) : clip(l.data.summary, 110);
    rows.push({ rank: depth, long: `${pad}- ${l.name}${kind}${body ? `: ${body}` : ''}${sc.length ? ` Scenes: ${sc.join('; ')}.` : ''}`, short: `${pad}- ${l.name}${kind}` });
    for (const k of kids(l.id)) walk(k, depth + 1, seen);
  };
  const seen = new Set(); roots.forEach((l) => walk(l, 0, seen));
  // Too long: the deepest places drop to their names first, then drop out.
  const size = (list) => list.reduce((n, r) => n + r.length + 1, 0);
  const out = rows.map((r) => r.long);
  for (let depth = 6; depth >= 0 && size(out) > max; depth--) for (let i = rows.length - 1; i >= 0 && size(out) > max; i--) if (rows[i].rank === depth) out[i] = rows[i].short;
  let left = max, cut = 0;
  const kept = out.filter((r) => { left -= r.length + 1; if (left >= 0) return true; cut++; return false; });
  return `PLACES (use these; keep who borders, rules and opposes whom):\n${kept.join('\n')}${cut ? `\n- and ${cut} more` : ''}`;
}

// ---------- Scenes of a place ----------
export const VIEWS = [
  { id: 'Establishing', ask: 'wide establishing view that shows the whole place in its landscape, readable silhouette and main landmarks' },
  { id: 'Street level', ask: 'eye-level view from inside the place, walking into it, buildings and ground up close, depth down the street or path' },
  { id: 'Interior', ask: 'inside its most important building, whole room visible, furniture, light source and exits clear' },
  { id: 'From above', ask: "high bird's-eye view that shows the layout, streets, walls and water" },
  { id: 'Landmark', ask: 'its best-known landmark, seen from a low angle, filling the frame' },
  { id: 'Edge', ask: 'the way in: gate, border post, harbor or road, seen by somebody arriving' },
];
export const TIMES = ['Day', 'Dawn', 'Dusk', 'Night', 'Rain', 'Snow', 'Fog'];
const view = (id) => VIEWS.find((v) => v.id === id);
const LIGHT = { Day: 'clear midday light', Dawn: 'low cool sunrise light, long shadows, mist', Dusk: 'warm sunset light, long shadows, first lamps lit', Night: 'night, moonlight and lamplight, dark sky', Rain: 'heavy rain, wet reflective ground, grey sky', Snow: 'snowfall, snow on roofs and ground', Fog: 'thick fog, near shapes clear, far ones fading' };

const facts = (l) => ['summary', 'climate', 'architecture'].map((k) => text(l?.data[k]).replace(/\.$/, '')).filter(Boolean);
// The nation a place is in lends it its climate and way of building where the place says nothing itself.
const inherited = (l, g) => {
  const up = []; let c = g[l.data.parent], n = 0; while (c && n++ < 8) { up.push(c); c = g[c.data.parent]; }
  const from = (k) => (isEmpty(l.data[k]) ? up.find((x) => !isEmpty(x.data[k])) : null), out = [];
  for (const k of ['climate', 'architecture']) { const x = from(k); if (x) out.push(`${k} of ${x.name}: ${text(x.data[k])}`); }
  return { up, out };
};

// Prompt for a picture of a place with nobody in it. scene: an entry of data.scenes; view, time: used when there is none.
export function mockupPrompt(g, { series, loc, scene, view: v, time }) {
  const s = series?.data || {}, { up, out } = inherited(loc, g), w = worldOf(loc, g), t = scene?.time || time || 'Day';
  const angle = view(scene?.view || v) || VIEWS[0];
  const marks = (loc.data.landmarks || []).filter((x) => x.name).slice(0, 5).map((x) => `${text(x.name)}${x.detail ? `, ${text(x.detail)}` : ''}`);
  const colors = (loc.data.palette || []).map((c) => [c.name, c.hex].filter(Boolean).join(' ')).filter(Boolean);
  return [
    `Background art for an anime and manga series: ${scene?.name ? `${text(scene.name)}, in ${loc.name}` : loc.name}${loc.data.kind ? ` (${loc.data.kind.toLowerCase()}${up[0] ? ` in ${up[0].name}` : ''})` : ''}`,
    angle.ask,
    [s.artStyle, s.animeStyle || 'anime background art, painterly, clean shapes', s.coloring].filter(Boolean).join(', '),
    scene?.look && text(scene.look),
    ...facts(loc), ...out,
    marks.length && `Landmarks: ${marks.join('; ')}`,
    w && [w.data.era, w.data.visualStyle, w.data.tone].map(text).filter(Boolean).join(', '),
    LIGHT[t] || t,
    colors.length && `Palette: ${colors.join(', ')}`,
    'No people, no characters, no text, no labels, no frame. One single picture, edge to edge',
    s.negative && `Avoid: ${s.negative}`,
  ].filter(Boolean).join('\n');
}

const pic = (x) => x?.asset || (typeof x === 'string' ? x : '');
export const artOf = (loc) => (loc?.data.images || []).map(pic).find(Boolean) || (loc?.data.scenes || []).flatMap((s) => (s.image || []).map(pic)).find(Boolean) || '';
const TIME_WORDS = { Dawn: /dawn|sunrise|early morning/i, Dusk: /dusk|sunset|evening|twilight|golden/i, Night: /night|midnight|moon/i, Rain: /rain|storm/i, Snow: /snow|blizzard/i, Fog: /fog|mist/i, Day: /day|noon|morning|afternoon/i };
export const timeOf = (t) => Object.keys(TIME_WORDS).find((k) => TIME_WORDS[k].test(String(t || ''))) || '';
// The picture of a place that fits a shot best: a scene named in the text, then one at the same hour, then the main picture.
export function placeArt(loc, { time, text: said } = {}) {
  if (!loc) return '';
  const low = String(said || '').toLowerCase(), at = timeOf(time);
  const drawn = (loc.data.scenes || []).filter((s) => (s.image || []).some(pic)), art = (s) => pic(s.image.find(pic));
  const named = low && drawn.find((s) => text(s.name).length > 3 && low.includes(text(s.name).toLowerCase()));
  if (named) return art(named);
  const main = (loc.data.images || []).filter(pic);
  const same = at && at !== 'Day' && main.find((x) => x.time === at);
  return pic(same || main[0]) || artOf(loc);
}

// References that keep a new picture in the same world: this place first, else a neighbor in the same nation.
export function mockupRefs(g, loc, { scene } = {}) {
  const own = (loc.data.images || []).map(pic).find(Boolean) || (loc.data.scenes || []).filter((s) => s.id !== scene?.id).flatMap((s) => (s.image || []).map(pic)).find(Boolean);
  if (own) return [{ asset: own, note: `${loc.name}, already drawn. Keep its architecture, materials, colors and way of drawing; show the view asked for, not this one` }];
  const near = [g[loc.data.parent], ...Object.values(g).filter((x) => x.type === 'location' && x.id !== loc.id && x.data.parent && x.data.parent === loc.data.parent)].find((x) => x && artOf(x));
  return near ? [{ asset: artOf(near), note: `${near.name}, from the same part of the world. Match only the way of drawing and building; this is a different place` }] : [];
}

// ---------- How far along ----------
const CORE = ['summary', 'climate', 'culture', 'architecture'];
export const blanksOf = (l) => CORE.filter((k) => isEmpty(l.data[k]));
export const isWritten = (l) => blanksOf(l).length <= 1;
export const worldState = (wid, g) => {
  const locs = placesIn(wid, g), main = mapsOf(wid, g).find((m) => !m.data.of);
  return { map: !!main, places: locs.length, onMap: locs.filter((l) => l.data.pin || l.data.area?.length).length, written: locs.filter(isWritten).length, drawn: locs.filter(artOf).length, scenes: locs.reduce((n, l) => n + (l.data.scenes || []).length, 0) };
};

// A script scene that opens in this place, ready to add to a chapter or episode.
export const scriptScene = (loc, scene, id) => ({ id, heading: scene?.name ? `${text(scene.name)}, ${loc.name}` : loc.name, location: loc.id, time: scene?.time || '', summary: text(scene?.hook), beats: [] });
