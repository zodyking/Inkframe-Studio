// Finishes characters that waited for the user to pick an outfit: clothes of their own if that was the answer, then the sheet.
import { Entities, tx } from '../db.mjs';
import { isEmpty } from '../../shared/schema.js';
import { dressAs, dutyUniform } from '../../shared/uniforms.js';
import { draft, pool } from './media.mjs';
import { autoSheet, canDraw } from './sheets.mjs';

const graphOf = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));

// uniforms: the answer, when it isn't saved on the characters yet.
export async function finishDressed(sid, { ids = [], uniforms }, { signal, step }) {
  const held = tx(() => {
    const g = graphOf(sid);
    return ids.map((id) => g[id]).filter((e) => e?.type === 'character' && e.data.outfitAsk).map((e) => {
      const { outfitAsk, ...data } = e.data;
      Entities.update(e.id, { data: data.dress || !Array.isArray(uniforms) ? data : dressAs({ ...e, data }, uniforms, g) }, { source: 'ai' });
      return { id: e.id, sheet: !!outfitAsk.sheet };
    });
  });
  const draw = held.some((x) => x.sheet) && await canDraw();
  const out = { ok: 0, failed: 0, error: '', made: held.length, uncut: [], problems: {}, drawn: 0, copy: held.some((x) => x.sheet) && !draw };
  let done = 0;
  step({ total: held.length, done: 0 });
  await pool(held, 3, async ({ id, sheet }) => {
    if (signal?.aborted) return;
    step({ current: id, itemStarted: Date.now(), note: Entities.get(id)?.name || '' });
    try {
      const g = graphOf(sid), e = g[id];
      if (e && isEmpty(e.data.outfits) && !dutyUniform(e, g)) {
        const { patch } = await draft(sid, { id, kind: 'section', section: 'outfits', tidy: false, instruction: `Design the everyday outfit of ${e.name}`, signal });
        if (signal?.aborted) return;
        const cur = Entities.get(id);
        if (cur && isEmpty(cur.data.outfits) && patch.outfits?.length) Entities.update(id, { data: { ...cur.data, outfits: patch.outfits.slice(0, 1) } }, { source: 'ai' });
      }
      const r = draw && sheet && await autoSheet(sid, id, signal);
      if (r) { out.drawn++; out.uncut.push(...r.uncut); if (r.why) out.problems[id] = r.why; }
      out.ok++;
    } catch (err) { if (signal?.aborted) return; out.failed++; out.error = err.message; if (sheet) out.problems[id] = err.message; }
    step({ current: '', done: ++done, failed: out.failed });
  });
  return out;
}
