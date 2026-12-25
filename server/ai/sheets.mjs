// Character sheets drawn and split without anyone at the screen.
import { PNG } from 'pngjs';
import { Entities, Assets, tx } from '../db.mjs';
import { SHEET_VIEWS, layOut, splitViews, splitProblem } from '../../shared/sheet.js';
import { hasArt } from '../../shared/charprompt.js';
import { isEmpty } from '../../shared/schema.js';
import { decode } from './grid.mjs';
import { generateFor } from './media.mjs';
import { route } from './providers.mjs';

export const canDraw = async () => !!(await route('imageChar'));
const viewOf = (e, slot) => (e.data.views || []).find((v) => v.slot === slot && v.asset);
// Views the user put there. Ones cut from an earlier sheet make way for a new sheet's.
const own = (e, slot) => { const v = viewOf(e, slot); return !!v && !Assets.get(v.asset)?.meta?.cut; };

const png = (img) => { const p = new PNG({ width: img.width, height: img.height }); p.data.set(img.data); return PNG.sync.write(p); };
// The drawing laid out as one evenly spaced row. Kept as drawn when it can't be read or views are missing.
function evenly(pic) { try { const img = decode(pic), row = layOut({ data: img.data, width: img.width, height: img.height }); return row && { mime: 'image/png', buf: png(row) }; } catch { return null; } }

// Cut a stored sheet into the character's view slots, leaving the user's own pictures. `why` says what went wrong; `unread` means the app window has to open it.
function split(sid, id, sheet) {
  const a = Assets.get(sheet);
  let cut;
  try { const img = decode({ buf: Assets.bytes(sheet), mime: a.mime }); cut = splitViews({ data: img.data, width: img.width, height: img.height }); } catch { return { split: false, unread: true }; }
  const files = cut.views.map(({ slot, img }) => ({ slot, buf: png(img) }));
  return tx(() => {
    const e = Entities.get(id); if (!e) return { split: false };
    const why = splitProblem(cut.found);
    // An incomplete redo doesn't replace a complete set.
    if (why && viewOf(e, 'Back')) return { split: false, why };
    const add = files.filter((f) => !own(e, f.slot)).map((f) => ({ slot: f.slot, asset: Assets.add(sid, { kind: 'image', mime: 'image/png', buf: f.buf, name: `${e.name} ${f.slot}`, meta: { cut: sheet } }).id }));
    Entities.update(id, { data: { ...e.data, views: [...(e.data.views || []).filter((v) => !add.some((x) => x.slot === v.slot)), ...add] } }, { source: 'ai' });
    return { split: !why, why };
  });
}

// Draw the sheet, then split it. A character with pictures of the user's own keeps them, so its new sheet is left for the user to split.
export async function drawSheet(sid, args, signal) {
  const e = Entities.get(args.id), fresh = !SHEET_VIEWS.some((s) => own(e, s));
  const r = await generateFor(sid, { ...args, slot: 'Sheet' }, signal, undefined, evenly);
  return { ...r, fresh, ...(fresh ? split(sid, args.id, r.asset) : { split: false }) };
}

// For new characters: only once the look is written, and never over existing art.
export async function autoSheet(sid, id, signal) {
  const e = Entities.get(id);
  if (!e || hasArt(e)) return null;
  if (['build', 'face', 'hair', 'eyes'].every((k) => isEmpty(e.data[k]))) throw new Error('Not drawn, because the appearance was not written.');
  const r = await drawSheet(sid, { id }, signal);
  return { ...r, uncut: r.unread ? [{ id, asset: r.asset }] : [] };
}
