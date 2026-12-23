// Asks Windows whether the person here is the one signed in, before a series opens or anything is deleted.
// The desktop shell shows the Windows dialog and answers with one word; a password never reaches this program.
import { randomUUID } from 'node:crypto';
import { Settings } from './db.mjs';

const can = !!process.env.INKFRAME_GUARD;
const DEFAULTS = { open: true, remove: true, way: 'hello' };
const waiting = new Map(), passes = new Map(), opened = new Set();
const refuse = (why, message = 'Windows did not confirm it was you.') => Object.assign(new Error(message), { status: 403, code: 'guard', why });

export const settings = () => ({ ...DEFAULTS, ...Settings.get('guard', {}), can });

function ask(message, way) {
  if (waiting.size) throw refuse('busy', 'Windows is already asking.');
  const id = randomUUID();
  return new Promise((ok) => { waiting.set(id, ok); console.log(`INKFRAME_GUARD ${id} ${way} ${Buffer.from(message).toString('base64')}`); });
}
// "<id> <result>" from the shell.
export function answer(line) {
  const [id, r] = line.trim().split(' '), ok = waiting.get(id);
  if (ok) { waiting.delete(id); ok(r); }
}

// what: 'open' or 'remove'. way: how to ask this once, when the usual way did not work out, or 'sure' when the app has
// already asked "Delete?" itself. Where Windows has nothing to ask, a delete still needs that much.
let blank = false; // the account has no password
export async function check(what, message, way) {
  const s = settings();
  if (can && !blank && (what === 'change' || s[what])) {
    const by = ['hello', 'password', 'signin'].includes(way) ? way : s.way, r = await ask(message, by);
    // If even the Windows sign-in can't be checked, nobody is shut out of their own work.
    if (r === 'ok' || (r === 'unable' && by === 'signin')) return;
    if (r !== 'none') throw refuse(r);
    blank = true;
  }
  if (what === 'remove' && way !== 'sure') throw refuse('none');
}

export async function change(next, way) {
  const s = settings(), out = { open: next.open ?? s.open, remove: next.remove ?? s.remove, way: next.way === 'password' ? 'password' : next.way ? 'hello' : s.way };
  if ((s.open && !out.open) || (s.remove && !out.remove)) await check('change', 'Change what is protected', way);
  Settings.set('guard', out);
  return settings();
}

// A series asks once each time the app runs.
export const locked = (sid) => can && settings().open && !opened.has(sid);
export const unlock = (sid) => { opened.add(sid); };

// A yes to deleting these files, used once the page has taken them out of the record it is editing.
export function pass(ids) {
  for (const [k, p] of passes) if (Date.now() > p.until) passes.delete(k);
  const k = randomUUID(); passes.set(k, { ids, until: Date.now() + 300e3 });
  return k;
}
export function spendPass(k) { const p = passes.get(k); passes.delete(k); return p && Date.now() < p.until ? p.ids : []; }
