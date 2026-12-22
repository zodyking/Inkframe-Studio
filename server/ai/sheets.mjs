// Character sheets drawn and split without anyone at the screen.
import { PNG } from 'pngjs';
import { Entities, Assets, tx } from '../db.mjs';
import { SHEET_VIEWS, splitViews } from '../../shared/sheet.js';
import { hasArt } from '../../shared/charprompt.js';
import { missingSections } from '../../shared/profile.js';
import { decode } from './grid.mjs';
import { generateFor } from './media.mjs';
import { route } from './providers.mjs';

export const canDraw = async () => !!(await route('imageChar'));
const taken = (e, slot) => (e.data.views || []).some((v) => v.slot === slot && v.asset);

// Cut a stored sheet into the character's empty view slots. False when it needs the app or a person to split it.
function split(sid, id, sheet) {
  const a = Assets.get(sheet);
  let parts;
  try { const img = decode({ buf: Assets.bytes(sheet), mime: a.mime }); parts = splitViews({ data: img.data, width: img.width, height: img.height }); } catch { return false; }
  if (!parts) return false;
  const files = parts.map(({ slot, img }) => { const png = new PNG({ width: img.width, height: img.height }); png.data.set(img.data); return { slot, buf: PNG.sync.write(png) }; });
  return tx(() => {
    const e = Entities.get(id); if (!e) return false;
    const add = files.filter((f) => !taken(e, f.slot)).map((f) => ({ slot: f.slot, asset: Assets.add(sid, { kind: 'image', mime: 'image/png', buf: f.buf, name: `${e.name} ${f.slot}` }).id }));
    Entities.update(id, { data: { ...e.data, views: [...(e.data.views || []).filter((v) => !add.some((x) => x.slot === v.slot)), ...add] } }, { source: 'ai' });
    return true;
  });
}

// Draw the sheet, then split it. A character that already has views keeps them, so its new sheet is left for the user to split.
export async function drawSheet(sid, args, signal) {
  const e = Entities.get(args.id), fresh = !SHEET_VIEWS.some((s) => taken(e, s));
  const r = await generateFor(sid, { ...args, slot: 'Sheet' }, signal);
  return { ...r, split: fresh && split(sid, args.id, r.asset), fresh };
}

// For new characters: only once the look is written, and never over existing art.
export async function autoSheet(sid, id, signal) {
  const e = Entities.get(id);
  if (!e || hasArt(e) || missingSections(e).some((x) => x === 'look' || x === 'outfits')) return null;
  const r = await drawSheet(sid, { id }, signal);
  return { ...r, uncut: r.split ? [] : [{ id, asset: r.asset }] };
}
