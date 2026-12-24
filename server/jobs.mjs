// Background AI task queue. Work runs here, not in the page that asked for it, so the
// user can move around the app while tasks wait, run, and report progress.
import { randomUUID } from 'node:crypto';
import { bill } from './meter.mjs';

// front: writing the user is on screen waiting for, so it never queues behind background profiles.
const LANES = { front: 2, build: 2, text: 3, image: 3, video: 2, audio: 3 };
// Typical run time per kind (ms), refined from finished runs; drives estimated progress.
const typical = { front: 12e3, build: 9e5, text: 25e3, image: 45e3, video: 150e3, audio: 10e3 };
const jobs = new Map();
const subs = new Set();
const ctrl = new Map();

const ended = (j) => !['queued', 'running'].includes(j.state) && !(j.keep && j.state === 'done');
const pub = (j) => { const { run, fixes, ...rest } = j; return rest; };
const emit = (j, extra) => { const msg = `data: ${JSON.stringify({ ...pub(j), ...extra })}\n\n`; for (const res of subs) res.write(msg); };

export const Jobs = {
  list: () => [...jobs.values()].map(pub),
  get: (id) => jobs.get(id),
  // spec: { sid, kind, lane, label, target }, run(ctx) -> result
  submit(spec, run) {
    const lane = LANES[spec.lane] ? spec.lane : 'text';
    const j = { id: randomUUID(), sid: spec.sid, kind: spec.kind, lane, label: spec.label || spec.kind, key: spec.key || '', target: spec.target || null, keep: !!spec.keep, state: 'queued', done: 0, total: 0, failed: 0, cost: 0, note: '', error: '', result: null, created: Date.now(), started: 0, ended: 0, eta: typical[lane], run };
    jobs.set(j.id, j); trim(); emit(j); pump();
    return pub(j);
  },
  cancel(id) {
    const j = jobs.get(id); if (!j) return false;
    if (j.state === 'queued') finish(j, 'cancelled');
    else if (j.state === 'running') ctrl.get(id)?.abort();
    return true;
  },
  // keep: a draft waiting to be read. It stays, with its result, until it is applied or thrown away.
  close(id) {
    const j = jobs.get(id); if (!j) return false;
    j.keep = false; j.closed = true; j.result = null; emit(j);
    return true;
  },
  // A character was renamed: drafts still waiting, and tasks still being written, get the new name too.
  rename(sid, label, fix) {
    for (const j of jobs.values()) {
      if (j.sid !== sid || (ended(j) && !j.keep)) continue;
      j.label = label(j.label);
      if (j.state === 'done') j.result = fix(j.result); else (j.fixes ||= []).push(fix);
      emit(j, { renamed: true });
    }
  },
  // Something every open page should hear about that is not a task.
  tell(msg) { for (const res of subs) res.write(`data: ${JSON.stringify(msg)}\n\n`); },
  clear() { for (const [id, j] of jobs) if (ended(j)) jobs.delete(id); },
  subscribe(res) {
    subs.add(res);
    res.write(`data: ${JSON.stringify({ type: 'snapshot', jobs: Jobs.list() })}\n\n`);
    const ping = setInterval(() => res.write(': ping\n\n'), 25e3);
    res.on('close', () => { clearInterval(ping); subs.delete(res); });
  },
};

function pump() {
  for (const lane of Object.keys(LANES)) {
    let running = [...jobs.values()].filter((j) => j.lane === lane && j.state === 'running').length;
    for (const j of [...jobs.values()].filter((x) => x.lane === lane && x.state === 'queued').sort((a, b) => a.created - b.created)) {
      if (running >= LANES[lane]) break;
      running++; start(j);
    }
  }
}

async function start(j) {
  const ac = new AbortController(); ctrl.set(j.id, ac);
  j.state = 'running'; j.started = Date.now(); emit(j);
  let last = 0;
  const ctx = {
    signal: ac.signal,
    job: () => j,
    // Real progress for multi-step work (director runs, batches).
    step(patch) {
      if (patch.done && j.total) j.item = Math.round((Date.now() - j.started) / patch.done); Object.assign(j, patch); const now = Date.now(); if (now - last > 150 || j.done === j.total) { last = now; emit(j); } },
  };
  try {
    const result = await bill({ sid: j.sid, work: j.id, ref: j.target?.id, label: j.label, paid: (c) => { j.cost += c; emit(j); } }, () => j.run(ctx));
    if (ac.signal.aborted) return finish(j, 'cancelled');
    j.result = (j.fixes || []).reduce((r, fix) => fix(r), result ?? null);
    if (!j.total) typical[j.lane] = Math.round(typical[j.lane] * 0.7 + (Date.now() - j.started) * 0.3);
    else if (j.done) j.item = Math.round((Date.now() - j.started) / j.done);
    finish(j, j.total && j.failed >= j.total ? 'error' : 'done');
  } catch (e) {
    finish(j, ac.signal.aborted ? 'cancelled' : 'error', e);
  }
}

function finish(j, state, e) {
  ctrl.delete(j.id);
  j.state = state; j.ended = Date.now();
  if (e) { j.error = e.message || String(e); if (e.code) j.code = e.code; if (e.status) j.status = e.status; }
  emit(j); pump();
}

// Keep the last 60 finished tasks.
function trim() {
  const old = [...jobs.values()].filter(ended).sort((a, b) => b.created - a.created).slice(60);
  for (const j of old) jobs.delete(j.id);
}
