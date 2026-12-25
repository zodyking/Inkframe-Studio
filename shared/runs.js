// Shots filmed together: neighbouring shots of one scene made as a single clip that cuts between them, the way the best
// anime video models work. Everybody keeps one face, one voice and one light across the cuts, action carries over
// them, and a two-second shot no longer costs the four seconds a clip is sold in. Each shot then plays its own stretch of the clip.
import { mediumOf, clipLines, planJobs, frames } from './director.js';
import { planOf } from './budget.js';
import { stagedOf } from './blocking.js';
import { effectsOf, moveOf } from './stage.js';

export const MAX_SHOTS = 6, MAX_SECONDS = 15, MIN_PIECE = 0.4;

// Clip models that cut between timed shots and take reference pictures. pics: how many. tag: how a prompt points at one.
const CUTTERS = [
  { re: /^bytedance\/seedance-2\.[5-9]/, pics: 14, tag: '@Image' }, { re: /^bytedance\/seedance-2\./, pics: 9, tag: '@Image' },
  { re: /^alibaba\/(wan-3\.|happywan)/, pics: 5, tag: '@img' },
];
export const cutsOf = (m) => { const x = CUTTERS.find((c) => c.re.test(m?.id || '')); return x ? { pics: x.pics, tag: x.tag } : null; };

// ---------- Scenes staged by the app, and scenes somebody worked on ----------
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
export const codeMark = (b) => { const { past, talk, auto, ...rest } = b || {}; return hash(JSON.stringify(rest)); };
// A scene nobody has touched since a production run staged it: its places guide the pictures, but its stand-in figures don't lead the acting.
export const untouched = (b) => !!b?.auto && b.auto === codeMark(b);
export const leads = (e, f) => { const st = stagedOf(e, f); return !!st && !untouched(st.b); };

// ---------- Which shots go together ----------
// want: ids of the shots to film. secs: how long a shot has to run. Returns runs of two shots or more, each [{ path, f, scene }].
export function runsOf(e, { want, secs = (f) => +f.duration || 3 } = {}) {
  const plan = planOf(e); if (mediumOf(e) !== 'anime' || !plan.together) return [];
  const clips = new Map(planJobs(e).filter((j) => j.kind === 'video').map((j) => [j.frameId, j])), out = [];
  let run = [];
  const people = (r) => new Set(r.flatMap((x) => clipLines(e, x.f, { retake: true }).map((d) => d.speaker)));
  const total = (r) => r.reduce((a, x) => a + secs(x.f), 0);
  const end = () => { if (run.length) out.push(run); run = []; };
  let last = null;
  for (const x of frames(e)) {
    const j = clips.get(x.f.id), ok = j && !j.bank && (!want || want.has(x.f.id)) && !(plan.guide && leads(e, x.f)) && secs(x.f) <= MAX_SECONDS;
    if (!ok || (last && (last.group !== x.group || last.index !== x.index - 1))) end();
    if (!ok) { last = null; continue; }
    const more = [...run, x];
    if (more.length > MAX_SHOTS || total(more) > MAX_SECONDS || people(more).size > 2) {
      end(); run = [x];
    } else run = more;
    last = x;
  }
  end();
  // A shot left over alone takes a neighbour with it.
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i], z = a.at(-1), joined = z.group === b[0].group && z.index === b[0].index - 1;
    if (joined && b.length === 1 && a.length > 2 && total([z, ...b]) <= MAX_SECONDS && people([z, ...b]).size <= 2) b.unshift(a.pop());
  }
  return out.filter((r) => r.length > 1);
}

// Where each shot starts in the clip, and where the last one ends. The clip may be sold a little longer than the shots add up to.
export function timesOf(needs, seconds) {
  const sum = needs.reduce((a, x) => a + x, 0) || 1; let t = 0;
  return [0, ...needs.map((x, i) => { t += x; return i === needs.length - 1 ? seconds : Math.round((t / sum) * seconds * 10) / 10; })];
}

