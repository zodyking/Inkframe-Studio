// One background run from a script to a finished episode: shots, sound cues, key frames, clips, narrator.
// Every step is saved as it lands and only does what is missing, so a stopped run picks up where it left off.
import { Entities, Series } from '../db.mjs';
import { planJobs, builtFrom, writtenFrom, approve, fitDurations, frames } from '../../shared/director.js';
import { formatOf } from '../../shared/schema.js';
import { hasSummary, hasStory } from '../../shared/story.js';
import { draft } from './media.mjs';
import * as director from './director.mjs';

export const PHASES = ['Script', 'Storyboard', 'Sound cues', 'Pictures', 'Clips', 'Narrator and sound'];
const patch = (id, fn) => { const e = Entities.get(id); if (!e) throw new Error('That episode was deleted'); Entities.update(id, { data: fn(structuredClone(e.data), e) }, { source: 'ai' }); };

// until: 'shots' | 'frames' | undefined. step(patch): progress for the task tray.
export async function makeEpisode(sid, { id, until, signal, step = () => {} }) {
  const get = () => Entities.get(id);
  let e = get();
  if (!e || e.type !== 'episode') throw new Error('Open an episode');
  const fmt = formatOf('anime', e.data.format), sum = { ok: 0, failed: 0, skipped: 0, error: '', stopped: '', made: {} };
  let base = 0, total = 0, done = 0;
  const phase = (note) => step({ note, phase: PHASES.indexOf(note) });
  const stop = () => { if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' }); };
  const write = async (kind, note) => {
    phase(note);
    const r = await draft(sid, { id, kind, signal, onStep: (s) => step({ total: s.total + 1, done: s.done }) });
    stop(); return r.patch;
  };

  if (!e.data.scenes?.some((s) => s.shots?.length)) {
    if (!e.data.script?.scenes?.length) {
      if (!hasSummary(e) && !hasStory(Series.get(sid))) throw new Error('Write a summary or script for this episode first');
      const p = await write('script', 'Script');
      patch(id, (d, x) => { d.script = p.script; d.stages = writtenFrom({ ...x, data: d }); return d; });
    }
    const p = await write('scenes', 'Storyboard');
    // Shots added by hand while this was being written win.
    if (!get().data.scenes?.some((s) => s.shots?.length)) patch(id, (d, x) => { d.scenes = fitDurations(p.scenes); const now = { ...x, data: d }; d.stages = { ...approve(now, 'script'), board: builtFrom(now).board }; return d; });
    sum.made.shots = frames(get()).length;
  }
  if (until === 'shots') return sum;

  if (fmt.audio && !get().data.cues?.length) {
    phase('Sound cues'); step({ total: 0, done: 0 });
    try {
      const r = await director.spot(sid, { id, signal }), key = new Set(r.key), at = Object.fromEntries(frames(get()).map((x) => [x.path, x.f.id])), ids = new Set([...key].map((p) => at[p]));
      patch(id, (d) => { if (!d.cues?.length) d.cues = r.cues; for (const s of d.scenes) for (const f of s.shots) if (ids.has(f.id)) f.key = true; return d; });
    } catch (err) { stop(); sum.cues = err.message; } // the picture doesn't need them
  }
  stop();

  const jobs = (...kinds) => planJobs(get()).filter((j) => !j.done && kinds.includes(j.kind));
  const pics = ['set', 'image'], rest = until === 'frames' ? [] : ['video', 'voice', 'music', 'sfx'];
  total = jobs(...pics, ...rest).length; step({ total, done: 0, failed: 0 });
  const produce = async (note, list) => {
    if (!list.length || sum.stopped) return { failed: 0 };
    phase(note);
    const r = await director.run(sid, { id, only: list.map((j) => j.id), signal, emit: (ev) => {
      if (ev.type === 'note') step({ note: ev.note });
      if (ev.type === 'plan') { base = done; const extra = base + ev.total - total; if (extra > 0) { total += extra; step({ total }); } }
      if (ev.type === 'job' && ev.state === 'running') step({ current: ev.id, itemStarted: Date.now() });
      if (ev.type === 'job' && ev.state !== 'running') { done++; step({ current: '', done }); }
    } });
    stop();
    sum.ok += r.ok; sum.skipped += r.skipped; if (r.error) sum.error = r.error; if (r.stopped) sum.stopped = r.stopped;
    return r;
  };
  // Drawings that fail get one more try before clips are made from them.
  await produce('Pictures', jobs(...pics));
  const again = jobs(...pics);
  if (again.length && !sum.stopped) { total += again.length; step({ total }); await produce('Pictures', again); }
  if (until !== 'frames' && !sum.stopped) {
    const drawn = new Set(frames(get()).filter((x) => x.f.image).map((x) => x.f.id));
    await produce('Clips', jobs('video').filter((j) => drawn.has(j.frameId)));
    // Planned again, so lines a clip could not carry are recorded too.
    await produce('Narrator and sound', jobs('voice', 'music', 'sfx'));
  }
  sum.failed = jobs(...pics, ...rest).length;
  step({ total, done: total, failed: 0, current: '' });
  if (sum.failed && !sum.ok && !sum.made.shots) throw new Error(sum.stopped || sum.error || 'Nothing could be made');
  if (!sum.failed) sum.error = '';
  return sum;
}
