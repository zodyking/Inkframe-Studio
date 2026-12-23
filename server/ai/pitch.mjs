// The new series wizard's one request: from a single idea, a proposal for every step that follows.
// Asked again for one part only when the user wants other ideas there. Nothing is saved here.
import { Entities, Series } from '../db.mjs';
import { chat, safeJSON } from './providers.mjs';
import { fieldOf } from '../../shared/schema.js';
import { bible } from '../../shared/story.js';
import { AUDIENCES, WORLD_CLIMATES, WORLD_SHAPES, cleanPitch } from '../../shared/wizard.js';

const SHAPE = {
  logline: '"logline":"the idea as one gripping sentence"', genre: '"genre":["2-4 genres"]', tone: '"tone":"2-5 words"', audience: `"audience":"${AUDIENCES.join('|')}"`,
  titles: '"titles":["5 series titles, 1-4 words each, very different from each other"]',
  world: `"world":{"name":"1-3 words","about":"2 sentences: what the place is like and what is wrong in it","era":"1-4 words","shape":"${WORLD_SHAPES.join('|')}","climate":"${WORLD_CLIMATES.join('|')}"}`,
  cast: `"cast":[{"name":"","role":"${fieldOf('character', 'role').opts.slice(0, 7).join('|')}","gender":"${fieldOf('character', 'gender').opts.join('|')}","age":"number","concept":"1 sentence: who they are, what they want, what sets them apart"}] (4 people, one Protagonist, one who stands against them)`,
  story: '"story":{"opening":"1-2 sentences: how it begins","turn":"1-2 sentences: what changes everything","ending":"1-2 sentences: how it ends"}',
};

export async function pitchSeries(sid, { idea = '', only = '', avoid = [], signal } = {}) {
  const series = Series.get(sid); if (!series) throw new Error('Series not found');
  const d = series.data || {}, w = d.wizard || {}, parts = SHAPE[only] ? [only] : Object.keys(SHAPE);
  idea = String(idea || w.idea || d.logline || '').trim().slice(0, 4000);
  // What the user has settled so far; a new proposal has to fit it.
  const people = Entities.byType(sid, 'character').map((c) => `${c.name} (${c.data.role || 'Supporting'}): ${c.data.concept || ''}`);
  const cast = people.length ? people : (w.cast || []).filter((c) => c.name && !c.auto).map((c) => `${c.name} (${c.role}): ${c.concept || ''}`);
  const system = `You help an author start an anime and manga series. ${d.logline || d.genre?.length || d.tone ? bible(series).replace('Series: Untitled series. ', '') : ''}
Take the author's idea and keep everything they say. Be specific and surprising; avoid stock names and stock plots. Every name is original, never from an existing work, and names fit the setting. ${only ? 'Propose only the part in the shape.' : 'Propose the foundation of the series.'} Reply with JSON only.
Shape: {${parts.map((k) => SHAPE[k]).join(',')}}`;
  const user = [
    `Idea: ${idea || 'Invent one.'}`,
    only && only !== 'world' && w.world?.name && `World: ${w.world.name}. ${w.world.about || ''}`,
    only && cast.length && `Characters already chosen${only === 'cast' ? ' (add others, do not repeat them)' : ''}:\n${cast.join('\n')}`,
    avoid.length && `Already suggested, do not repeat: ${avoid.map((x) => String(x).slice(0, 80)).slice(0, 40).join('; ')}`,
  ].filter(Boolean).join('\n\n');
  for (let i = 0; i < 2; i++) {
    const r = await chat({ task: 'storyPlan', system, messages: [{ role: 'user', content: user }], json: true, signal, maxTokens: only ? 1500 : 3000 });
    const pitch = cleanPitch(safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')));
    const got = parts.filter((k) => pitch[k]);
    if (got.length && (only || (pitch.logline && got.length > 3))) return { pitch: Object.fromEntries(got.map((k) => [k, pitch[k]])), model: r.model };
    if (signal?.aborted) break;
  }
  throw Object.assign(new Error('The AI sent nothing usable. Try again, or pick another model in Settings.'), { status: 502 });
}
