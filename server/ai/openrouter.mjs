// Connects OpenRouter with a yes in the browser instead of a copied key: OpenRouter's PKCE sign-in, answered by a
// server on this PC that lives only for the length of the sign-in.
import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { visit } from '../browser.mjs';
import { Settings } from '../db.mjs';
import { PROVIDERS, keyOf } from './providers.mjs';

const WAIT = 10 * 60e3; // a code is good for ten minutes
const rand = () => randomBytes(32).toString('base64url');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const base = () => Settings.get('providers', {}).openrouter?.base || PROVIDERS.openrouter.base;
const page = (title, text) => `<!doctype html><meta charset="utf-8"><title>Inkframe Studio</title><body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#171a1b;color:#fff;font:500 18px system-ui"><h1 style="color:#ffd23f;margin:0 0 8px">${title}</h1>${text}`;

let stop = null;
export const cancel = () => stop?.();

// Resolves with the user's new key. open is where the address goes, so tests can play the browser.
export async function signIn({ inside = false, open = (url) => visit(url, inside), wait = WAIT } = {}) {
  cancel();
  const verifier = rand(), state = rand(), server = createServer();
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
  let timer;
  const code = new Promise((ok, no) => {
    const end = (message) => no(Object.assign(new Error(message), { status: 400, code: 'cancelled' }));
    stop = () => end('Sign-in was cancelled.');
    timer = setTimeout(() => end('The sign-in took too long. Try again.'), wait);
    server.on('request', (req, res) => {
      const u = new URL(req.url, 'http://localhost'), got = u.searchParams.get('code');
      const mine = u.pathname === '/callback' && same(u.searchParams.get('state') || '', state);
      res.writeHead(mine ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', connection: 'close' });
      if (!mine) return res.end();
      res.end(got ? page('Plugged in!', 'You can close this tab and go back to Inkframe Studio.') : page('Not connected', 'Go back to Inkframe Studio to try again.'));
      if (got) ok(got); else end('OpenRouter was not connected.');
    });
  });
  const mine = stop;
  try {
    const q = new URLSearchParams({ callback_url: `http://localhost:${server.address().port}/callback`, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', key_label: 'Inkframe Studio', state });
    open(`https://openrouter.ai/auth?${q}`);
    const r = await fetch(`${base()}/auth/keys`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: await code, code_verifier: verifier, code_challenge_method: 'S256' }), signal: AbortSignal.timeout(30e3) });
    const { key } = await r.json().catch(() => ({}));
    if (!r.ok || !key) throw Object.assign(new Error('OpenRouter did not hand over a key. Try again.'), { status: 502 });
    return key;
  } finally { clearTimeout(timer); if (stop === mine) stop = null; server.close(); }
}

// OpenRouter lists its models to anyone, so the list says nothing about the key.
export async function check() {
  const r = await fetch(`${base()}/key`, { headers: { authorization: `Bearer ${keyOf('openrouter')}` }, signal: AbortSignal.timeout(20e3) });
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error("OpenRouter doesn't know this key."), { status: 400 });
}

export const credits = (inside) => { visit('https://openrouter.ai/settings/credits', inside); return { ok: true }; };
