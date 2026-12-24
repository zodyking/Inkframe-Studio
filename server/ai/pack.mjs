// A coded scene saved as files, for work in other programs: the motion film, one film per shot with its depth, first and
// last frames, what to ask for, and the code itself.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { Entities } from '../db.mjs';
import { openScene, scenesOf } from '../../shared/blocking.js';
import { drawView, depthPicture } from '../../shared/raster.js';
import { printScene } from '../../shared/scenetext.js';
import { settle } from '../../shared/continuity.js';
import { frameAspect } from '../../shared/director.js';
import { motionPrompt } from '../../shared/shots.js';
import { heightsFor, namesFor } from './blocking.mjs';
import { film } from './film.mjs';

// all: every shot on its own as well. Returns { path, dir }.
export async function savePack(sid, { id, key, all, w = 1280, h = 720 }, root, { signal, step = () => {} } = {}) {
  const e = Entities.get(id), s = e && scenesOf(e).find((x) => x.key === key); if (!s?.blocking) throw new Error('Write the scene first');
  const g = Object.fromEntries(Entities.all(sid).map((x) => [x.id, x])), b = s.blocking, heights = heightsFor(g, b), base = `${e.name} scene ${s.n}`.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').slice(0, 100), free = (p, ext = '') => { let out = `${p}${ext}`; for (let i = 2; existsSync(out); i++) out = `${p} (${i})${ext}`; return out; };
  mkdirSync(root, { recursive: true });
  const job = { b, frames: s.frames, heights, w, h, sun: s.scene?.sun };
  if (!all && !s.still) { step({ total: 1, done: 0 }); const r = await film({ ...job, ids: s.frames.map((f) => f.id) }, signal), path = free(join(root, `${base} motion`), '.mp4'); writeFileSync(path, r.buf); return { path, dir: root }; }
  const dir = free(join(root, base)), sc = openScene(b, { frames: s.frames, heights, still: s.still, shapes: s.shapes }), put = (name, buf) => writeFileSync(join(dir, name), buf); mkdirSync(dir);
  const picture = (f, t, depth) => { const [a, c] = String(frameAspect(e, f)).split(':').map(Number), r = a && c ? a / c : 16 / 9, w = Math.round(Math.sqrt(921600 * r) / 2) * 2, h = Math.round(Math.sqrt(921600 / r) / 2) * 2, png = new PNG({ width: w, height: h }), v = drawView(sc, sc.look(f.id, t), { w, h, data: png.data }); if (depth) png.data = Buffer.from(depthPicture(v).buffer); return PNG.sync.write(png); };
  put('scene code.txt', printScene(b, { people: namesFor(g, s), frames: s.frames.map((f, i) => ({ ...f, label: s.labels[i] })), still: s.still }));
  step({ total: s.frames.length, done: 0 });
  if (!s.still) put('whole scene.mp4', (await film({ ...job, ids: s.frames.map((f) => f.id) }, signal)).buf);
  for (const [i, f] of s.frames.entries()) {
    if (signal?.aborted) break; const n = s.still ? `panel ${s.labels[i]}` : `shot ${s.labels[i]}`, len = sc.clock.get(f.id).len;
    put(`${n}${s.still ? '' : ' first frame'}.png`, picture(f, 0));
    if (s.still) put(`${n} depth.png`, picture(f, 0, true));
    else {
      put(`${n} last frame.png`, picture(f, len)); put(`${n}.mp4`, (await film({ ...job, ids: [f.id] }, signal)).buf); put(`${n} depth.mp4`, (await film({ ...job, ids: [f.id], look: 'depth' }, signal)).buf);
      put(`${n} prompt.txt`, motionPrompt(g, { frame: settle(e, s.scene, f), film: true }));
    }
    step({ done: i + 1 });
  }
  return { path: dir, dir };
}
