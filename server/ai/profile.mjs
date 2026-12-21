// Writes a character's whole profile in the background, a few sections per request. Fills blanks only:
// whatever the user typed, before or while this runs, stays.
import { Entities, tx, materializeRefs } from '../db.mjs';
import { TYPES, isEmpty } from '../../shared/schema.js';
import { missingSections, placeholder } from '../../shared/profile.js';
import { draft } from './media.mjs';

const BATCHES = [['core', 'mind'], ['look', 'outfits'], ['abilities', 'story', 'voice'], ['bonds']];

const writable = (s) => s.fields.filter((f) => f.t !== 'images' && !f.manual);

export async function writeProfile(sid, { id, concept = '' }, { signal, step }) {
  const start = Entities.get(id);
  if (!start || start.seriesId !== sid || start.type !== 'character') throw new Error('Character not found');
  const missing = missingSections(start, { alone: Entities.byType(sid, 'character').length < 2 });
  const secs = Object.fromEntries(TYPES.character.sections.map((s) => [s.id, s]));
  const todo = BATCHES.map((ids) => ids.filter((x) => missing.includes(x))).filter((b) => b.length);
  let done = 0, failed = 0, last;
  step({ total: todo.length, done: 0 });
  for (const ids of todo) {
    step({ current: ids[0], itemStarted: Date.now(), note: ids.map((x) => secs[x].label).join(', ') });
    try {
      const e = Entities.get(id);
      if (!e) throw new Error('This character was deleted');
      const unnamed = placeholder(e.name);
      const instruction = [
        concept.trim() && `Concept: ${concept.trim()}`,
        e.data.likeness?.length && 'Based on the attached likeness photo',
        'This is a new character: fill every blank field that fits them, and leave a field empty rather than contradict what is written',
        ids.includes('story') && 'Leave story arcs empty',
        unnamed && 'Also invent a fitting name; put it in "name"',
      ].filter(Boolean).join('. ') + '.';
      const { patch } = await draft(sid, { id, kind: 'section', section: ids.join('+'), instruction, signal });
      if (signal?.aborted) return { ok: done, failed };
      const { name, ...rest } = patch;
      tx(() => {
        const cur = Entities.get(id);
        if (!cur) throw new Error('This character was deleted');
        const keys = new Set(ids.flatMap((x) => writable(secs[x]).map((f) => f.k)));
        const add = Object.fromEntries(Object.entries(rest).filter(([k, v]) => keys.has(k) && !isEmpty(v) && isEmpty(cur.data[k])));
        if (ids.includes('story')) delete add.arcs;
        Entities.update(id, { name: name && placeholder(cur.name) ? name : cur.name, data: materializeRefs(sid, 'character', { ...cur.data, ...add }, 'ai') }, { source: 'ai' });
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      // Not signed in, or the record is gone: no other section will do better.
      if (err.code === 'no_provider' || !Entities.get(id)) throw err;
      failed++; last = err;
    }
    step({ current: '', done: ++done, failed });
  }
  if (failed && failed === todo.length) throw last;
  return { ok: done - failed, failed, error: last?.message };
}
