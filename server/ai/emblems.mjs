// Emblem slot of a faction: drawn by an image model or brought in from the web, always left as a clean mark on a transparent background.
import { PNG } from 'pngjs';
import { Entities, Assets } from '../db.mjs';
import { cutMark, isFlat, mainColors } from '../../shared/emblem.js';
import { decode } from './grid.mjs';
import { buildImageJob, refData } from './media.mjs';
import { image } from './providers.mjs';
import { learn, imageKey } from './costs.mjs';

const read = (file) => { try { return decode(file); } catch { return null; } };
const png = (img) => { const p = new PNG({ width: img.width, height: img.height }); p.data.set(img.data); return PNG.sync.write(p); };

export function setCrest(sid, id, file, meta) {
  const e = Entities.get(id); if (!e || e.seriesId !== sid) throw new Error('This record was deleted');
  const a = Assets.add(sid, { kind: 'image', mime: file.mime, buf: file.buf, name: `${e.name} emblem`, meta });
  Entities.update(id, { data: { ...e.data, crest: [{ asset: a.id }] } }, { source: 'ai' });
  return a.id;
}

// A downloaded picture, cut out where it has a plain background, and the colors in it.
export function mark(file) {
  const img = read(file), cut = img && cutMark(img);
  return { file: cut ? { mime: 'image/png', buf: png(cut) } : file, cut: !!cut, colors: img ? mainColors(cut || img) : [] };
}

export async function drawEmblem(sid, args, signal) {
  let cost = 0, last;
  for (const strict of [false, true]) {
    const job = buildImageJob(sid, { ...args, slot: 'Emblem', strict });
    const r = await image({ task: 'imageItem', prompt: !strict && args.prompt ? args.prompt : job.prompt, refs: refData(job.refs), aspect: job.aspect, transparent: true, signal });
    learn(imageKey(r.model, '1K', r.quality), 1, r.cost); cost += r.cost || 0;
    const meta = { prompt: job.prompt, provider: r.provider, model: r.model, target: { id: args.id, slot: 'Emblem' } }, file = r.images[0], img = read(file);
    // A format only the app window can open is taken as it is.
    if (!img) return { ok: true, asset: setCrest(sid, args.id, file, meta), cost };
    const cut = cutMark(img);
    if (cut && isFlat(cut)) return { ok: true, asset: setCrest(sid, args.id, { mime: 'image/png', buf: png(cut) }, meta), cost };
    last = Assets.add(sid, { kind: 'image', mime: file.mime, buf: file.buf, name: `${Entities.get(args.id)?.name || 'Emblem'} attempt`, meta });
  }
  throw Object.assign(new Error('The model drew a picture instead of an emblem twice. Both are in Media. Try another model for Items and outfits in Settings.'), { asset: last.id });
}
