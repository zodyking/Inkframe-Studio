// Validates the model's world plan so the UI only ever sees safe, in-range values.
export const SHAPES = ['continents', 'twin', 'pangaea', 'archipelago', 'ring'];
const CLIMATES = ['temperate', 'tropical', 'arid', 'frozen'];
const STYLES = ['parchment', 'atlas', 'anime', 'ink'];
const REGION = ['Continent', 'Nation', 'Region', 'Province', 'Realm', 'Wilderness'];
const PLACE = ['City', 'Town', 'Village', 'Landmark', 'Building', 'Wilderness', 'District'];

const clamp = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
const one = (v, list, d) => (list.includes(String(v).toLowerCase()) ? String(v).toLowerCase() : list.find((x) => x.toLowerCase() === String(v).toLowerCase()) || d);
const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : undefined);
const str = (v, n = 600) => (typeof v === 'string' ? v.trim().slice(0, n) : undefined);

export function normalizePlan(raw, { nations = 6 } = {}) {
  const m = raw.map || {};
  const map = {
    shape: one(m.shape, SHAPES, 'continents'), climate: one(m.climate, CLIMATES, 'temperate'), style: one(m.style, STYLES, 'parchment'),
    sea: clamp(m.sea, 0.35, 0.66, 0.52), rough: clamp(m.rough, 0, 1, 0.5), coast: clamp(m.coast, 0, 1, 0.4), relief: clamp(m.relief, 0, 1, 0.45), scale: clamp(m.scale, 0, 1, 0.33),
  };
  const place = (p) => ({ name: str(p.name, 80), kind: one(p.kind, PLACE, 'City'), summary: str(p.summary), x: clamp(p.x, 0.03, 0.97, 0.5), y: clamp(p.y, 0.04, 0.96, 0.5) });
  const regions = (Array.isArray(raw.regions) ? raw.regions : []).filter((r) => str(r?.name)).slice(0, Math.max(nations, 1) + 2).map((r) => ({
    name: str(r.name, 80), kind: one(r.kind, REGION, 'Nation'), color: hex(r.color), summary: str(r.summary), climate: str(r.climate, 120),
    government: str(r.government, 120), culture: str(r.culture), x: clamp(r.x, 0.05, 0.95, 0.5), y: clamp(r.y, 0.06, 0.94, 0.5),
    places: (Array.isArray(r.places) ? r.places : []).filter((p) => str(p?.name)).slice(0, 8).map(place),
  }));
  const w = raw.world || {};
  return { world: { summary: str(w.summary, 1200), tone: str(w.tone, 160), era: str(w.era, 160), genre: Array.isArray(w.genre) ? w.genre.map(String).slice(0, 5) : undefined }, map, regions };
}

// What the model read off an imported map. box: the part of the map the picture showed, so positions land on the whole map.
export function normalizeRead(raw, box) {
  const b = box && box.w > 0 && box.h > 0 ? box : { x: 0, y: 0, w: 1, h: 1 };
  // Positions come as fractions; some models answer in percent or thousandths instead.
  const all = [...(Array.isArray(raw?.regions) ? raw.regions : []), ...(Array.isArray(raw?.places) ? raw.places : [])].filter((r) => str(r?.name));
  const nums = [...all.flatMap((r) => [r.x, r.y, ...(Array.isArray(r.more) ? r.more.flatMap((p) => [p?.x, p?.y]) : [])]), ...(Array.isArray(raw?.water) ? raw.water.flatMap((p) => [p?.x, p?.y]) : [])].map(Number).filter(Number.isFinite);
  const top = Math.max(0, ...nums), unit = top <= 1.5 ? 1 : top <= 100 ? 100 : 1000;
  const spot = (p) => (Number.isFinite(+p?.x) && Number.isFinite(+p?.y) && p.x !== null && p.y !== null ? { x: +(b.x + clamp(p.x / unit, 0.002, 0.998, 0.5) * b.w).toFixed(4), y: +(b.y + clamp(p.y / unit, 0.002, 0.998, 0.5) * b.h).toFixed(4) } : null);
  const seen = new Set();
  const row = (kinds, d) => (r) => {
    const name = str(r?.name, 80), pin = spot(r), key = name?.toLowerCase();
    if (!name || !pin || seen.has(key)) return null; seen.add(key);
    return { name, kind: one(r.kind, kinds, d), pin, more: (Array.isArray(r.more) ? r.more : []).map(spot).filter(Boolean).slice(0, 12), parent: str(r.parent, 80) || '', color: hex(r.color), summary: str(r.summary) || '' };
  };
  const regions = (Array.isArray(raw?.regions) ? raw.regions : []).map(row([...REGION, 'Ocean'], 'Nation')).filter(Boolean).slice(0, 80);
  const places = (Array.isArray(raw?.places) ? raw.places : []).map(row(PLACE, 'City')).filter(Boolean).slice(0, 200);
  const names = new Map(regions.map((r) => [r.name.toLowerCase(), r.name]));
  for (const r of [...regions, ...places]) r.parent = r.parent.toLowerCase() === r.name.toLowerCase() ? '' : names.get(r.parent.toLowerCase()) || r.parent;
  return { regions, places, water: (Array.isArray(raw?.water) ? raw.water : []).map(spot).filter(Boolean).slice(0, 12) };
}

// The map settings a model may choose from, as shown to it.
export const WORLD_KINDS = `{"shape":"${SHAPES.join('|')}","climate":"${CLIMATES.join('|')}","style":"${STYLES.join('|')}","sea":0.35-0.66 (higher = more ocean),"rough":0-1,"coast":0-1,"relief":0-1,"scale":0-1}`;
