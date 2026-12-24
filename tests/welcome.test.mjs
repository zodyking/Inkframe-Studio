import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

process.env.INKFRAME_HOME = mkdtempSync(join(tmpdir(), 'ink-welcome-')); process.env.INKFRAME_STATE = join(process.env.INKFRAME_HOME, 'state'); process.env.INKFRAME_LEGACY = '';
const { WELCOME, INTRO, PLUGS, firstTime, lastLine } = await import('../shared/welcome.js');
const { Settings, Secrets } = await import('../server/db.mjs');
const { cancel, check, signIn } = await import('../server/ai/openrouter.mjs');

test('the welcome shows once, to someone with nothing but the demo and no AI', () => {
  const off = { providers: { chatgpt: { connected: false }, openrouter: { connected: false } }, prefs: {} };
  assert.ok(firstTime([], off)); assert.ok(firstTime([{ name: 'Tidebound' }], off));
  assert.ok(!firstTime([{ name: 'Tidebound' }, { name: 'Mine' }], off));
  assert.ok(!firstTime([], { ...off, providers: { chatgpt: { connected: true } } }));
  assert.ok(!firstTime([], { ...off, prefs: { welcomed: true } })); assert.ok(!firstTime([], null));
});

test('every line exists and is recorded', () => {
  for (const id of [...INTRO, ...PLUGS.flatMap((p) => [p.line, p.wait, p.on]), lastLine([true, true]), lastLine([true, false]), lastLine([false, false])]) assert.ok(WELCOME[id], id);
  for (const id of Object.keys(WELCOME)) assert.ok(existsSync(new URL(`../web/public/guide/${id}.mp3`, import.meta.url)), id);
});

test('OpenRouter connects with a yes in the browser', async () => {
  const seen = []; let challenge;
  const or = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    if (req.url === '/auth/keys') { const j = JSON.parse(b); seen.push(j); const good = j.code === 'yes' && createHash('sha256').update(j.code_verifier).digest('base64url') === challenge; res.writeHead(good ? 200 : 403); return res.end(good ? '{"key":"sk-new"}' : '{}'); }
    res.writeHead(req.headers.authorization === 'Bearer sk-new' ? 200 : 401); res.end('{}');
  });
  await new Promise((ok) => or.listen(0, '127.0.0.1', ok));
  Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${or.address().port}` } });
  const at = (url) => { const q = new URL(url).searchParams; challenge = q.get('code_challenge'); const back = new URL(q.get('callback_url')); back.hostname = '127.0.0.1'; return { back, state: q.get('state') }; };
  const visit = async (url, code) => { const { back, state } = at(url); assert.equal((await fetch(`${back}?code=stolen&state=wrong`)).status, 404); return fetch(`${back}?${new URLSearchParams({ state, ...(code ? { code } : {}) })}`); };
  try {
    assert.equal(await signIn({ open: (u) => visit(u, 'yes') }), 'sk-new'); assert.equal(seen.length, 1);
    await assert.rejects(signIn({ open: (u) => visit(u, 'no') }), /did not hand over/);
    await assert.rejects(signIn({ open: (u) => visit(u) }), /not connected/);
    await assert.rejects(signIn({ open: () => setTimeout(cancel, 10) }), /cancelled/);
    await assert.rejects(signIn({ open: () => {}, wait: 10 }), /too long/);
    // Starting again replaces the first try.
    const first = assert.rejects(signIn({ open: () => {} }), /cancelled/); await new Promise((ok) => setTimeout(ok, 50));
    assert.equal(await signIn({ open: (u) => visit(u, 'yes') }), 'sk-new'); await first;
    Secrets.set('key:openrouter', 'sk-bad'); await assert.rejects(check(), /doesn't know this key/);
    Secrets.set('key:openrouter', 'sk-new'); await check();
  } finally { or.close(); }
});
