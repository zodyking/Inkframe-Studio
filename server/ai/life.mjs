// Finds what happens to one character in the chapters and episodes already told, for their Timeline.
// Only reads: every entry must come from the story, and what is on the timeline already stays as it is.
import { Entities, uid } from '../db.mjs';
import { chat, safeJSON } from './providers.mjs';
import { inOrder, gist, titled } from '../../shared/story.js';
import { appearances, trackOf } from '../../shared/casting.js';
import { EVENTS, eventOf, lifeOf } from '../../shared/life.js';
import { plain } from '../../shared/rich.js';
import { speakerName } from '../../shared/filler.js';

const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const LIMIT = 60000;

// Script scenes this character is in, by summary, plus the action around them; the rest of the unit as a gist.
function told(e, c, g) {
  const first = c.name.split(/\s+/)[0].toLowerCase(), about = (s) => s.toLowerCase().includes(first);
  const scenes = arr(e.data.script?.scenes).flatMap((s) => {
    const beats = arr(s.beats), here = beats.some((b) => b.speaker === c.id || about(String(b.text || '')));
    return here ? [`${plain(s.summary || s.heading)} ${beats.filter((b) => b.kind === 'action' || about(String(b.text || ''))).map((b) => `${b.kind === 'line' ? `${speakerName(g, b.speaker) || ''}: ` : ''}${plain(b.text)}`).join(' ')}`.trim()] : [];
  });
  const after = arr(e.data.changes).filter((x) => x.who === c.id && x.text).map((x) => x.text);
  return `${titled(e)}: ${gist(e)}${scenes.length ? `\n${scenes.join('\n').slice(0, 5000)}` : ''}${after.length ? `\nAfterwards: ${after.join('; ')}` : ''}`;
}

export async function readLife(sid, c, { instruction = '', signal } = {}) {
  const all = Entities.all(sid), g = Object.fromEntries(all.map((x) => [x.id, x])), first = c.name.split(/\s+/)[0].toLowerCase();
  const units = ['manga', 'anime'].flatMap((track) => {
    const mine = new Set(appearances(c.id, all, track).map((e) => e.id));
    return inOrder(all.filter((e) => ['chapter', 'episode'].includes(e.type) && trackOf(e.type) === track && +e.data.number && gist(e) && (mine.has(e.id) || gist(e, 5000).toLowerCase().includes(first))));
  });
  if (!units.length) throw new Error(`${c.name} is not in any written chapter or episode yet`);
  const cur = arr(c.data.life), known = ['manga', 'anime'].flatMap((t) => lifeOf(c, all, t).map((x) => `${t === 'manga' ? 'chapter' : 'episode'} ${x.at}: ${x.event}`));
  const by = (type, n) => { const q = text(n).toLowerCase(); return (q && all.find((e) => e.type === type && e.id !== c.id && e.name.toLowerCase() === q)?.id) || ''; };
  // Long series go in as many readings as they need, in order.
  const parts = []; let size = LIMIT;
  for (const e of units) { const t = told(e, c, g).slice(0, LIMIT); if (size + t.length > LIMIT) { parts.push([]); size = 0; } parts.at(-1).push(t); size += t.length; }
  const found = []; let model;
  for (const part of parts) {
    const r = await chat({ task: 'records', json: true, signal, maxTokens: 4000,
      system: `You keep the records of an anime and manga series. List the turning points in the life of ${c.name} that the text below shows or states outright: ${EVENTS.filter((x) => x !== 'Other').join(', ')}. Never guess, foresee or invent one, and leave out ordinary scenes, minor wounds and anything that happens only to others. An empty list is a good answer. Reply with JSON only.\nShape: {"life":[{"event":"one of the words above","in":"chapter or episode","number":1,"who":"name of who did it or shares in it, or empty","place":"name of the place, or empty","group":"name of the group joined, left or betrayed, or empty","detail":"1 sentence"}]}`,
      messages: [{ role: 'user', content: [instruction && `Direction: ${instruction}`, known.length && `ALREADY RECORDED (leave out):\n${known.join('\n')}`, part.join('\n\n')].filter(Boolean).join('\n\n') }] });
    const out = safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')); model = r.model;
    if (!Array.isArray(out?.life)) throw new Error('The AI sent no usable timeline. Try again.');
    found.push(...out.life);
  }
  const have = new Set(known.map((k) => k.toLowerCase())), life = [...cur];
  for (const x of found) {
    const event = eventOf(x?.event), at = Math.round(+x?.number) || 0, track = /epis/i.test(text(x?.in)) ? 'anime' : 'manga';
    const key = `${track === 'manga' ? 'chapter' : 'episode'} ${at}: ${event}`.toLowerCase();
    if (!event || have.has(key) || !units.some((e) => trackOf(e.type) === track && +e.data.number === at)) continue;
    have.add(key);
    const row = { id: uid(), event, unlock: { [track]: at }, detail: text(x.detail) };
    for (const [k, type] of [['who', 'character'], ['place', 'location'], ['group', 'faction']]) { const id = by(type, x[k]); if (id) row[k] = id; }
    life.push(row);
  }
  return { patch: life.length > cur.length ? { life } : {}, model, seen: false, base: { entrance: c.data.entrance ?? null, life: c.data.life ?? null } };
}
