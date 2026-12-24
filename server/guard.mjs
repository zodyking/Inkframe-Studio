// Asks for the person's own PIN before a series opens, a page is edited, or something is deleted, restored, copied out or
// disconnected. The PIN is made in the app and only a slow salted hash of it is kept, inside the vault.
// Windows is asked for two things: a forgotten PIN, and a face or fingerprint in place of the PIN when that is switched on.
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { Settings } from './db.mjs';

const can = !!process.env.INKFRAME_GUARD;
const KINDS = ['open', 'edit', 'remove', 'restore', 'backup', 'keys'];
const DEFAULTS = Object.fromEntries(KINDS.map((k) => [k, true]));
const TRIES = 5, WAIT = 30e3, LONGEST = 3600e3;
const waiting = new Map(), passes = new Map(), opened = new Set();
let later = false; // "Not now" to making a PIN, until the app closes

const WHY = { new: 'Create a PIN first.', pin: 'Enter your PIN.', wrong: 'Wrong PIN.', wait: 'Too many tries. Wait a moment.', none: 'Confirm the delete first.', busy: 'Windows is already asking.' };
const pinOf = () => Settings.get('pin', null);
const waitOf = (p) => Math.max(0, Math.ceil(((p?.until || 0) - Date.now()) / 1000));
function refuse(why) {
  const p = pinOf();
  return Object.assign(new Error(WHY[why] || 'Windows did not confirm it was you.'), { status: 403, code: 'guard', why, guard: { len: p?.len || 0, hello: settings().hello, wait: waitOf(p) } });
}

export function settings() {
  const s = Settings.get('guard', {});
  return { ...Object.fromEntries(KINDS.map((k) => [k, s[k] ?? DEFAULTS[k]])), hello: !!s.hello, pin: !!pinOf(), can };
}

function ask(message, way) {
  if (waiting.size) throw refuse('busy');
  const id = randomUUID();
  return new Promise((ok) => { waiting.set(id, ok); console.log(`INKFRAME_GUARD ${id} ${way} ${Buffer.from(message).toString('base64')}`); });
}
// "<id> <result>" from the shell.
export function answer(line) {
  const [id, r] = line.trim().split(' '), ok = waiting.get(id);
  if (ok) { waiting.delete(id); ok(r); }
}

const hash = (pin, salt) => scryptSync(pin, Buffer.from(salt, 'base64'), 32);
// Wrong tries are counted before the PIN is looked at and survive a restart, so guessing gets slower and stays slow.
function verify(pin) {
  const p = pinOf();
  if (waitOf(p)) throw refuse('wait');
  if (!pin) throw refuse('pin');
  const tries = (p.tries || 0) + 1, until = tries >= TRIES ? Date.now() + Math.min(LONGEST, WAIT * 2 ** (tries - TRIES)) : 0;
  Settings.set('pin', { ...p, tries, until });
  if (!timingSafeEqual(hash(pin, p.salt), Buffer.from(p.hash, 'base64'))) throw refuse(until ? 'wait' : 'wrong');
  Settings.set('pin', { ...p, tries: 0, until: 0 });
}

// what: one of KINDS, or 'change' for the protection itself. way: 'pin:1234', 'windows', or 'sure' when the app has already
// asked "Delete?" itself. Where nothing else is asked, a delete still needs that much.
export async function check(what, message, way = '') {
  const s = settings();
  if (can && (what === 'change' ? s.pin : s[what])) {
    if (s.pin) {
      if (way !== 'windows' || !s.hello) return verify(way.startsWith('pin:') ? way.slice(4) : '');
      const r = await ask(message, 'hello');
      if (r === 'ok') return;
      throw refuse(r === 'cancel' ? 'pin' : 'unable');
    }
    if (!later) throw refuse('new');
  }
  if (what === 'remove' && way !== 'sure') throw refuse('none');
}

export async function change(next, way) {
  const s = settings(), out = Object.fromEntries([...KINDS, 'hello'].map((k) => [k, typeof next[k] === 'boolean' ? next[k] : s[k]]));
  if (KINDS.some((k) => s[k] && !out[k]) || (!s.hello && out.hello)) await check('change', 'Change what is protected', way);
  Settings.set('guard', out);
  return settings();
}

// A new PIN. Replacing one takes a pass from entering the old one.
export function setPin(pin, key) {
  if (!/^\d{4,8}$/.test(pin || '')) throw Object.assign(new Error('A PIN is 4 to 8 digits.'), { status: 400 });
  if (pinOf() && !spendPass(key).includes('pin')) throw refuse('pin');
  const salt = randomBytes(16).toString('base64');
  Settings.set('pin', { salt, hash: hash(pin, salt).toString('base64'), len: pin.length });
  return settings();
}
export const notNow = () => { later = true; };

// A forgotten PIN goes once Windows confirms its account owner. An account with no password has nothing to confirm,
// and if even the Windows sign-in can't be checked, nobody is shut out of their own work.
export async function forgot(way) {
  const by = ['password', 'signin'].includes(way) ? way : 'hello', r = await ask('Reset your PIN', by);
  if (r !== 'ok' && r !== 'none' && !(r === 'unable' && by === 'signin')) throw refuse(r);
  Settings.set('pin', null); later = false;
}

export const protects = (what) => can && settings()[what];
// A series asks once each time the app runs.
export const locked = (sid) => can && settings().open && !opened.has(sid);
export const unlock = (sid) => { opened.add(sid); };

// A yes to one thing, used once: deleting these files after the page has taken them out of the record it is editing,
// downloading a backup, or replacing the PIN.
export function pass(ids) {
  for (const [k, p] of passes) if (Date.now() > p.until) passes.delete(k);
  const k = randomUUID(); passes.set(k, { ids, until: Date.now() + 300e3 });
  return k;
}
export function spendPass(k) { const p = passes.get(k); passes.delete(k); return p && Date.now() < p.until ? p.ids : []; }
