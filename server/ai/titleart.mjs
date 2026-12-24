// Draws the title of a series as a logo: cut out, read back, and drawn once more when it is misspelled.
import { PNG } from 'pngjs';
import { Series, Assets } from '../db.mjs';
import { PLAIN, addTitle, cutTitle, sameTitle, titleJob } from '../../shared/title.js';
import { decode } from './grid.mjs';
import { chat, image, safeJSON } from './providers.mjs';
import { eyes } from './takes.mjs';
import { learn, imageKey } from './costs.mjs';

const read = (file) => { try { return decode(file); } catch { return null; } };
const png = (img) => { const p = new PNG({ width: img.width, height: img.height }); p.data.set(img.data); return PNG.sync.write(p); };

// What a model that can see reads in the picture. null: nobody could look.
async function spells(file, signal) {
  const rt = await eyes('image').catch(() => null); if (!rt) return null;
  try {
    const r = await chat({ task: 'check', provider: rt.provider, model: rt.model, effort: rt.effort, json: true, signal, maxTokens: 1500,
      messages: [{ role: 'user', content: 'Read the lettering in this logo exactly as it is drawn, mistakes included. Do not correct it. Reply with JSON only: {"text":"all the words in it"}', images: [`data:${file.mime};base64,${file.buf.toString('base64')}`] }] });
    const t = safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, ''))?.text;
    return typeof t === 'string' ? t : null;
  } catch (err) { if (signal?.aborted) throw err; return null; }
}

export async function drawTitle(sid, { notes } = {}, signal) {
  const series = Series.get(sid), name = series.name.trim(); let cost = 0, why = '';
  for (const strict of [false, true]) {
    const job = titleJob(series, { notes, strict: strict && why === 'spelling' });
    const r = await image({ task: 'imageItem', prompt: job.prompt, refs: [], aspect: job.aspect, transparent: true, plain: PLAIN, signal });
    learn(imageKey(r.model, '1K', r.quality), 1, r.cost); cost += r.cost || 0;
    // A format only the app window can open is taken as it is.
    const img = read(r.images[0]), cut = img && cutTitle(img), file = cut ? { mime: 'image/png', buf: png(cut) } : r.images[0];
    const text = img && !cut ? null : await spells(file, signal);
    const asset = Assets.add(sid, { kind: 'image', mime: file.mime, buf: file.buf, name: `${name} title`, meta: { prompt: job.prompt, provider: r.provider, model: r.model, title: true } }).id;
    why = img && !cut ? 'background' : text !== null && !sameTitle(text, name) ? 'spelling' : '';
    if (why) continue;
    const cur = Series.get(sid); if (!cur) throw new Error('This series was deleted');
    const take = { asset, of: name };
    Series.update(sid, { data: { ...cur.data, titleArt: addTitle(cur.data.titleArt, take) } });
    return { ok: true, take, cost };
  }
  throw new Error(why === 'spelling' ? 'The title came out misspelled twice. Both are in Media. Try again, or pick another model for Items and outfits in Settings.' : 'The title was drawn on a full picture twice. Both are in Media. Try another model for Items and outfits in Settings.');
}
