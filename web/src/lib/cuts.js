// Clips that hold several shots: finds the frames where the picture really cuts, and puts every shot on its own stretch.
import { useEffect } from 'react';
import { looseCuts, setCuts, snapCuts } from '@shared/runs.js';
import { assetUrl } from './api.js';
import { useStudio } from './store.jsx';

const W = 32, H = 18;
// How much each frame differs from the one before it: { steps: [{ t, d }], end }.
export async function frameSteps(id) {
  const mb = await import('mediabunny'), blob = await (await fetch(assetUrl(id))).blob();
  const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack(); if (!track || !(await track.canDecode())) return null;
    const sink = new mb.CanvasSink(track, { width: W, height: H, fit: 'fill', poolSize: 2 }), steps = []; let was = null, first = null, end = 0;
    for await (const { canvas, timestamp, duration } of sink.canvases()) {
      const px = canvas.getContext('2d').getImageData(0, 0, W, H).data; first ??= timestamp; end = timestamp + duration - first;
      if (was) { let d = 0; for (let i = 0; i < px.length; i += 4) d += Math.abs(px[i] - was[i]) + Math.abs(px[i + 1] - was[i + 1]) + Math.abs(px[i + 2] - was[i + 2]); steps.push({ t: timestamp - first, d: d / (W * H * 3 * 255) }); }
      was = px;
    }
    return { steps, end };
  } finally { input.dispose?.(); }
}

// Each clip is measured once, one at a time, while its episode is open. Until then its shots play on the planned cuts.
const seen = new Set(); let line = Promise.resolve();
export function useMeasuredCuts(e) {
  const { update } = useStudio();
  useEffect(() => {
    if (e?.type !== 'episode') return;
    for (const id of Object.keys(looseCuts(e))) {
      if (seen.has(id)) continue; seen.add(id);
      line = line.then(async () => {
        const m = await frameSteps(id).catch(() => null);
        update(e.id, (cur) => {
          const was = looseCuts(cur)[id]; if (!was) return cur;
          const t = was.times, whole = m ? [...t.slice(0, -1), Math.max(t.at(-2) + 0.1, m.end || t.at(-1))] : t;
          return { ...cur, data: setCuts(cur.data, id, was, m ? snapCuts(whole, m.steps, { fixed: was.shots.flatMap((f, i) => (f.link ? [i] : [])) }) : t) };
        });
      });
    }
  }, [e, update]);
}
