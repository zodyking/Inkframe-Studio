import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

process.env.INKFRAME_HOME = mkdtempSync(join(tmpdir(), 'ink-welcome-')); process.env.INKFRAME_STATE = join(process.env.INKFRAME_HOME, 'state'); process.env.INKFRAME_LEGACY = '';
const { WELCOME, INTRO, PLUGS, SHOWS, WAYS, firstTime, lastLine, refused } = await import('../shared/welcome.js');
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
  const ends = [{ brain: true, hands: true }, { brain: true }, { hands: true }, {}].map(lastLine); assert.equal(new Set(ends).size, 4, 'every way to set up ends in its own words');
  for (const id of [...INTRO, ...SHOWS, 'w-pick', ...PLUGS.flatMap((p) => [p.line, p.yes, p.no, p.wait, p.on]), ...ends]) assert.ok(WELCOME[id], id);
  for (const id of Object.keys(WELCOME)) assert.ok(existsSync(new URL(`../web/public/guide/${id}.mp3`, import.meta.url)), id);
});

test('one plug is enough, either one, and both is a choice', () => {
  assert.deepEqual(WAYS.map((w) => w.plugs), [['brain'], ['hands'], ['brain', 'hands']]);
});

test('a sign-in Google turned away is noticed, and nothing else is', () => {
  assert.ok(refused('https://accounts.google.com/v3/signin/rejected?rrk=46')); assert.ok(refused('https://accounts.google.com/signin/oauth/error?authError=disallowed_useragent'));
  for (const u of ['', 'https://accounts.google.com/v3/signin/identifier', 'https://auth.openai.com/rejected', 'https://evil.test/https://accounts.google.com/rejected']) assert.ok(!refused(u), u);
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

test('a ChatGPT sign-in sealed for a vault that is gone makes way for a new one', async () => {
  const { settle } = await import('../server/ai/chatgpt.mjs'), { seal } = await import('../server/db.mjs');
  const { createChatGPT } = await import('../server/vendor/chatgpt-devkit/index.js');
  const { mkdirSync, readFileSync, writeFileSync } = await import('node:fs'), dir = join(process.env.INKFRAME_STATE, 'account'); mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'chatgpt-auth.json'), aside = join(dir, 'chatgpt-auth.other-vault.json');
  const put = (f, bytes) => writeFileSync(f, JSON.stringify({ version: 3, provider: 'inkframe-aes-v1', ciphertext: Buffer.from(bytes).toString('base64') }), { mode: 0o600 });
  const lost = Buffer.alloc(80, 7), mine = seal('{"version":2,"profiles":[],"pendingRegistrations":[]}');
  settle(dir); put(file, mine); settle(dir); assert.ok(!existsSync(aside), 'a sign-in that opens stays');
  put(file, lost); settle(dir); assert.ok(!existsSync(file)); assert.ok(existsSync(aside), 'kept, not deleted');
  // The old vault is back: so is its sign-in.
  put(aside, mine); put(file, lost); settle(dir); assert.equal(JSON.parse(readFileSync(file)).ciphertext, Buffer.from(mine).toString('base64')); assert.equal(JSON.parse(readFileSync(aside)).ciphertext, lost.toString('base64'));
  // What the person met: the DevKit refuses an unreadable file until it is out of the way.
  const { unseal } = await import('../server/db.mjs');
  const kit = () => createChatGPT({ appId: 'inkframe-studio', appName: 'Test', redirectPort: 0, storageDir: dir, credentialEncryption: { id: 'inkframe-aes-v1', isAvailable: () => true, encrypt: seal, decrypt: unseal }, openBrowser() {} });
  put(file, lost); await assert.rejects(kit().signIn(), /could not be decrypted/); settle(dir); assert.equal((await kit().getSession()).status, 'disconnected');
});

test('the page asks for its own screen, and the shell is told what to open there', async () => {
  const { spawn } = await import('node:child_process'), home = mkdtempSync(join(tmpdir(), 'ink-screen-'));
  const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', new URL('../server/index.mjs', import.meta.url).pathname], { env: { ...process.env, PATH: '', PORT: '0', INKFRAME_DESKTOP: '1', INKFRAME_BROWSER: '1', INKFRAME_TOKEN: 'dev', INKFRAME_HOME: home, INKFRAME_STATE: join(home, 'state') }, stdio: ['pipe', 'pipe', 'inherit'] });
  let said = ''; srv.stdout.on('data', (d) => { said += d; });
  const find = async (re) => { for (let i = 0; i < 200; i++) { const m = said.match(re); if (m) return m[1]; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error(`not said: ${re}`); };
  try {
    const base = new URL(await find(/INKFRAME_URL (\S+)/)), post = (path, body) => fetch(new URL(`/api${path}`, base), { method: 'POST', headers: { 'x-inkframe': base.searchParams.get('t'), 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const opened = async () => { const u = Buffer.from(await find(/INKFRAME_BROWSE (\S+)\n/), 'base64').toString(); said = ''; return u; };
    assert.equal((await post('/openrouter/credits', {})).status, 200); await new Promise((ok) => setTimeout(ok, 200)); assert.ok(!said.includes('INKFRAME_BROWSE'), 'only when asked');
    await post('/openrouter/credits', { inside: true }); assert.equal(await opened(), 'https://openrouter.ai/settings/credits');
    const or = post('/openrouter/signin', { inside: true }); assert.match(await opened(), /^https:\/\/openrouter\.ai\/auth\?/); await post('/openrouter/cancel', {}); assert.equal((await or).status, 400);
  } finally { srv.stdin.end(); srv.kill(); }
});
