// Draws the title logo of a series: words and design first, then drawn, cut out, read back, drawn once more when it is
// misspelled, and turned into vector shapes.
import { PNG } from 'pngjs';
import { Series, Assets } from '../db.mjs';
import { PLAIN, addTitle, cleanDesign, cutTitle, designJob, sameTitle, titleJob, vectorTitle } from '../../shared/title.js';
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

// The words on the logo and its design. Without a text model the name is shortened by rule and the prompt stands alone.
async function design(series, words, notes, signal) {
  const job = designJob(series, { words, notes });
  try {
    const r = await chat({ task: 'interview', system: job.system, messages: [{ role: 'user', content: job.user }], json: true, signal, maxTokens: 1500 });
    return cleanDesign(safeJSON(String(r.text || '').replace(/^```(json)?|```\s*$/g, '')), series, words);
  } catch (err) { if (signal?.aborted) throw err; return cleanDesign(null, series, words); }
}

// words: what the logo should say; left out, what the author set before, else the AI picks.
export async function drawTitle(sid, { notes, words } = {}, signal) {
  const series = Series.get(sid), name = series.name.trim(), plan = await design(series, String(words ?? series.data.titleArt?.words ?? '').trim().slice(0, 60), notes, signal); let cost = 0, why = '';
  for (const strict of [false, true]) {
    const job = titleJob(series, { ...plan, notes, strict: strict && why === 'spelling' });
    const r = await image({ task: 'imageItem', prompt: job.prompt, refs: [], aspect: job.aspect, transparent: true, plain: PLAIN, signal });
    learn(imageKey(r.model, '1K', r.quality), 1, r.cost); cost += r.cost || 0;
    const img = read(r.images[0]);
    if (!img) throw new Error("This model's pictures can't be cut out. Pick another model for Items and outfits in Settings.");
    const cut = cutTitle(img), drawn = cut ? { mime: 'image/png', buf: png(cut) } : r.images[0], text = cut && await spells(drawn, signal);
    why = !cut ? 'background' : text !== null && !sameTitle(text, job.title) ? 'spelling' : '';
    const svg = !why && vectorTitle(cut), file = svg ? { mime: 'image/svg+xml', buf: Buffer.from(svg) } : drawn;
    const asset = Assets.add(sid, { kind: 'image', mime: file.mime, buf: file.buf, name: `${job.title} title`, meta: { prompt: job.prompt, provider: r.provider, model: r.model, title: true } }).id;
    if (why) continue;
    const cur = Series.get(sid); if (!cur) throw new Error('This series was deleted');
    const take = { asset, of: name, says: job.title };
    Series.update(sid, { data: { ...cur.data, titleArt: addTitle(cur.data.titleArt, take) } });
    return { ok: true, take, cost };
  }
  throw new Error(why === 'spelling' ? 'The title came out misspelled twice. Both are in Media. Try again, or pick another model for Items and outfits in Settings.' : 'The title was drawn on a full picture twice. Both are in Media. Try another model for Items and outfits in Settings.');
}
