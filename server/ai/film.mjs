// The motion film of a coded shot: its blocking drawn frame by frame and saved as a silent MP4. It runs in a thread of
// its own, so the app stays quick, and needs no window open.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { openScene } from '../../shared/blocking.js';
import { drawView, depthPicture } from '../../shared/raster.js';

// job: { b, frames, heights, ids (shots to film, in order), w, h, fps, look: 'color' | 'depth', seconds, sun }
// Returns { buf, seconds }.
export function film(job, signal) {
  return new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { film: job }, execArgv: [] }), stop = () => { w.terminate(); no(Object.assign(new Error('Cancelled'), { cancelled: true })); };
    if (signal?.aborted) return stop();
    signal?.addEventListener('abort', stop, { once: true });
    const done = (fn) => (x) => { signal?.removeEventListener('abort', stop); fn(x); };
    w.once('message', done((r) => ok({ buf: Buffer.from(r.buf), seconds: r.seconds })));
    w.once('error', done(no)); w.once('exit', done((c) => c && no(new Error('The motion film could not be made'))));
  });
}

export async function encode({ b, frames, heights = {}, ids, w = 960, h = 540, fps = 24, look, seconds: whole, sun }) {
  const hme = await import('h264-mp4-encoder'), enc = await (hme.createH264MP4Encoder || hme.default.createH264MP4Encoder)();
  enc.width = w; enc.height = h; enc.frameRate = fps; enc.quantizationParameter = 26; enc.speed = 10; enc.groupOfPictures = fps; enc.initialize();
  const sc = openScene(b, { frames, heights }), data = new Uint8ClampedArray(w * h * 4); let seconds = 0;
  // seconds: how long the film of a single shot runs, whatever the shot's own length.
  for (const id of ids) {
    const len = (ids.length === 1 && whole) || sc.clock.get(id)?.len || 0, n = Math.max(1, Math.round(len * fps));
    for (let i = 0; i < n; i++) { const r = drawView(sc, sc.look(id, i / fps, true), { w, h, data, sun }), px = look === 'depth' ? depthPicture(r) : data; enc.addFrameRgba(new Uint8Array(px.buffer, 0, w * h * 4)); }
    seconds += n / fps;
  }
  enc.finalize(); const buf = enc.FS.readFile(enc.outputFilename); enc.delete();
  return { buf, seconds };
}
if (!isMainThread && workerData?.film) encode(workerData.film).then((r) => parentPort.postMessage(r));
