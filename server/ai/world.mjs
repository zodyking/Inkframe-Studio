// World generator: turns a description into map settings, nations and places.
// Returns a plan for the user to review; nothing is saved here.
import { Entities, Series } from '../db.mjs';
import { chat, safeJSON } from './providers.mjs';
import { normalizePlan } from '../../shared/worldplan.js';


export async function planWorld(sid, { world: wid, prompt = '', nations = 6, places = 2, signal }) {
  const series = Series.get(sid), all = Entities.all(sid), world = all.find((e) => e.id === wid);
  if (!world) throw Object.assign(new Error('World not found'), { status: 404 });
  const byId = Object.fromEntries(all.map((e) => [e.id, e]));
  const inWorld = (l) => { let c = l, n = 0; while (c && n++ < 20) { if (c.data.world === wid) return true; if (c.data.world) return false; c = byId[c.data.parent]; } return false; };
  const locs = all.filter((e) => e.type === 'location' && inWorld(e));
  const known = locs.map((l) => `- ${l.name} (${l.data.kind || 'Place'}${l.data.parent && byId[l.data.parent] ? `, in ${byId[l.data.parent].name}` : ''})${l.data.summary ? ': ' + l.data.summary.slice(0, 140) : ''}`).join('\n');
  const s = series?.data || {}, w = world.data || {};
  const system = `You are a worldbuilder and cartographer for an anime/manga series. Design a coherent world map from the user's description.
Reply with JSON only:
{"world":{"summary":"2-3 sentences","tone":"","era":"","genre":[""]},
"map":{"shape":"continents|twin|pangaea|archipelago|ring","climate":"temperate|tropical|arid|frozen","style":"parchment|atlas|anime|ink","sea":0.35-0.66 (higher = more ocean),"rough":0-1 (mountain ruggedness),"coast":0-1 (coastline complexity),"relief":0-1 (elevation contrast),"scale":0-1 (bigger = more, smaller landmasses)},
"regions":[{"name":"","kind":"Nation|Realm|Region|Continent|Wilderness","color":"#rrggbb","summary":"","climate":"","government":"","culture":"","x":0-1,"y":0-1,"places":[{"name":"","kind":"City|Town|Village|Landmark|Wilderness","summary":"","x":0-1,"y":0-1}]}]}
Rules: exactly ${nations} regions unless the description clearly says otherwise; ${places} notable places per region. x,y are map positions (0,0 top-left), spread regions so neighbours make sense for the shape (for twin: two landmasses left and right; ring: land around a central sea; archipelago: scattered islands). Places must sit near their region's x,y. Reuse the exact names of existing places when they fit. Distinct, readable colors. ${w.source ? `This world is from ${w.source}: use its real nations, places and geography.` : 'Names original and evocative, never from existing franchises.'}`;
  const user = `Series: ${series?.name || ''}. ${s.logline || ''} ${s.genre?.length ? 'Genre: ' + s.genre.join(', ') + '.' : ''} ${s.tone ? 'Tone: ' + s.tone + '.' : ''}
World: ${world.name}. ${w.summary || ''} ${w.era ? 'Era: ' + w.era + '.' : ''} ${w.powerSystem ? 'Power system: ' + w.powerSystem.slice(0, 300) : ''}
${known ? 'Existing places:\n' + known : ''}
Description: ${prompt || 'Surprise me with something that fits the series.'}`;
  const r = await chat({ task: 'worldplan', system, messages: [{ role: 'user', content: user }], json: true, signal, maxTokens: 8000 });
  const plan = normalizePlan(safeJSON(r.text.replace(/^```(json)?|```\s*$/g, '')), { nations });
  if (!plan.regions.length) throw Object.assign(new Error('The model returned no regions. Try again or add more detail.'), { status: 502 });
  return { ...plan, model: r.model };
}
