// The money page: what is left on OpenRouter, and where the rest went.
import { createHash } from 'node:crypto';
import { Entities, Series, Settings, Usage } from '../db.mjs';
import { KINDS, columns, kindOf, runway } from '../../shared/spend.js';
import { PROVIDERS, TASKS, keyOf } from './providers.mjs';
import * as guard from '../guard.mjs';

const DAY = 864e5, FRESH = 15e3;
const base = () => Settings.get('providers', {}).openrouter?.base || PROVIDERS.openrouter.base;
const num = (x) => (x != null && Number.isFinite(+x) ? +x : null);

// ---------- What is left ----------
let last = null, asking = null;
// An ordinary key may read its own numbers (/key) and the account's credit (/credits). OpenRouter gives daily history
// only to management keys, so that part comes from the app's own records.
export async function wallet(force) {
  const key = keyOf('openrouter');
  if (!key) return { connected: false };
  if (!force && last?.key === key && Date.now() - last.at < FRESH) return last.data;
  if (asking?.key === key) return asking.p;
  const get = async (path) => {
    const r = await fetch(`${base()}${path}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20e3) });
    if (!r.ok) throw Object.assign(new Error(r.status === 401 ? "OpenRouter doesn't know this key." : `OpenRouter answered ${r.status}`), { status: r.status });
    return (await r.json())?.data || {};
  };
  const mine = { key };
  mine.p = Promise.allSettled([get('/credits'), get('/key')]).then(([c, k]) => {
    if (c.status === 'rejected' && k.status === 'rejected') {
      // Offline for a moment: the last known numbers stay, marked as old.
      if (last?.key === key) return { ...last.data, stale: true };
      return { connected: true, error: k.reason.status ? k.reason.message : "Can't reach OpenRouter" };
    }
    const data = { connected: true, at: Date.now(), ...read(c.value, k.value, createHash('sha256').update(key).digest('hex').slice(0, 12)) };
    if (keyOf('openrouter') === key) last = { key, at: Date.now(), data };
    return data;
  }).finally(() => { if (asking === mine) asking = null; });
  asking = mine;
  return mine.p;
}

function read(credit, key, who) {
  const bought = num(credit?.total_credits), used = num(credit?.total_usage), balance = bought == null || used == null ? null : bought - used;
  const under = num(key?.limit) == null ? null : num(key.limit_remaining);
  // A key can have less to spend than the account holds.
  const left = balance == null ? under : under == null ? balance : Math.min(balance, under);
  // Full is what was there after the last top-up.
  const was = Settings.get('wallet', null), same = was?.who === who && was.bought === bought;
  const full = Math.max(left || 0, same ? was.full : 0);
  if (left != null && (!same || full !== was.full)) Settings.set('wallet', { who, bought, full });
  const perDay = pace();
  return {
    left, full, balance, perDay, days: runway(left, perDay), empty: left != null && left <= 0, low: left != null && left < Math.max(1, perDay * 2),
    capped: under != null && (balance == null || under < balance) ? { limit: num(key.limit), reset: key.limit_reset || null } : null,
    key: key ? { today: num(key.usage_daily), week: num(key.usage_weekly), month: num(key.usage_monthly) } : null,
  };
}
// Dollars a day over the last two weeks, once there are three days to go by.
function pace(now = Date.now()) {
  const span = Math.min(14, (now - (Usage.first() || now)) / DAY);
  return span < 3 ? 0 : Usage.total(now - span * DAY, now) / span;
}

// ---------- Where it went ----------
const capOf = (task) => (task === 'voice' ? 'voice' : TASKS[task]?.cap);
const zero = () => ({ cost: 0, calls: 0, tin: 0, tout: 0 });
const add = (o, r) => { o.cost += r.cost || 0; o.calls++; o.tin += r.tin || 0; o.tout += r.tout || 0; return o; };
const ranked = (map) => [...map.values()].sort((a, b) => b.cost - a.cost || b.calls - a.calls);
const short = (model) => String(model || '').split('/').pop();

// from, to: only this stretch of the range, for everything under the chart. kind: only this kind of work.
export function spending({ range = 'month', sid, from, to, kind, limit = 40 } = {}) {
  const cols = columns(range), start = cols[0].from, end = cols.at(-1).to;
  // The narrator runs on this PC and costs nothing.
  const all = Usage.rows(start, end, sid).filter((r) => r.provider !== 'voicebox').map((r) => ({ ...r, cost: r.cost || 0, kind: kindOf(capOf(r.task)) }));
  const bars = cols.map((c) => ({ ...c, total: 0, ...Object.fromEntries(KINDS.map((k) => [k.id, 0])) }));
  for (const r of all) { const b = bars.find((x) => r.at >= x.from && r.at < x.to); if (b) { b[r.kind] += r.cost; b.total += r.cost; } }
  const near = all.filter((r) => (!from || r.at >= +from) && (!to || r.at < +to));
  const kinds = KINDS.map((k) => ({ ...k, ...near.filter((r) => r.kind === k.id).reduce(add, zero()) }));
  const rows = kind ? near.filter((r) => r.kind === kind) : near;
  const total = rows.reduce((o, r) => { o.cached += r.cached || 0; return add(o, r); }, { ...zero(), cached: 0 });

  const once = (fn) => { const m = new Map(); return (id) => { if (!m.has(id)) m.set(id, fn(id)); return m.get(id); }; };
  const seriesOf = once((id) => Series.get(id)?.name || ''), record = once((id) => Entities.get(id));
  const by = { work: new Map(), task: new Map(), model: new Map() }, jobs = new Map();
  const put = (map, key, make, r) => { if (!map.has(key)) map.set(key, { key, ...make(), ...zero() }); return add(map.get(key), r); };
  for (const r of rows) {
    // A locked series keeps its names to itself.
    const locked = r.sid && guard.locked(r.sid), name = r.sid && !locked ? seriesOf(r.sid) : '', gone = r.sid && !locked && !name;
    const shut = locked ? 'Locked series' : gone ? 'Deleted series' : '', e = !shut && r.ref ? record(r.ref) : null;
    const task = TASKS[r.task]?.label || 'Other', home = sid ? '' : shut || name;
    if (shut) put(by.work, `${shut}${r.sid}`, () => ({ name: shut, note: '' }), r);
    else if (e) put(by.work, e.id, () => ({ name: e.name, type: e.type, id: e.id, sid: e.seriesId, note: home }), r);
    else put(by.work, `${r.sid || ''}:${r.task}`, () => ({ name: task, kind: r.kind, note: home }), r);
    put(by.task, r.task, () => ({ name: task, kind: r.kind }), r);
    put(by.model, r.model, () => ({ name: short(r.model), kind: r.kind, note: PROVIDERS[r.provider]?.name || '' }), r);
    const j = put(jobs, r.work || `r${r.id}`, () => ({ name: shut ? task : r.label || task, at: r.at, kind: r.kind, models: [], note: home, plan: true, type: e?.type, id: e?.id, sid: e?.seriesId }), r);
    j.plan &&= r.provider === 'chatgpt';
    if (!j.models.includes(short(r.model))) j.models.push(short(r.model));
  }
  const receipts = [...jobs.values()], s = new Date(start), first = Usage.first();
  // The same stretch of time just before, when the records go back that far.
  const early = range === 'year' ? +new Date(s.getFullYear() - 1, s.getMonth(), 1) : +new Date(s.getFullYear(), s.getMonth(), s.getDate() - (range === 'today' ? 1 : cols.length));
  return {
    range, bars, kinds, total, spent: all.reduce((a, r) => a + r.cost, 0), before: first && first < start ? Usage.total(early, start, sid) : null,
    by: Object.fromEntries(Object.entries(by).map(([k, m]) => [k, ranked(m)])), receipts: receipts.slice(0, limit), more: Math.max(0, receipts.length - limit),
  };
}