// ---------- Where the cuts really landed ----------
// steps: [{ t, d }], how different each frame is from the one before it (0..1). Every planned cut moves to the clear
// jump that fits it best; one without a clear jump keeps its planned place. fixed: cuts that are not visible (one take).
export function snapCuts(times, steps, { fixed = [], reach = 1.5 } = {}) {
  const inner = times.slice(1, -1), all = steps.map((s) => s.d).sort((a, b) => a - b), usual = all[Math.floor(all.length / 2)] || 0;
  const peaks = steps.filter((s, i) => {
    const near = steps.filter((x, j) => j !== i && Math.abs(x.t - s.t) < 0.5).map((x) => x.d).sort((a, b) => a - b), mid = near[Math.floor(near.length / 2)] || 0;
    return s.d >= 0.07 && s.d > usual * 3 && s.d > mid * 2.2 && s.d >= (steps[i - 1]?.d || 0) && s.d > (steps[i + 1]?.d || 0);
  });
  const memo = new Map();
  const best = (i, after) => {
    if (i === inner.length) return times.at(-1) - after >= MIN_PIECE ? { cost: 0, at: [] } : { cost: 99, at: [] };
    const key = `${i}|${after}`; if (memo.has(key)) return memo.get(key);
    const plan = inner[i], seen = fixed.includes(i + 1) ? [] : peaks.filter((p) => Math.abs(p.t - plan) <= reach);
    let win = null;
    for (const c of [...seen.map((p) => ({ t: p.t, cost: Math.abs(p.t - plan) / reach - Math.min(1, p.d / 0.3) })), { t: plan, cost: 1 }]) {
      if (c.t - after < MIN_PIECE) continue;
      const rest = best(i + 1, c.t), cost = c.cost + rest.cost; if (!win || cost < win.cost) win = { cost, at: [c.t, ...rest.at] };
    }
    win ||= { cost: 99, at: inner.slice(i) };
    memo.set(key, win); return win;
  };
  const r = best(0, 0);
  return r.cost >= 99 ? times : [times[0], ...r.at, times.at(-1)];
}
// Shots still on planned cuts, by clip: { clipId: { shots, times } }. shot.loose names the clip whose cuts were not measured yet.
export function looseCuts(e) {
  const out = {};
  if (mediumOf(e) === 'anime') for (const { f } of frames(e)) if (f.video && f.loose === f.video) (out[f.video] ||= []).push(f);
  return Object.fromEntries(Object.entries(out).map(([id, l]) => {
    l.sort((a, b) => (+a.seek || 0) - (+b.seek || 0));
    return [id, { shots: l, times: [+l[0].seek || 0, ...l.map((f) => Math.round(((+f.seek || 0) + (+f.duration || 3)) * 1000) / 1000)] }];
  }));
}
// Puts measured cuts into an episode. Shots trimmed or given another clip meanwhile are left alone.
export function setCuts(data, video, was, now) {
  const r3 = (x) => Math.round(x * 1000) / 1000, same = (a, b) => Math.abs(a - b) < 0.011;
  return { ...data, scenes: (data.scenes || []).map((s) => ({ ...s, shots: (s.shots || []).map((f) => {
    if (f.video !== video || f.loose !== video) return f;
    const { loose, ...rest } = f, i = was.shots.findIndex((x) => x.id === f.id), start = +f.seek || 0;
    if (i < 0 || !same(start, was.times[i]) || !same(start + (+f.duration || 3), was.times[i + 1])) return rest;
    const seek = r3(now[i]), duration = r3(now[i + 1] - now[i]);
    return { ...rest, seek: seek || undefined, duration, ...(f.reels ? { reels: f.reels.map((x) => (x.video === video ? { ...x, seek: seek || undefined, duration } : x)) } : {}) };
  }) })) };
}

// ---------- How it moves ----------
const HITS = /\b(punch|kick|strik|slash|stab|clash|block|parr|dodg|lung|leap|jump|dash|charg|tackl|throw|hurl|swing|smash|crash|explo|blast|sprint|chas|collid|slam|attack|fight|counter|spin|dive)\w*/i;
export const inAction = (f) => (!!f.speed && f.speed !== 'normal' && f.speed !== 'slow') || !!moveOf(f.move).bold || effectsOf(f.fx).some((x) => ['Speed lines', 'Impact frame', 'Shockwave', 'Smear'].includes(x.id)) || HITS.test(f.action || '');
export const CADENCES = [['auto', 'Auto'], ['ones', '24 a second'], ['twos', '12 a second'], ['threes', '8 a second']];
export function cadenceWords(cadence, action) {
  if (cadence === 'ones') return 'Fluid full animation on ones, a new drawing on every frame';
  if (cadence === 'threes') return `Animated on threes, 8 drawings a second, with crisp held poses${action ? '; only the fastest strikes run on ones, with smear frames' : ''}`;
  return action ? 'Animated on twos, 12 drawings a second, with crisp held poses; the fastest strikes run on ones, with smear frames' : 'Animated on twos, 12 drawings a second, with still holds between movements';
}
export const HIT_WORDS = 'Every blow has weight: the body winds up, the strike snaps through in a few frames, the one who is hit reacts from the point of contact, and the last pose holds a moment before anything else moves';
export const PACES = [['auto', 'Auto'], ['slow', 'Slow'], ['steady', 'Steady'], ['fast', 'Fast'], ['rapid', 'Rapid']];
